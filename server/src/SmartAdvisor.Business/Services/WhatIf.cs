using SmartAdvisor.Business.Models;
using SmartAdvisor.Business.Rules;

namespace SmartAdvisor.Business.Services;

public enum WhatIfAction { Postpone, Fail, Grade }

/// <param name="Depth">1 needs the course itself, 2 needs a course that needs it, and so on.</param>
public record DelayedCourse(Course Course, int Depth, Course Via, bool IsOffered);

public record Standing(decimal? Gpa, int CompletedHours, bool OnProbation);

/// <param name="ExtraTerms">A rough estimate from the length of the chain and the hours that are left.</param>
public record WhatIfResult(Course Course, Standing Now, Standing After, bool PassedAfter,
    IReadOnlyList<Course> Linked, IReadOnlyList<DelayedCourse> Delayed, int ExtraTerms);

/// <summary>"What if I fail or postpone a course?" It works on a copy: the confirmed plan never changes.</summary>
public class WhatIf(RegistrationPolicy policy)
{
    private const int UsualHours = 15, UsualPlanHours = 132;

    public WhatIfResult Try(TermData term, StudentRecord student, Course course, WhatIfAction action, Grade grade)
    {
        bool IsCourse(string code) => string.Equals(code, course.Code, StringComparison.OrdinalIgnoreCase);
        var before = new AcademicRecord(student.Attempts);

        var attempts = student.Attempts.ToList();
        var studying = attempts.FindIndex(a => IsCourse(a.CourseCode) && a.Grade == Grade.InProgress);
        var result = action switch { WhatIfAction.Fail => Grade.F, WhatIfAction.Postpone => Grade.Withdrawn, _ => grade };
        if (studying >= 0) attempts[studying] = attempts[studying] with { Grade = result };
        else if (action != WhatIfAction.Postpone) attempts.Add(new(course.Code, course.CreditHours, result));
        var after = new AcademicRecord(attempts);

        var linked = term.Courses.Where(c => !IsCourse(c.Code) && !before.HasPassed(c.Code)
            && (c.Corequisites.Any(IsCourse) || course.Corequisites.Contains(c.Code, StringComparer.OrdinalIgnoreCase))).ToList();

        var delayed = new List<DelayedCourse>();
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { course.Code };
        var next = new Queue<(Course Course, int Depth)>([(course, 0)]);
        while (next.TryDequeue(out var current))
            foreach (var c in term.Courses.Where(c => c.Prerequisites.Contains(current.Course.Code, StringComparer.OrdinalIgnoreCase)))
            {
                if (!seen.Add(c.Code) || before.HasPassed(c.Code)) continue;
                delayed.Add(new(c, current.Depth + 1, current.Course, term.SectionsOf(c.Code).Any()));
                next.Enqueue((c, current.Depth + 1));
            }

        var passed = after.HasPassed(course.Code);
        var chain = delayed.Select(d => d.Depth).DefaultIfEmpty().Max() + (passed ? 0 : 1);
        var planHours = student.PlanHours ?? UsualPlanHours;
        var extra = Math.Max(0, Math.Max(chain, Terms(after, planHours)) - Math.Max(1, Terms(before, planHours)));
        return new(course, Stand(before), Stand(after), passed, linked, delayed, extra);
    }

    private Standing Stand(AcademicRecord record) => new(record.Gpa, record.CompletedHours, policy.IsOnProbation(record.Gpa));

    private int Terms(AcademicRecord record, int planHours) => (int)Math.Ceiling(
        Math.Max(0, planHours - record.CompletedHours) / (double)(policy.IsOnProbation(record.Gpa) ? policy.MaxHoursOnProbation : UsualHours));
}
