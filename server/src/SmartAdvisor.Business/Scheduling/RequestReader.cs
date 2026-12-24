using System.Text.RegularExpressions;
using SmartAdvisor.Business.Matching;
using SmartAdvisor.Business.Models;

namespace SmartAdvisor.Business.Scheduling;

public record UnderstoodItem(string Text, bool IsCondition);

/// <param name="Items">Shown to the student before the schedules, so a misunderstanding is seen.</param>
/// <param name="NotUnderstood">Every part that was not used. Nothing the student wrote is dropped silently.</param>
public record UnderstoodRequest(ScheduleRequest Request, IReadOnlyList<UnderstoodItem> Items, IReadOnlyList<string> NotUnderstood)
{
    /// <summary>False for text that asks for nothing we know, such as "where is the bus stop?".</summary>
    public bool CanBuild => Items.Count > 0 || NotUnderstood.Count == 0;
}

/// <summary>
/// Reads a request typed in Arabic or English with plain code, so it works offline. See SmartRequestReader for the rest.
/// The text can only become hours and wishes: there is no way for it to switch off a rule.
/// </summary>
public static partial class RequestReader
{
    private const int MaxLength = 1000, MaxSuggestions = 4;
    private const string Used = "|";

    public static UnderstoodRequest Read(string text, TermData term)
    {
        int? hours = null;
        var wishes = new List<Wish>();
        var items = new List<UnderstoodItem>();
        var unknown = new List<string>();
        var waitingDays = new List<DayOfWeek>(); // "Sunday and Thursday free": Sunday waits for "free"

        void Add(Wish wish)
        {
            if (wishes.Any(w => w with { IsCondition = wish.IsCondition } == wish)) return;
            wishes.Add(wish);
            items.Add(new(ScheduleBuilder.Describe(wish, term), wish.IsCondition));
        }

        foreach (var clause in Clauses(text.Length > MaxLength ? text[..MaxLength] : text))
        {
            if (Dialect.IsAllOrNothing(clause))
            {
                unknown.Add(WithHint(clause));
                continue;
            }
            var soft = SoftText().IsMatch(clause);
            var rest = SoftText().Replace(clause, Used);
            var negative = NegativeText().IsMatch(rest);
            rest = Dialect.Clause(rest, negative);
            negative = NegativeText().IsMatch(rest);
            var before = items.Count;

            (rest, var courses) = TakeCourses(rest, term);
            foreach (var course in courses)
                Add(new(negative ? WishKind.Exclude : WishKind.Include, !soft, CourseCode: course.Code));

            rest = HoursText().Replace(rest, m =>
            {
                if (hours is not null || !int.TryParse(m.Groups["n"].Value, out var n) || n == 0) return m.Value;
                hours = n;
                items.Add(new($"{n} ساعة", !soft));
                return Used;
            });

            // A time for one day only cannot be kept, and using it for the whole week would be wrong.
            if (TimeText().IsMatch(rest) && DayText().IsMatch(rest) && !FreeText().IsMatch(rest))
            {
                unknown.Add($"{clause} (اكتب الوقت لكل الأيام، أو اطلب اليوم فارغاً)");
                continue;
            }

            rest = TimeText().Replace(rest, m =>
            {
                if (ToWish(m, negative, !soft) is not { } wish) return m.Value;
                Add(wish);
                return Used;
            });

            // "Easy courses" cannot be promised, so it is always a preference.
            if (EasyText().IsMatch(rest) || negative && HardText().IsMatch(rest))
            {
                Add(new(WishKind.NoHardCourses, false));
                rest = HardText().Replace(EasyText().Replace(rest, Used), Used);
            }

            var days = DayText().Matches(rest).Select(m => ToDay(m.Groups["d"].Value)).ToList();
            var free = FreeText().IsMatch(rest);
            if (days.Count > 0 && free != negative)
            {
                foreach (var day in waitingDays.Concat(days)) Add(new(WishKind.FreeDay, !soft, Day: day));
                waitingDays.Clear();
                rest = FreeText().Replace(DayText().Replace(rest, Used), Used);
            }
            else if (days.Count > 0 && !free && items.Count == before && Leftover(DayText().Replace(rest, Used)).Count == 0)
            {
                waitingDays.AddRange(days);
                continue;
            }

            var leftover = Leftover(rest);
            if (leftover.Count == 0) continue;
            if (items.Count > before)
            {
                unknown.Add(WithHint(string.Join(' ', leftover)));
                continue;
            }

            // A short name such as "physics" is enough when only one course has it.
            var close = term.Courses.Where(c => leftover.All(w => SameWord(w, CourseText.NameKey(c.Name).Split(' ')))).ToList();
            if (negative && close.Count is > 1 and <= MaxSuggestions)
                foreach (var course in close) Add(new(WishKind.Exclude, !soft, CourseCode: course.Code));
            else if (close.Count == 1) Add(new(negative ? WishKind.Exclude : WishKind.Include, !soft, CourseCode: close[0].Code));
            else if (close.Count is > 1 and <= MaxSuggestions)
                unknown.Add($"{string.Join(' ', leftover)} (اكتب الاسم كاملاً: {string.Join(" أو ", close.Select(c => c.Name))})");
            else unknown.Add(WithHint(clause));
        }

        unknown.AddRange(waitingDays.Select(d => $"{ScheduleBuilder.DayName(d)} (هل تريده فارغاً؟)"));
        return new(new(hours, wishes), items, unknown);
    }

    internal static string WithHint(string clause) => Dialect.Hint(clause) is { } hint ? $"{clause} ({hint})" : clause;

    internal static bool HasDay(string text) => DayText().IsMatch(text);

    internal static HashSet<DayOfWeek> DaysIn(string text) => text.Split(' ').Where(w => w.Trim('و').Length > 2).Select(ToDay).ToHashSet();

    /// <summary>One wish in each part: split at punctuation, and at "and" when a new wish starts after it.</summary>
    private static IEnumerable<string> Clauses(string text) =>
        SentenceEnd().Split(CourseText.LatinDigits(text)).Select(CourseText.Normalize).Select(ReplaceNumberWords).Select(Dialect.Sentence)
            .SelectMany(s => NewWish().Split(s)).Select(s => s.Trim()).Where(s => s != "");

    private static (string Unused, List<Course> Courses) TakeCourses(string clause, TermData term)
    {
        var words = clause.Split(' ', StringSplitOptions.RemoveEmptyEntries).ToList();
        var found = new List<Course>();
        var names = term.Courses.SelectMany(c =>
        {
            var key = CourseText.NameKey(c.Name);
            var shorter = OpeningWords().Replace(key, "");
            return new[] { (Words: key.Split(' '), Course: c), (Words: shorter.Split(' '), Course: c), (Words: [c.Code], Course: c) };
        }).Where(n => string.Concat(n.Words).Length >= 4).OrderByDescending(n => n.Words.Length);

        foreach (var (name, course) in names)
            for (var i = 0; i + name.Length <= words.Count; i++)
            {
                if (!name.Select((w, k) => SameWord(w, [words[i + k]]) || SameWord(words[i + k], [w])).All(same => same)) continue;
                words.RemoveRange(i, name.Length);
                words.Insert(i, Used);
                if (!found.Contains(course)) found.Add(course);
            }
        return (string.Join(' ', words), found);
    }

    /// <summary>Also accepts a word joined to "و", "ب" or "ل", as in "وفيزياء".</summary>
    private static bool SameWord(string word, IEnumerable<string> others)
    {
        var key = CourseText.WithoutArticle(word);
        var joined = word.Length > 3 && word[0] is 'و' or 'ب' or 'ل' ? CourseText.WithoutArticle(word[1..]) : key;
        return others.Any(o => o == key || o == joined);
    }

    private static Wish? ToWish(Match m, bool negative, bool isCondition)
    {
        var (hour, half) = (int.Parse(m.Groups["h"].Value), m.Groups["ap"].Value);
        var early = m.Groups["before"].Success;
        var late = m.Groups["after"].Success;
        if (hour > 23 || !early && !late && !negative) return null;

        // Lectures are in the day: "2" is 14:00 unless the morning is said.
        var isMorning = half is "am" or "صباحا" or "الصبح";
        if (hour < 8 && !isMorning || half is "pm" or "مساء" or "العصر" && hour < 12) hour += hour < 12 ? 12 : 0;
        var time = new TimeOnly(hour, m.Groups["m"].Success ? int.Parse(m.Groups["m"].Value) : 0);

        var kind = !early && !late ? WishKind.NotAt : early == negative ? WishKind.NotBefore : WishKind.NotAfter;
        return new(kind, isCondition, Time: time);
    }

    /// <summary>True for words of a request, so that "I want 15 hours" is not taken for a name.</summary>
    internal static bool IsRequestWord(string word) =>
        Leftover(word).Count == 0 || word.Any(char.IsDigit) || DayText().IsMatch(word) || NegativeText().IsMatch(word)
        || EasyText().IsMatch(word) || HardText().IsMatch(word) || FreeText().IsMatch(word) || RequestVerb().IsMatch(word);

    private static List<string> Leftover(string clause) =>
        clause.Split(' ', StringSplitOptions.RemoveEmptyEntries)
            .Where(w => w != Used && !Ordinary.Contains(w) && !(w[0] == 'و' && Ordinary.Contains(w[1..]))).ToList();

    private static DayOfWeek ToDay(string word) => word switch
    {
        _ when word.Contains("حد") || word.StartsWith("sun") => DayOfWeek.Sunday,
        _ when word.Contains("اثنين") || word.Contains("اتنين") || word.StartsWith("mon") => DayOfWeek.Monday,
        _ when word.Contains("ثلاث") || word.Contains("تلات") || word.StartsWith("tue") => DayOfWeek.Tuesday,
        _ when word.Contains("ربع") || word.Contains("اربعا") || word.StartsWith("wed") => DayOfWeek.Wednesday,
        _ when word.Contains("خميس") || word.StartsWith("thu") => DayOfWeek.Thursday,
        _ when word.Contains("جمعه") || word.StartsWith("fri") => DayOfWeek.Friday,
        _ => DayOfWeek.Saturday,
    };

    private static string ReplaceNumberWords(string text) =>
        NumberWords.Aggregate(text, (t, n) => Regex.Replace(t, $@"\b(?:{n.Words})\b", n.Value));

    private static readonly (string Words, string Value)[] NumberWords =
    [
        ("اثنا عشر|اثني عشر|اثنتا عشره|اثنعش|اطنعش|اثناشر|اتناشر|اطناشر|twelve", "12"),
        ("ثلاثه عشر|ثلاث عشره|ثلاثطعش|تلتطعش|تلتاشر|تلاتاشر|ثلاثتاشر|thirteen", "13"),
        ("اربعه عشر|اربع عشره|اربعطعش|اربعتاشر|fourteen", "14"),
        ("خمسه عشر|خمس عشره|خمسطعش|خمستعش|خمستاشر|خمساشر|fifteen", "15"),
        ("سته عشر|ست عشره|سطعش|ستطعش|ستاشر|ستتاشر|sixteen", "16"),
        ("سبعه عشر|سبع عشره|سبعطعش|سبعتاشر|seventeen", "17"),
        ("ثمانيه عشر|ثماني عشره|ثمنطعش|تمنطعش|تمنتاشر|ثمنتاشر|eighteen", "18"),
        ("الثامنه|ثمانيه|تمانيه|eight", "8"),
        ("التاسعه|تسعه|nine", "9"),
        ("العاشره|عشره|ten", "10"),
    ];

    /// <summary>Words that carry no wish of their own. Any other unused word is shown to the student.</summary>
    private static readonly HashSet<string> Ordinary = (
        "بدي بدنا بديش بدناش حلو تمام ماشي اوك اوكي اريد احب حابب حابه اسجل نسجل سجل سجلي سجللي تسجيل هالفصل هذا هاد هاي الفصل فصل القادم الجاي محاضرات محاضره محاضراتي "
        + "المحاضرات دوام الدوام داوم اداوم شعب ماده مواد بمواد الماده المواد يوم ايام يكون تكون يكونو خلي خليلي خليه جدول الجدول جدولي ابني ابنيلي ابن اعمل اعملي "
        + "اعطيني ممكن لو سمحت سمحتي من في على علي الى مع عن و او بس يعني ما مش لا بدون بلا بلاش تجنب استبعد يبدا يبلش دوامي ولا لازم ضروري انا عندي شي اشي اي مرحبا السلام عليكم "
        + "شكرا كمان برضه ايضا الساعه ساعات ساعه معتمده اخذ اخد ناخذ لي الي "
        + "i want need would like to a an the this next term semester take register for please lecture lectures class classes course courses any no not "
        + "don t do with and but also my schedule build make me give hours hour credit credits on at day o clock have having in be hi hello without avoid "
        + "حطلي حط تحطلي تحط نزلي نزل ضيفلي ضيف بقدر اجي احضر اداوم حوالي تقريبا كحد اقصى الحد الاقصى اخلص اروح اطلع كله الاسبوع بالاسبوع "
        + "اياه اياها ببلش ابلش ببدا ابدا بخلص بروح بطلع بداوم بسجل باخذ باخد بحب حابة ودي نفسي عايز "
        + "هلا اهلا هاي مرحبتين كيفك كيف حالك فاهمني فاهم عليي فهمت يعطيك العافيه يعني طيب اوكيه يا اخوي حبيبي صباح مساء الخير النور "
        + "can come attend finish leave about around up most maximum max only is it of s m "
        + "never nothing exclude start starts starting").Split(' ').ToHashSet();

    [GeneratedRegex(@"[،,؛;\n!؟?|]|\.(?!\d)")]
    private static partial Regex SentenceEnd();

    [GeneratedRegex(@" (?=(?:و(?:ما|بديش|بدناش|بدون|بلا|بلاش|تجنب|استبعد|لا|مش|بدي|بدنا|اريد|يوم|خلي|يكون|قبل|بعد|بس|الاحد|الاثنين|الاتنين|الثلاثا|التلات|الاربعا|الخميس|الجمعه|السبت)|بدون|بلا|بلاش|تجنب|استبعد|and|but|with|without)\b)| (?=وال(?:ثلاثاء|تلاتاء|اربعاء)\b)")]
    private static partial Regex NewWish();

    [GeneratedRegex(@"\b(?:(?:اذا|لو|ان) (?:بتقدر|بتقدري|بنقدر|ممكن|امكن|في مجال|بزبط|زبط)|يا ?ريت|بفضل|افضل|يفضل|مش ضروري|if (?:you can|possible|u can)|when possible|preferably|ideally|i prefer|prefer)\b")]
    private static partial Regex SoftText();

    [GeneratedRegex(@"\b(?:و?ما|و?بديش|و?بدناش|و?مش|و?لا|و?ل?بدون|و?بلا|و?بلاش|و?تجنب|و?استبعد|no|not|don t|without|avoid|exclude|never|nothing)\b")]
    private static partial Regex NegativeText();

    [GeneratedRegex(@"(?<!\b(?:الساعه|at) )\b(?<n>\d{1,2}) (?:credit hours?|credits?|hours?|hrs?|ساعه|ساعات|س)\b(?! (?:فراغ|راحه|استراحه|break))")]
    private static partial Regex HoursText();

    [GeneratedRegex(@"(?:(?:\b(?<before>قبل|لحد|لغايه|حتى|before|earlier than|until)|\b(?<after>بعد|after|later than|from|من)) (?:الساعه |at )?(?:ال ?)?|\b(?:و?الساعه|ع الساعه|at) )(?<h>\d{1,2})(?: (?<m>00|15|30|45))?(?: ?(?<ap>am|pm|صباحا|الصبح|مساء|العصر|o clock))?\b(?! (?:ساعه|ساعات|hours?|credits?))|\b(?<h>\d{1,2})(?: (?<m>00|15|30|45))? ?(?<ap>am|pm|صباحا|الصبح|مساء|العصر|o clock)\b|\b(?<h>\d{1,2})(?: (?<m>00|15|30|45))?(?= (?:lectures?|class(?:es)?)\b)")]
    private static partial Regex TimeText();

    [GeneratedRegex(@"\b[وب]?(?<d>الاحد|الاثنين|الاتنين|الثلاثاء|الثلاثا|التلاتاء|التلاتا|الاربعاء|الاربعا|الخميس|الجمعه|السبت|(?:(?<=(?:يوم|ايام) )احد)|احد(?= و(?:ال)?(?:اثنين|اتنين|ثلاثا|تلاتا|اربعا|خميس))|اثنين|اتنين|ثلاثاء?|تلاتاء?|اربعاء?|خميس|جمعه|سبت|sun(?:day)?s?|mon(?:day)?s?|tue(?:s|sday)?s?|wed(?:nesday)?s?|thu(?:rs|rsday)?s?|fri(?:day)?s?|sat(?:urday)?s?)\b")]
    private static partial Regex DayText();

    [GeneratedRegex(@"\b(?:فاضي|فاضيه|فاضيين|فارغ|فارغه|فراغ|عطله|اجازه|اوف|free|off|empty)\b")]
    private static partial Regex FreeText();

    [GeneratedRegex(@"\b[وب]?(?:ال)?(?:سهل|سهله|سهلين|خفيف|خفيفه|مريح|easy|easier|light)\b")]
    private static partial Regex EasyText();

    [GeneratedRegex(@"\b[وب]?(?:ال)?(?:صعب|صعبه|صعبين|hard|difficult)\b")]
    private static partial Regex HardText();

    [GeneratedRegex(@"^(?:بحب|بفضل|افضل|بقدر|بداوم|بشتغل|بسجل|بكره|مشغول|مشغوله|حاب|طالب|طالبه|قبل|بعد|looking|busy|free|student)$")]
    private static partial Regex RequestVerb();

    [GeneratedRegex(@"^(?:مقدمه في|مقدمه|مبادئ|مباديء) ")]
    internal static partial Regex OpeningWords();
}
