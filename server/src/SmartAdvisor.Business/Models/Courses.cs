using SmartAdvisor.Business.Matching;

namespace SmartAdvisor.Business.Models;

/// <param name="RequiredHours">Completed hours needed first, written as "90CH" in the catalog.</param>
/// <param name="Notes">Optional catalog note, such as placement-exam alternatives.</param>
public record Course(
    string Code,
    string Name,
    int CreditHours,
    int Difficulty,
    IReadOnlyList<string> Prerequisites,
    IReadOnlyList<string> Corequisites,
    int? RequiredHours = null,
    string? Notes = null);

public record Meeting(DayOfWeek Day, TimeOnly Start, TimeOnly End)
{
    /// <summary>One shared minute is a clash. Ending at 10:00 and starting at 10:00 is not.</summary>
    public bool Overlaps(Meeting other) => Day == other.Day && Start < other.End && other.Start < End;
}

/// <param name="FreeSeats">Null means unknown, zero means full.</param>
/// <param name="Meetings">Empty for training or project sections with no fixed time.</param>
/// <param name="Name">The name in the timetable, which can differ from the catalog.</param>
/// <param name="OfferedCode">The code in the timetable, when the student confirmed it is this course.</param>
public record Section(
    string CourseCode,
    string Number,
    IReadOnlyList<Meeting> Meetings,
    int? FreeSeats = null,
    string? Room = null,
    string? Name = null,
    int? CreditHours = null,
    string? Department = null,
    string? OfferedCode = null,
    string? Instructor = null,
    string? Term = null);

public record SectionKey(string CourseCode, string SectionNumber);

/// <summary>A course in the timetable that has the same name as a plan course but another code.</summary>
public record SameNameOffering(string Code, string Name, int? CreditHours, string? Department);

/// <summary>The catalog and timetable of one term. Codes are matched without regard to case.</summary>
public class TermData
{
    private readonly Dictionary<string, Course> _courses;
    private readonly ILookup<string, Section> _sections;

    public TermData(IEnumerable<Course> courses, IEnumerable<Section> sections)
    {
        _courses = courses.ToDictionary(c => c.Code, StringComparer.OrdinalIgnoreCase);
        _sections = sections.ToLookup(s => s.CourseCode, StringComparer.OrdinalIgnoreCase);
    }

    public IEnumerable<Course> Courses => _courses.Values;

    public IEnumerable<Section> Sections => _sections.SelectMany(g => g);

    public Course? FindCourse(string code) => _courses.GetValueOrDefault(code);

    public IEnumerable<Section> SectionsOf(string courseCode) => _sections[courseCode];

    public Section? FindSection(SectionKey key) => _sections[key.CourseCode]
        .FirstOrDefault(s => string.Equals(s.Number, key.SectionNumber, StringComparison.OrdinalIgnoreCase));

    /// <summary>
    /// For a course that is not offered under its own code. These are only candidates: the student
    /// decides, because two departments can use one name for two courses.
    /// </summary>
    public IReadOnlyList<SameNameOffering> SameNameOfferings(Course course)
    {
        if (_sections.Contains(course.Code)) return [];
        var key = CourseText.NameKey(course.Name);
        return _sections
            .Where(g => !_courses.ContainsKey(g.Key) && CourseText.NameKey(g.First().Name) == key)
            .Select(g => new SameNameOffering(g.Key, g.First().Name!, g.First().CreditHours, g.First().Department))
            .OrderBy(o => o.Code, StringComparer.Ordinal).ToList();
    }

    /// <summary>
    /// Term data in which the student has confirmed that <paramref name="offeredCode"/> is their plan
    /// course. All rules then treat it as that course, with the hours the timetable registers.
    /// </summary>
    public TermData WithConfirmedOffering(string planCode, string offeredCode)
    {
        var course = FindCourse(planCode);
        var offering = course is null ? null : SameNameOfferings(course).FirstOrDefault(o => o.Code == offeredCode);
        if (offering is null)
            throw new ArgumentException($"{offeredCode} is not a candidate for {planCode}.");

        return new TermData(
            _courses.Values.Select(c => c == course ? c with { CreditHours = offering.CreditHours ?? c.CreditHours } : c),
            _sections.SelectMany(g => g).Select(s =>
                s.CourseCode == offering.Code ? s with { CourseCode = course!.Code, OfferedCode = offering.Code } : s));
    }
}
