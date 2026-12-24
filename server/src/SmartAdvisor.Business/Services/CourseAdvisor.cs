using SmartAdvisor.Business.Models;
using SmartAdvisor.Business.Rules;

namespace SmartAdvisor.Business.Services;

public enum CourseStatus
{
    Allowed,

    /// <summary>Allowed only if the student passes something they are studying now.</summary>
    Conditional,

    /// <summary>No rule forbids it, but the student's plan no longer needs it.</summary>
    NotNeeded,

    NotAllowed,
}

/// <param name="Source">Where the fact comes from, for the student to check.</param>
/// <param name="GuideArticles">The articles behind it, or empty when it is only a fact from the files.</param>
/// <param name="Rule">The code of the rule it is about, such as "R1".</param>
public record CourseReason(string Message, string Source, IReadOnlyList<int> GuideArticles, string? Rule = null);

/// <param name="TakeWith">Corequisites that must be in the same schedule.</param>
public record CourseAdvice(
    Course Course, CourseStatus Status, IReadOnlyList<CourseReason> Reasons, IReadOnlyList<string> TakeWith);

/// <summary>
/// "What can I take?": every catalog course with its status. The rules themselves stay in
/// <see cref="ScheduleValidator"/>. Limits on the whole schedule (R3, R4, R8, R9) do not belong here.
/// </summary>
public class CourseAdvisor(ScheduleValidator validator)
{
    private const string Plan = "خطة الطالب", Timetable = "جدول الفصل", Catalog = "كتالوج المواد";

    public IReadOnlyList<CourseAdvice> Advise(TermData term, StudentRecord student)
    {
        var record = new AcademicRecord(student.Attempts);
        var checks = term.Courses.ToDictionary(c => c.Code, c => CheckAlone(c, term, student, record), StringComparer.OrdinalIgnoreCase);
        return term.Courses.Select(c => Advise(c, checks, term, student, record))
            .OrderBy(a => a.Status).ThenBy(a => a.Course.Code, StringComparer.Ordinal).ToList();
    }

    private record AloneCheck(List<CourseReason> Blocks, List<CourseReason> Conditions);

    private static CourseAdvice Advise(
        Course course, Dictionary<string, AloneCheck> checks, TermData term, StudentRecord student, AcademicRecord record)
    {
        var alone = checks[course.Code];
        var blocks = alone.Blocks.ToList();
        var conditions = alone.Conditions.ToList();

        var takeWith = MissingCorequisites(course, term, record);
        foreach (var code in takeWith)
        {
            if (!checks.TryGetValue(code, out var other) || other.Blocks.Count > 0)
                blocks.Add(FromGuide(RuleBook.R2, $"يجب تسجيلها مع {Name(code, term)}، وهي غير متاحة لك هذا الفصل.", Catalog));
            else
                conditions.AddRange(other.Conditions);
        }
        if (blocks.Count > 0) return new(course, CourseStatus.NotAllowed, blocks, []);

        if (FilledRequirement(course, term, student, record) is { } filled)
            return new(course, CourseStatus.NotNeeded, [filled], []);

        var reasons = conditions.Concat(WhyAllowed(course, takeWith, term, record)).ToList();
        return new(course, conditions.Count > 0 ? CourseStatus.Conditional : CourseStatus.Allowed, reasons, takeWith);
    }

    /// <summary>What stops the course by itself, before its corequisites are looked at.</summary>
    private AloneCheck CheckAlone(Course course, TermData term, StudentRecord student, AcademicRecord record)
    {
        var sections = term.SectionsOf(course.Code).ToList();
        var check = validator.Check(term, student, [new(course.Code, sections.FirstOrDefault()?.Number ?? "")]);

        static bool AboutTheCourse(RuleFinding f) =>
            f.Rule == RuleBook.R1 || f.Rule == RuleBook.R6 || f.Rule == RuleBook.R7;
        CourseReason Reason(RuleFinding f) => FromGuide(f.Rule, f.Message,
            f.Rule == RuleBook.R6 ? Timetable : f.Rule == RuleBook.R7 ? Plan : $"{Catalog} و{Plan}");

        var blocks = check.Violations.Where(AboutTheCourse).Select(Reason).ToList();
        if (sections.Count > 0 && sections.All(s => s.FreeSeats <= 0))
            blocks.Add(FromGuide(RuleBook.R5, $"كل شعب المادة ممتلئة ({sections.Count}).", Timetable));
        if (record.IsInProgress(course.Code))
            blocks.Add(new("تدرسها حالياً، ولم تظهر علامتها بعد.", Plan, []));

        return new(blocks, check.Conditions.Select(Reason).ToList());
    }

    /// <summary>Follows corequisites of corequisites, because all of them must be taken together.</summary>
    private static List<string> MissingCorequisites(Course course, TermData term, AcademicRecord record)
    {
        var missing = new List<string>();
        var next = new Queue<string>(course.Corequisites);
        while (next.TryDequeue(out var code))
        {
            bool Same(string other) => string.Equals(other, code, StringComparison.OrdinalIgnoreCase);
            if (Same(course.Code) || missing.Any(Same) || record.HasPassed(code)) continue;
            missing.Add(code);
            foreach (var more in term.FindCourse(code)?.Corequisites ?? []) next.Enqueue(more);
        }
        return missing;
    }

    /// <summary>
    /// A part of the plan that lets the student choose, such as electives, whose hours are already
    /// covered. Parts where every course is compulsory never count as filled.
    /// </summary>
    private static CourseReason? FilledRequirement(
        Course course, TermData term, StudentRecord student, AcademicRecord record)
    {
        if (record.CountedGrade(course.Code) is not null) return null; // repeating it to pass or improve

        foreach (var part in student.Requirements ?? [])
        {
            if (!part.CourseCodes.Contains(course.Code, StringComparer.OrdinalIgnoreCase)) continue;
            var courses = part.CourseCodes.Select(term.FindCourse).OfType<Course>().ToList();
            if (courses.Sum(c => c.CreditHours) <= part.RequiredHours) continue;

            var passed = courses.Where(c => record.HasPassed(c.Code)).Sum(c => c.CreditHours);
            var studying = courses.Where(c => !record.HasPassed(c.Code) && record.IsInProgress(c.Code)).Sum(c => c.CreditHours);
            if (passed + studying < part.RequiredHours) continue;

            var now = studying > 0 && passed < part.RequiredHours ? $"، منها {studying} تدرسها حالياً" : "";
            return new($"أكملت ساعات \"{part.Name}\": {passed + studying} من {part.RequiredHours}{now}.", Plan, []);
        }
        return null;
    }

    private static IEnumerable<CourseReason> WhyAllowed(
        Course course, List<string> takeWith, TermData term, AcademicRecord record)
    {
        if (record.CountedGrade(course.Code) is { } grade)
            yield return FromGuide(RuleBook.R7, $"علامتك السابقة فيها {Text(grade)}، وهي أقل من C، فيمكنك إعادتها.", Plan);

        var passed = course.Prerequisites.Where(record.HasPassed).ToList();
        foreach (var code in passed)
            yield return FromGuide(RuleBook.R1,
                $"نجحت في متطلبها السابق {Name(code, term)} بعلامة {Text(record.CountedGrade(code)!.Value)}.", $"{Catalog} و{Plan}");
        if (course.RequiredHours is { } hours)
            yield return FromGuide(RuleBook.R1, $"تحتاج {hours} ساعة منجزة، ولديك {record.CompletedHours}.", $"{Catalog} و{Plan}");
        if (course.Prerequisites.Count == 0 && course.RequiredHours is null)
            yield return new("ليس لها متطلب سابق.", Catalog, []);

        foreach (var code in takeWith)
            yield return FromGuide(RuleBook.R2, $"يجب تسجيلها مع {Name(code, term)} في نفس الجدول.", Catalog);

        var sections = term.SectionsOf(course.Code).ToList();
        var full = sections.Count(s => s.FreeSeats <= 0);
        yield return FromGuide(RuleBook.R6,
            $"مطروحة هذا الفصل، وعدد شعبها {sections.Count}{(full > 0 ? $"، منها {full} ممتلئة" : "")}.", Timetable);
    }

    private static CourseReason FromGuide(RuleInfo rule, string message, string source) => new(message, source, rule.GuideArticles, rule.Code);

    private static string Name(string code, TermData term) =>
        term.FindCourse(code) is { } course ? $"{course.Name} ({code})" : code;

    private static string Text(Grade grade) => grade.ToString().Replace("Plus", "+").Replace("Minus", "-").Replace("Passed", "ناجح");
}
