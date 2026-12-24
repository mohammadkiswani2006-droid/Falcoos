using SmartAdvisor.Business.Models;

namespace SmartAdvisor.Business.Services;

/// <summary>GPA, completed hours and course status, all worked out from the confirmed attempts.</summary>
public class AcademicRecord
{
    // Article 15
    private static readonly Dictionary<Grade, decimal> Points = new()
    {
        [Grade.A] = 4.0m, [Grade.AMinus] = 3.7m,
        [Grade.BPlus] = 3.3m, [Grade.B] = 3.0m, [Grade.BMinus] = 2.7m,
        [Grade.CPlus] = 2.3m, [Grade.C] = 2.0m, [Grade.CMinus] = 1.7m,
        [Grade.DPlus] = 1.3m, [Grade.D] = 1.0m,
        [Grade.F] = 0m,
    };

    private readonly Dictionary<string, CourseAttempt> _counted;
    private readonly HashSet<string> _inProgress;

    public AcademicRecord(IEnumerable<CourseAttempt> attempts)
    {
        var all = attempts.ToList();

        _inProgress = all.Where(a => a.Grade == Grade.InProgress)
            .Select(a => a.CourseCode).ToHashSet(StringComparer.OrdinalIgnoreCase);

        // Article 12: the last grade counts, once. W, I and in-progress lines carry no grade,
        // so they never replace an earlier one.
        _counted = all.Where(a => a.Grade >= Grade.F)
            .GroupBy(a => a.CourseCode, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(
                g => g.Key,
                g => g.Last(),
                StringComparer.OrdinalIgnoreCase);

        var graded = _counted.Values.Where(a => Points.ContainsKey(a.Grade)).ToList();
        var hours = graded.Sum(a => a.CreditHours);
        Gpa = hours == 0
            ? null
            : Math.Round(graded.Sum(a => Points[a.Grade] * a.CreditHours) / hours, 2, MidpointRounding.AwayFromZero);
        CompletedHours = _counted.Values.Where(a => a.Grade >= Grade.D).Sum(a => a.CreditHours);
    }

    /// <summary>Null when the student has no graded course yet.</summary>
    public decimal? Gpa { get; }

    public int CompletedHours { get; }

    public bool HasPassed(string courseCode) => CountedGrade(courseCode) >= Grade.D;

    public bool IsInProgress(string courseCode) => _inProgress.Contains(courseCode);

    public Grade? CountedGrade(string courseCode) => _counted.GetValueOrDefault(courseCode)?.Grade;
}
