using SmartAdvisor.Business.Guide;
using SmartAdvisor.Business.Import;
using SmartAdvisor.Business.Matching;
using SmartAdvisor.Business.Models;
using SmartAdvisor.Business.Rules;
using SmartAdvisor.Business.Scheduling;
using SmartAdvisor.Business.Services;

namespace SmartAdvisor.Api;

// The JSON shapes of client/src/lib/types.ts. Only shapes are made here: every decision is made in Business.

public record Bi(string Ar, string En)
{
    /// <summary>For words that come from the files or the rules, which exist in Arabic only.</summary>
    public static implicit operator Bi(string text) => new(text, text);
}

public record CourseView(string Code, string Name, int Credits, IReadOnlyList<string> Prerequisites, int? MinCompletedHours,
    IReadOnlyList<string> Corequisites, int Difficulty, string Notes);

/// <param name="Start">Minutes since midnight.</param>
public record SectionView(string Code, string Name, int? Credits, string Section, IReadOnlyList<string> Days,
    int? Start, int? End, string Room, string Instructor, int? Seats);

public record IssueView(string Level, int? Row, Bi Message);

public record ReasonView(string Rule, bool Ok, Bi Message, Quotation? Citation);

public record EligibilityView(CourseView Course, string Status, IReadOnlyList<ReasonView> Reasons, bool IsRetake,
    IReadOnlyList<string> RequiresCoreqs);

public record UnderstoodView(string Kind, Bi Text);

public record ItemView(CourseView Course, SectionView Section, bool Conditional, bool IsRetake);

public record OptionView(string Id, IReadOnlyList<ItemView> Items, int Credits, IReadOnlyList<Bi> PreferenceNotes,
    IReadOnlyList<ReasonView> Explanation, bool RequiresAdvisorApproval, IReadOnlyList<SectionKey> Sections);

public static class Views
{
    private static readonly Dictionary<string, Bi> RuleTexts = new()
    {
        ["R1"] = new("كل متطلب سابق ناجح بعلامة D أو أعلى.", "Every prerequisite is passed with D or higher."),
        ["R2"] = new("كل متطلب متزامن ناجح أو موجود في نفس الجدول.", "Every corequisite is passed or in this schedule."),
        ["R3"] = new("لا يوجد تعارض بين المحاضرات ولو بدقيقة.", "No lectures overlap, not even by a minute."),
        ["R5"] = new("لا توجد شعبة ممتلئة. الشعبة التي لا يذكر الجدول مقاعدها تأكد منها عند التسجيل.",
            "No section is full. Where the timetable does not list seats, check when you register."),
        ["R6"] = new("كل المواد مطروحة هذا الفصل.", "Every course is offered this term."),
        ["R7"] = new("لا توجد مادة ناجحة بعلامة C أو أعلى.", "No course already passed with C or higher."),
        ["R8"] = new("شعبة واحدة لكل مادة.", "One section for each course."),
    };

    public static CourseView ToView(this Course c) =>
        new(c.Code, c.Name, c.CreditHours, c.Prerequisites, c.RequiredHours, c.Corequisites, c.Difficulty, c.Notes ?? "");

    /// <summary>One row for each lecture time, because a section can meet at different times on different days.</summary>
    public static IEnumerable<SectionView> ToViews(this Section s)
    {
        SectionView View(IReadOnlyList<string> days, int? start, int? end) => new(s.OfferedCode ?? s.CourseCode, s.Name ?? "",
            s.CreditHours, s.Number, days, start, end, s.Room ?? "", s.Instructor ?? "", s.FreeSeats);
        static int Minutes(TimeOnly t) => t.Hour * 60 + t.Minute;

        return s.Meetings.Count == 0
            ? [View([], null, null)]
            : s.Meetings.GroupBy(m => (m.Start, m.End)).Select(g =>
                View(g.OrderBy(m => m.Day).Select(m => $"{m.Day}"[..3]).ToList(), Minutes(g.Key.Start), Minutes(g.Key.End)));
    }

    public static IEnumerable<IssueView> ToViews(this IReadOnlyList<RowIssue> issues) =>
        issues.Select(i => new IssueView("warning", i.Row, i.Message));

    public static string Symbol(this Grade grade) => grade switch
    {
        Grade.InProgress => "IP",
        Grade.Withdrawn => "W",
        Grade.Incomplete => "I",
        Grade.Passed => "P",
        _ => $"{grade}".Replace("Plus", "+").Replace("Minus", "-"),
    };

    public static Grade? ToGrade(string? symbol) =>
        Enum.GetValues<Grade>().Cast<Grade?>().FirstOrDefault(g => g!.Value.Symbol() == symbol);

    public static object ToView(this ActiveTerm term) => new
    {
        Catalog = term.Data.Courses.Select(c => c.ToView()),
        Sections = term.Data.Sections.SelectMany(s => s.ToViews()),
        Guide = term.Guide.Values,
        Term = term.Data.Sections.Select(s => s.Term).FirstOrDefault(t => t is not null) ?? "",
        HasSeats = term.Data.Sections.Any(s => s.FreeSeats is not null),
        Meta = new
        {
            CatalogFile = term.Sources[SourceFile.Catalog].Name,
            TimetableFile = term.Sources[SourceFile.Timetable].Name,
            GuideFile = term.Sources[SourceFile.Guide].Name,
            LoadedAt = term.Sources.Values.Max(s => s.UploadedAt),
            CatalogIssues = term.Sources[SourceFile.Catalog].Issues.ToViews(),
            TimetableIssues = term.Sources[SourceFile.Timetable].Issues.ToViews(),
        },
        Quotes = Enum.GetValues<QuoteTopic>().ToDictionary(t => $"{t}", t => GuideQuotes.Find(term.Guide, t)),
    };

    public static object ToView(this StudentPlan plan, TermData term, RegistrationPolicy policy)
    {
        var record = plan.Confirmed is null ? null : new AcademicRecord(plan.Confirmed.Attempts);
        return new
        {
            plan.FileName,
            PrintedGPA = plan.Document.PrintedGpa,
            plan.Document.PrintedHours,
            Requirements = plan.Document.Requirements.Select(r => new { r.Name, Required = r.RequiredHours }),
            Entries = plan.Document.Lines.Select((line, i) => ToEntry(line, i, plan, term)),
            Questions = plan.Review.Questions.Select(q => new
            {
                q.Id, Message = (Bi)q.Message, Options = q.Options.Select(o => new { o.Value, Label = (Bi)o.Label }),
            }),
            Answered = plan.Answers.Count,
            plan.Review.Notes,
            Confirmed = plan.Confirmed is not null,
            Record = new
            {
                plan.Review.Gpa,
                CompletedHours = plan.Review.CompletedHours ?? 0,
                PlanHours = plan.Document.PlanHours ?? 132,
                Probation = policy.IsOnProbation(plan.Review.Gpa),
                InProgress = plan.Document.Lines.Count(l => l.Grade == Grade.InProgress),
                PassedCourses = record is null ? 0 : plan.Confirmed!.Attempts.Select(a => a.CourseCode)
                    .Distinct(StringComparer.OrdinalIgnoreCase).Count(record.HasPassed),
            },
        };
    }

    private static object ToEntry(PlanLine line, int i, StudentPlan plan, TermData term)
    {
        var printed = CourseText.CleanCode(line.Code);
        var other = CourseText.CleanCode(line.EquivalentCode);
        var code = plan.Answers.GetValueOrDefault($"line-{i}")
            ?? (term.FindCourse(printed) is null && term.FindCourse(other) is not null ? other : printed);
        var grade = line.Grade?.Symbol()
            ?? (Enum.TryParse<Grade>(plan.Answers.GetValueOrDefault($"grade-{i}"), out var answered) ? answered.Symbol() : null);
        var hours = line.CreditHours != PlanLine.UnreadHours ? line.CreditHours
            : int.TryParse(plan.Answers.GetValueOrDefault($"hours-{i}"), out var given) ? given : (int?)null;
        return new
        {
            Id = $"{i}", RawCode = line.Code, Code = term.FindCourse(code) is null ? null : code, RawName = line.Name,
            Credits = hours, RawGrade = line.Grade?.Symbol() ?? "", Grade = grade, line.Term,
        };
    }

    public static EligibilityView ToView(this CourseAdvice advice, ActiveTerm term, AcademicRecord record)
    {
        var code = advice.Course.Code;
        var done = record.CountedGrade(code) >= Grade.C;
        var status = advice.Status switch
        {
            CourseStatus.Allowed => "allowed",
            CourseStatus.Conditional => "conditional",
            _ when record.IsInProgress(code) => "in_progress",
            _ when done => "passed",
            _ => "blocked",
        };
        var isOpen = advice.Status is CourseStatus.Allowed or CourseStatus.Conditional;
        return new(advice.Course.ToView(), status, advice.Reasons.Select(r => r.ToView(term, isOpen)).ToList(),
            record.CountedGrade(code) is not null && !done, advice.TakeWith);
    }

    private static ReasonView ToView(this CourseReason reason, ActiveTerm term, bool ok) =>
        new(reason.Rule ?? "DATA", ok, $"{reason.Message} (المصدر: {reason.Source})", QuoteFor(reason, term));

    private static Quotation? QuoteFor(CourseReason reason, ActiveTerm term) =>
        reason.Rule == "R7" && reason.Message.Contains("إعادتها")
            ? GuideQuotes.Find(term.Guide, QuoteTopic.R7Improve)
            : GuideQuotes.ForRule(term.Guide, reason.Rule);

    public static OptionView ToView(
        this ScheduleOption option, ActiveTerm term, AcademicRecord record, RegistrationPolicy policy, string id)
    {
        var onProbation = policy.IsOnProbation(record.Gpa);
        var overload = option.TotalHours > policy.MaxHours;
        var hard = option.Courses.Count(c => c.Course.Difficulty >= policy.HardCourseDifficulty);
        var conditional = option.Conditions.SelectMany(c => c.Courses.Take(1)).ToHashSet(StringComparer.OrdinalIgnoreCase);

        var rules = RuleBook.All.Select(rule => new ReasonView(rule.Code, true, rule.Code switch
        {
            "R4" => overload
                ? new Bi($"{option.TotalHours} ساعة، ومعدلك {record.Gpa}. يحتاج موافقة المرشد قبل اعتماده.",
                    $"{option.TotalHours} hours with GPA {record.Gpa}. The advisor must approve it first.")
                : new Bi($"{option.TotalHours} ساعة، ضمن الحد المسموح لك.", $"{option.TotalHours} hours, inside your limit."),
            "R9" => new Bi($"عدد المواد الصعبة {hard}، ضمن الحد المسموح لك.", $"{hard} hard course(s), inside your limit."),
            _ => RuleTexts[rule.Code],
        }, GuideQuotes.ForRule(term.Guide, rule.Code, onProbation, overload)));

        var courses = option.Courses.SelectMany(c => c.Reasons.Where(r => r.Rule != "R6").Take(2).Select(r =>
            new ReasonView(r.Rule ?? "DATA", true, $"{c.Course.Name}: {r.Message} (المصدر: {r.Source})", QuoteFor(r, term))));

        return new(id,
            option.Courses.SelectMany(c => c.Section.ToViews().Select(s => new ItemView(c.Course.ToView(), s,
                conditional.Contains(c.Course.Code), record.CountedGrade(c.Course.Code) is not null))).ToList(),
            option.TotalHours,
            option.Wishes.Select(w => (Bi)(w.IsMet ? $"✓ {w.Text}" : $"✗ {w.Text}: {w.Reason}"))
                .Concat(option.Conditions.Select(c => (Bi)$"تنبيه: {c.Message}")).ToList(),
            rules.Concat(courses).ToList(), overload,
            option.Courses.Select(c => new SectionKey(c.Section.CourseCode, c.Section.Number)).ToList());
    }

    /// <summary>A note from the schedule builder, with the articles it stands on.</summary>
    public static Bi ToNote(this CourseReason note) => note.GuideArticles.Count == 0
        ? note.Message : $"{note.Message} (دليل التسجيل، المادة {string.Join(" و", note.GuideArticles)})";
}
