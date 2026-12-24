using SmartAdvisor.Business.Models;
using SmartAdvisor.Business.Rules;
using SmartAdvisor.Business.Services;

namespace SmartAdvisor.Business.Scheduling;

/// <summary>
/// "Build my schedule": up to three schedules that keep every condition and as many preferences as
/// possible. Plain code with no AI, and every schedule passes <see cref="ScheduleValidator"/> before it is returned.
/// </summary>
public class ScheduleBuilder(CourseAdvisor advisor, ScheduleValidator validator, RegistrationPolicy policy)
{
    private const int MaxOptions = 3, MaxPreferences = 6, UsualHours = 15;
    private const string Request = "طلب الطالب", Plan = "خطة الطالب";

    public ScheduleResult Build(TermData term, StudentRecord student, ScheduleRequest request)
    {
        var record = new AcademicRecord(student.Attempts);
        var onProbation = policy.IsOnProbation(record.Gpa);
        var advice = advisor.Advise(term, student).ToDictionary(a => a.Course.Code, StringComparer.OrdinalIgnoreCase);
        var notes = new List<CourseReason>();

        var conditions = request.Wishes.Where(w => w.IsCondition).ToList();
        var preferences = request.Wishes.Where(w => !w.IsCondition).Take(MaxPreferences).ToList();
        var (levels, above) = HourLevels(request.Hours, student, record, onProbation, notes);
        var search = new SectionSearch(Candidates(term, advice, record, request),
            policy.HardCourseDifficulty, onProbation ? policy.MaxHardCoursesOnProbation : policy.MaxHardCourses);

        foreach (var wish in conditions.Where(w => w.Kind == WishKind.Include))
            if (WhyNotPossible(wish.CourseCode!, advice) is { } reasons) notes.AddRange(reasons);

        // The most hours first, and for the same hours the most preferences.
        var schedules = new List<Section[]>();
        foreach (var hours in levels.Concat(above))
        {
            foreach (var kept in Subsets(preferences))
            {
                AddDifferent(schedules, search.Find([.. conditions, .. kept], hours)
                    .Select(set => set.Where(s => IsValid(term, student, s)).ToList()).Where(set => set.Count > 0).ToList());
                if (schedules.Count == MaxOptions) break;
            }
            if (schedules.Count > 0) break;
        }

        var reached = schedules.Count == 0 ? 0 : Hours(schedules[0], term);
        if (reached > levels[0])
            notes.Add(new($"لا يوجد جدول من {levels[0]} ساعة بالضبط ضمن شروطك، والأقرب هو {reached} ساعة.", Request, []));
        if (reached < levels[0]) notes.AddRange(WhyFewer(search, conditions, levels, reached, term));

        var unmet = new Dictionary<Wish, string>();
        foreach (var wish in preferences.Where(_ => schedules.Count > 0))
            unmet[wish] = schedules.Any(s => IsMet(wish, s, term))
                ? "غير محقق في هذا الجدول، ومحقق في جدول آخر من المقترحات."
                : WhyUnmet(search, conditions, wish, levels, reached, advice);

        return new(schedules.Select(s => ToOption(s, term, student, request, advice, unmet)).ToList(), notes);
    }

    /// <summary>
    /// Checks a schedule that comes back from the browser, so what is saved never depends on trusting it.
    /// Null when a section does not exist or a rule is broken.
    /// </summary>
    public ScheduleOption? Check(TermData term, StudentRecord student, IReadOnlyList<SectionKey> keys)
    {
        var sections = keys.Select(term.FindSection).OfType<Section>().ToArray();
        if (sections.Length == 0 || sections.Length != keys.Count || !IsValid(term, student, sections)) return null;
        var advice = advisor.Advise(term, student).ToDictionary(a => a.Course.Code, StringComparer.OrdinalIgnoreCase);
        return ToOption(sections, term, student, new(null, []), advice, []);
    }

    /// <summary>
    /// The numbers of hours to try, best first, all inside the limits of articles 3, 4 and 5. The ones above
    /// what was asked are only for when nothing at or below it is possible.
    /// </summary>
    private (List<int> Levels, List<int> Above) HourLevels(
        int? asked, StudentRecord student, AcademicRecord record, bool onProbation, List<CourseReason> notes)
    {
        var mayOverload = student.AdvisorApproved && record.Gpa >= policy.MinGpaForApproval;
        var max = onProbation ? policy.MaxHoursOnProbation : mayOverload ? policy.MaxHoursWithApproval : policy.MaxHours;
        var left = student.PlanHours - record.CompletedHours;
        var isLastTerm = left > 0 && left < policy.MinHours; // article 3 lets them take just what is left

        var wanted = asked ?? Math.Min(UsualHours, max);
        if (asked is null) notes.Add(new($"لم تحدد عدد الساعات، فاعتمدنا {wanted}.", Request, []));

        if (wanted > max)
        {
            notes.Add(onProbation
                ? new($"طلبت {wanted} ساعة، والحد الأعلى لك {max} لأن معدلك {record.Gpa} أقل من {policy.ProbationBelowGpa:0.0}.", Plan, [5])
                : new($"طلبت {wanted} ساعة، والحد الأعلى لك {max}. ما فوق {policy.MaxHours} يحتاج موافقة المرشد ومعدل {policy.MinGpaForApproval:0.0} أو أعلى، ولا يتجاوز {policy.MaxHoursWithApproval}.", Plan, [4]));
            wanted = max;
        }
        else if (wanted < policy.MinHours && !(isLastTerm && wanted == left))
        {
            notes.Add(new($"طلبت {wanted} ساعة، والحد الأدنى {policy.MinHours}.", Request, [3]));
            wanted = policy.MinHours;
        }

        var levels = Enumerable.Range(policy.MinHours, Math.Max(0, wanted - policy.MinHours + 1)).Reverse().ToList();
        if (isLastTerm) levels.Add(left!.Value);
        return (levels.Where(h => h <= wanted).ToList(), Enumerable.Range(wanted + 1, Math.Max(0, max - wanted)).ToList());
    }

    /// <summary>Failed courses first, then the ones that open the most courses. Improving a pass comes last.</summary>
    private static List<Candidate> Candidates(
        TermData term, Dictionary<string, CourseAdvice> advice, AcademicRecord record, ScheduleRequest request)
    {
        bool Asked(CourseAdvice a) => request.Wishes.Any(w =>
            w.Kind == WishKind.Include && string.Equals(w.CourseCode, a.Course.Code, StringComparison.OrdinalIgnoreCase));

        return term.Courses.Select(c => advice[c.Code])
            .Where(a => a.Status is CourseStatus.Allowed or CourseStatus.Conditional || a.Status == CourseStatus.NotNeeded && Asked(a))
            .OrderBy(a => a.Status == CourseStatus.Conditional)
            .ThenBy(a => record.CountedGrade(a.Course.Code) switch { Grade.F => 0, null => 1, _ => 2 })
            .ThenByDescending(a => a.TakeWith.Append(a.Course.Code).Max(code => Opens(code, term, record)))
            .Select(a => new Candidate(a.Course, UsefulSections(a.Course, term), a.Status == CourseStatus.Conditional, a.TakeWith))
            .ToList();
    }

    /// <summary>How many courses the student has not passed yet depend on this one, directly or not.</summary>
    private static int Opens(string code, TermData term, AcademicRecord record)
    {
        var opened = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { code };
        int before;
        do
        {
            before = opened.Count;
            opened.UnionWith(term.Courses.Where(c => !record.HasPassed(c.Code) && c.Prerequisites.Any(opened.Contains)).Select(c => c.Code));
        } while (opened.Count > before);
        return opened.Count - 1;
    }

    /// <summary>Open sections, one for each different timing, with a known free seat preferred.</summary>
    private static List<Section> UsefulSections(Course course, TermData term) =>
        term.SectionsOf(course.Code).Where(s => s.FreeSeats is null or > 0)
            .OrderBy(s => s.FreeSeats is null)
            .ThenBy(s => int.TryParse(s.Number, out var n) ? n : int.MaxValue).ThenBy(s => s.Number, StringComparer.Ordinal)
            .DistinctBy(TimingKey).ToList();

    private static string TimingKey(Section s) =>
        string.Join('|', s.Meetings.OrderBy(m => m.Day).ThenBy(m => m.Start).Select(m => $"{m.Day}{m.Start:HHmm}{m.End:HHmm}"));

    /// <summary>All preferences first, then every way to drop one, and so on. Earlier ones are kept longer.</summary>
    private static IEnumerable<List<Wish>> Subsets(List<Wish> wishes) =>
        Enumerable.Range(0, 1 << wishes.Count)
            .OrderBy(dropped => int.PopCount(dropped)).ThenByDescending(dropped => dropped)
            .Select(dropped => wishes.Where((_, i) => (dropped >> i & 1) == 0).ToList());

    /// <summary>Different courses make a better choice than the same courses at other times.</summary>
    private static void AddDifferent(List<Section[]> schedules, List<List<Section[]>> sets)
    {
        static string Key(Section[] s) => string.Join(',', s.Select(x => $"{x.CourseCode}-{x.Number}").Order(StringComparer.Ordinal));
        var known = schedules.Select(Key).ToHashSet();
        for (var i = 0; i < sets.Select(s => s.Count).DefaultIfEmpty().Max(); i++)
        foreach (var set in sets.Where(s => s.Count > i))
            if (schedules.Count < MaxOptions && known.Add(Key(set[i]))) schedules.Add(set[i]);
    }

    private bool IsValid(TermData term, StudentRecord student, Section[] schedule) =>
        validator.Check(term, student, Keys(schedule)).IsValid;

    private static List<SectionKey> Keys(Section[] schedule) => schedule.Select(s => new SectionKey(s.CourseCode, s.Number)).ToList();

    private static int Hours(Section[] schedule, TermData term) => schedule.Sum(s => term.FindCourse(s.CourseCode)!.CreditHours);

    private bool IsMet(Wish wish, Section[] schedule, TermData term)
    {
        bool Has() => schedule.Any(s => string.Equals(s.CourseCode, wish.CourseCode, StringComparison.OrdinalIgnoreCase));
        return wish.Kind switch
        {
            WishKind.Include => Has(),
            WishKind.Exclude => !Has(),
            WishKind.NoHardCourses => schedule.All(s => term.FindCourse(s.CourseCode)!.Difficulty < policy.HardCourseDifficulty),
            _ => schedule.All(s => SectionSearch.Suits(s, wish)),
        };
    }

    private static IEnumerable<CourseReason>? WhyNotPossible(string code, Dictionary<string, CourseAdvice> advice) =>
        !advice.TryGetValue(code, out var a) ? [new($"المادة {code} غير موجودة في الكتالوج.", "كتالوج المواد", [])]
        : a.Status == CourseStatus.NotAllowed ? a.Reasons.Select(r => r with { Message = $"{a.Course.Name}: {r.Message}" })
        : null;

    /// <summary>Finds which condition costs hours by trying the request without it.</summary>
    private static IEnumerable<CourseReason> WhyFewer(
        SectionSearch search, List<Wish> conditions, List<int> levels, int reached, TermData term)
    {
        var result = (reached, search.IsComplete) switch
        {
            (0, true) => "لا يوجد جدول يحقق كل شروطك",
            (0, false) => "لم نجد جدولاً يحقق كل شروطك",
            (_, true) => $"أكثر ما يمكن هو {reached} ساعة من {levels[0]}",
            _ => $"أكثر ما وجدناه هو {reached} ساعة من {levels[0]}",
        };
        var blamed = false;
        foreach (var wish in conditions)
        {
            var without = levels.FirstOrDefault(h => h > reached && search.Find(conditions.Where(c => c != wish).ToList(), h).Count > 0);
            if (without == 0) continue;
            blamed = true;
            yield return new($"{result}. بدون شرط \"{Describe(wish, term)}\" يمكن الوصول إلى {without} ساعة.", Request, []);
        }
        if (!blamed)
            yield return new($"{result}، لأن المواد المتاحة لك هذا الفصل لا تجتمع في ساعات أكثر دون مخالفة قاعدة أو شرط.",
                "جدول الفصل", [3, 9, 11]);
    }

    private static string WhyUnmet(SectionSearch search, List<Wish> conditions, Wish wish, List<int> levels, int reached,
        Dictionary<string, CourseAdvice> advice)
    {
        if (wish.Kind == WishKind.Include && WhyNotPossible(wish.CourseCode!, advice)?.FirstOrDefault() is { } reason)
            return reason.Message;
        var possible = levels.FirstOrDefault(h => h < reached && search.Find([.. conditions, wish], h).Count > 0);
        var available = search.HoursAvailable([.. conditions, wish]);
        if (available < levels[^1])
            return $"المواد المتاحة لك التي تحقق هذا التفضيل مجموعها {available} ساعات فقط، والحد الأدنى للجدول {levels[^1]}.";
        var start = search.IsComplete ? $"لا يوجد جدول من {reached} ساعة يحقق هذا التفضيل" : $"لم نجد جدولاً من {reached} ساعة يحقق هذا التفضيل";
        return possible > 0 ? $"{start}. أكثر ما يمكن معه هو {possible} ساعة." : $"{start}، ولا بساعات أقل ضمن الحد المسموح.";
    }

    private ScheduleOption ToOption(Section[] schedule, TermData term, StudentRecord student, ScheduleRequest request,
        Dictionary<string, CourseAdvice> advice, Dictionary<Wish, string> unmet)
    {
        var check = validator.Check(term, student, Keys(schedule));
        return new(check.TotalHours,
            schedule.OrderBy(s => s.CourseCode, StringComparer.Ordinal)
                .Select(s => new ScheduledCourse(term.FindCourse(s.CourseCode)!, s, advice[s.CourseCode].Reasons)).ToList(),
            request.Wishes.Select(w => IsMet(w, schedule, term)
                ? new WishOutcome(Describe(w, term), w.IsCondition, true, null)
                : new WishOutcome(Describe(w, term), w.IsCondition, false, unmet.GetValueOrDefault(w))).ToList(),
            check.Conditions);
    }

    public static string DayName(DayOfWeek day) => DayNames[(int)day];

    private static readonly string[] DayNames = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

    public static string Describe(Wish wish, TermData term) => wish.Kind switch
    {
        WishKind.NotBefore => $"لا محاضرات قبل {wish.Time:HH:mm}",
        WishKind.NotAfter => $"لا محاضرات بعد {wish.Time:HH:mm}",
        WishKind.NotAt => $"لا محاضرات بين {wish.Time:HH:mm} و{wish.Time!.Value.AddHours(1):HH:mm}",
        WishKind.FreeDay => $"يوم {DayNames[(int)wish.Day!]} فارغ",
        WishKind.NoHardCourses => "بدون مواد صعبة (صعوبتها 4 أو 5)",
        WishKind.Include => $"تسجيل {term.FindCourse(wish.CourseCode!)?.Name ?? wish.CourseCode}",
        _ => $"بدون {term.FindCourse(wish.CourseCode!)?.Name ?? wish.CourseCode}",
    };
}
