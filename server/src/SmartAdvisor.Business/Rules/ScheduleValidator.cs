using SmartAdvisor.Business.Models;
using SmartAdvisor.Business.Services;

namespace SmartAdvisor.Business.Rules;

/// <summary>
/// Checks a proposed schedule against all nine rules and reports every one it breaks.
/// Plain code with no AI: the same input always gives the same answer.
/// </summary>
public class ScheduleValidator(RegistrationPolicy policy)
{
    public ScheduleCheck Check(TermData term, StudentRecord student, IReadOnlyList<SectionKey> schedule)
    {
        var record = new AcademicRecord(student.Attempts);
        var onProbation = policy.IsOnProbation(record.Gpa);
        var codes = schedule.Select(k => k.CourseCode).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
        var courses = codes.Select(term.FindCourse).OfType<Course>().ToList();
        // Times and seats come from the timetable, never from the caller.
        var sections = schedule.Select(term.FindSection).OfType<Section>().ToList();
        var hours = courses.Sum(c => c.CreditHours);

        var violations = new List<RuleFinding>();
        var conditions = new List<RuleFinding>();

        CheckPrerequisites(courses, record, violations, conditions);
        CheckCorequisites(courses, codes, record, violations);
        CheckOverlaps(sections, violations);
        CheckHours(hours, student, onProbation, record, violations);
        CheckSeats(sections, violations);
        CheckOffered(schedule, term, violations);
        CheckRepeats(courses, record, violations);
        CheckOneSectionPerCourse(schedule, violations);
        CheckHardCourses(courses, onProbation, violations);

        return new ScheduleCheck(violations, conditions, hours);
    }

    private static void CheckPrerequisites(
        List<Course> courses, AcademicRecord record, List<RuleFinding> violations, List<RuleFinding> conditions)
    {
        foreach (var course in courses.Where(c => record.CompletedHours < c.RequiredHours))
            violations.Add(new(RuleBook.R1,
                $"المادة {course.Code} تحتاج إنهاء {course.RequiredHours} ساعة، والمنجز {record.CompletedHours}.", [course.Code]));

        foreach (var course in courses)
        foreach (var prerequisite in course.Prerequisites.Where(p => !record.HasPassed(p)))
        {
            if (record.IsInProgress(prerequisite))
            {
                conditions.Add(new(RuleBook.R1,
                    $"المادة {course.Code} مسموحة بشرط النجاح في {prerequisite} التي تدرسها حالياً.", [course.Code, prerequisite]));
            }
            else
            {
                var placementHint = MentionsPlacementExam(course.Notes)
                    ? " (أو النجاح في امتحان المستوى حسب ملاحظات الكتالوج — يُؤكد من القبول والتسجيل)"
                    : "";
                violations.Add(new(RuleBook.R1,
                    $"المادة {course.Code} تحتاج النجاح في المتطلب السابق {prerequisite}{placementHint}.", [course.Code, prerequisite]));
            }
        }
    }

    private static bool MentionsPlacementExam(string? notes) =>
        notes is not null
        && (notes.Contains("امتحان المستوى", StringComparison.Ordinal)
            || notes.Contains("placement exam", StringComparison.OrdinalIgnoreCase));

    private static void CheckCorequisites(
        List<Course> courses, List<string> codes, AcademicRecord record, List<RuleFinding> violations)
    {
        foreach (var course in courses)
        foreach (var corequisite in course.Corequisites)
        {
            if (!record.HasPassed(corequisite) && !codes.Contains(corequisite, StringComparer.OrdinalIgnoreCase))
                violations.Add(new(RuleBook.R2,
                    $"المادة {course.Code} تحتاج المتطلب المرافق {corequisite} في نفس الجدول أو النجاح به سابقاً.",
                    [course.Code, corequisite]));
        }
    }

    private static void CheckOverlaps(List<Section> sections, List<RuleFinding> violations)
    {
        for (var i = 0; i < sections.Count; i++)
        for (var j = i + 1; j < sections.Count; j++)
        {
            var (a, b) = (sections[i], sections[j]);
            if (a.Meetings.Any(m => b.Meetings.Any(m.Overlaps)))
                violations.Add(new(RuleBook.R3,
                    $"يوجد تعارض بين {a.CourseCode} شعبة {a.Number} و{b.CourseCode} شعبة {b.Number}.",
                    [a.CourseCode, b.CourseCode]));
        }
    }

    private void CheckHours(int hours, StudentRecord student, bool onProbation, AcademicRecord record, List<RuleFinding> violations)
    {
        void Break(string message) => violations.Add(new(RuleBook.R4, message, []));

        // Article 3: a graduating student may take less when it is all that is left.
        var isLastTerm = hours > 0 && hours == student.PlanHours - record.CompletedHours;
        if (hours < policy.MinHours && !isLastTerm)
            Break($"مجموع الساعات {hours}، والحد الأدنى {policy.MinHours}.");

        if (onProbation)
        {
            if (hours > policy.MaxHoursOnProbation)
                Break($"مجموع الساعات {hours}، والحد الأعلى للطالب المنذر {policy.MaxHoursOnProbation}.");
        }
        else if (hours > policy.MaxHoursWithApproval)
        {
            Break($"مجموع الساعات {hours}، ولا يمكن تجاوز {policy.MaxHoursWithApproval} بأي حال.");
        }
        else if (hours > policy.MaxHours)
        {
            if (!student.AdvisorApproved)
                Break($"مجموع الساعات {hours}، وما فوق {policy.MaxHours} يحتاج موافقة المرشد.");
            if (record.Gpa is null || record.Gpa < policy.MinGpaForApproval)
                Break($"مجموع الساعات {hours}، وما فوق {policy.MaxHours} يحتاج معدل {policy.MinGpaForApproval:0.0} أو أعلى.");
        }
    }

    private static void CheckSeats(List<Section> sections, List<RuleFinding> violations)
    {
        foreach (var section in sections.Where(s => s.FreeSeats <= 0))
            violations.Add(new(RuleBook.R5,
                $"المادة {section.CourseCode} شعبة {section.Number} ممتلئة.", [section.CourseCode]));
    }

    private static void CheckOffered(
        IReadOnlyList<SectionKey> schedule, TermData term, List<RuleFinding> violations)
    {
        foreach (var key in schedule)
        {
            var course = term.FindCourse(key.CourseCode);
            var sameName = course is null ? [] : term.SameNameOfferings(course);
            string? problem =
                course is null ? $"المادة {key.CourseCode} غير موجودة في الكتالوج."
                : sameName.Count > 0 ? $"المادة {key.CourseCode} غير مطروحة برمزها، ولكن يوجد نفس الاسم برمز {string.Join(" أو ", sameName.Select(o => FormatOffering(o, course)))}. لم يتم تأكيد أنها المادة نفسها، راجع دائرة القبول والتسجيل."
                : !term.SectionsOf(key.CourseCode).Any() ? $"المادة {key.CourseCode} غير مطروحة هذا الفصل."
                : term.FindSection(key) is null ? $"المادة {key.CourseCode} ليس لها شعبة {key.SectionNumber} في الجدول."
                : null;
            if (problem is not null)
                violations.Add(new(RuleBook.R6, problem, [key.CourseCode]));
        }
    }

    private static string FormatOffering(SameNameOffering offering, Course course) =>
        offering.CreditHours is { } hours && hours != course.CreditHours
            ? $"{offering.Code} ({hours} ساعات بدل {course.CreditHours})"
            : offering.Code;

    private static void CheckRepeats(List<Course> courses, AcademicRecord record, List<RuleFinding> violations)
    {
        foreach (var course in courses.Where(c => record.CountedGrade(c.Code) >= Grade.C))
            violations.Add(new(RuleBook.R7,
                $"المادة {course.Code} ناجح بها سابقاً بعلامة C أو أعلى، فلا تعاد.", [course.Code]));
    }

    private static void CheckOneSectionPerCourse(IReadOnlyList<SectionKey> schedule, List<RuleFinding> violations)
    {
        foreach (var group in schedule.GroupBy(k => k.CourseCode, StringComparer.OrdinalIgnoreCase).Where(g => g.Count() > 1))
            violations.Add(new(RuleBook.R8,
                $"المادة {group.Key} مختارة {group.Count()} مرات، والمسموح شعبة واحدة.", [group.Key]));
    }

    private void CheckHardCourses(List<Course> courses, bool onProbation, List<RuleFinding> violations)
    {
        var hard = courses.Where(c => c.Difficulty >= policy.HardCourseDifficulty).Select(c => c.Code).ToList();
        var max = onProbation ? policy.MaxHardCoursesOnProbation : policy.MaxHardCourses;
        if (hard.Count > max)
            violations.Add(new(RuleBook.R9, $"عدد المواد الصعبة {hard.Count}، والحد الأعلى {max}.", hard));
    }
}
