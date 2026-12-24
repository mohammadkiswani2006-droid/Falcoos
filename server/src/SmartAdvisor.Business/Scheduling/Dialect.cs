using System.Text.RegularExpressions;
using SmartAdvisor.Business.Rules;

namespace SmartAdvisor.Business.Scheduling;

/// <summary>
/// Rewrites everyday wording into the few forms that RequestReader knows, such as "عال 2" into "الساعه 2".
/// The text is already normalized: no hamza, "ه" for "ة", and Latin digits.
/// </summary>
internal static partial class Dialect
{
    private static readonly RegistrationPolicy Policy = new();
    private static readonly string[] WeekDays = ["الاحد", "الاثنين", "الثلاثاء", "الاربعاء", "الخميس"];

    /// <summary>Before the sentence is split into wishes.</summary>
    public static string Sentence(string text)
    {
        text = Quarter().Replace(Half().Replace(text, "${n} 30"), "${n} 15");
        text = AtHour().Replace(text, "الساعه ");
        text = HourRange().Replace(text, "${last} ");
        text = MostHours().Replace(text, $"{Policy.MaxHours} ساعه");
        text = LeastHours().Replace(text, $"{Policy.MinHours} ساعه");
        text = Cannot().Replace(text, "ما ");
        // "Only Sunday and Tuesday" means that the other days are free.
        return OnlyDays().Replace(text, m =>
        {
            var wanted = RequestReader.DaysIn(m.Groups["days"].Value);
            return string.Join(' ', WeekDays.Where((_, i) => !wanted.Contains((DayOfWeek)i)).Select(d => $"يوم {d}")) + " فاضي";
        });
    }

    /// <summary>One wish. The meaning of some words changes when the wish is a refusal.</summary>
    public static string Clause(string text, bool negative)
    {
        text = TimeRange().Replace(text, m =>
        {
            var (from, to) = (Hour(m.Groups["from"].Value), Hour(m.Groups["to"].Value));
            if (!negative) return $"بعد الساعه {m.Groups["from"].Value}{m.Groups["fm"].Value} قبل الساعه {m.Groups["to"].Value}{m.Groups["tm"].Value}";
            return from < to && m.Groups["fm"].Value + m.Groups["tm"].Value == ""
                ? string.Join(' ', Enumerable.Range(from, to - from).Select(h => $"الساعه {h}")) : m.Value;
        });
        if (negative) return text;
        text = Busy().Replace(text, "مش ");
        return Start().Replace(Finish().Replace(text, "قبل الساعه "), "بعد الساعه ");
    }

    /// <summary>What to write instead, for a wish that is clear to a person but has no exact value here.</summary>
    public static string? Hint(string clause) =>
        StartBefore().IsMatch(clause) || Vague().IsMatch(clause) ? "اكتب الساعة، مثل: لا محاضرات قبل 10"
        : DayCount().IsMatch(clause) ? "اكتب أسماء الأيام التي تريدها فارغة"
        : CourseCount().IsMatch(clause) ? "اكتب عدد الساعات بدل عدد المواد"
        : Gaps().IsMatch(clause) ? "لا يمكن التحكم بالفراغات بين المحاضرات"
        : null;

    /// <summary>True when using only a part would be wrong, as in "I work on Tuesday evenings".</summary>
    public static bool IsAllOrNothing(string clause) =>
        StartBefore().IsMatch(clause) || Vague().IsMatch(clause) && RequestReader.HasDay(clause);

    private static int Hour(string text) => int.Parse(text) is var h && h < 8 ? h + 12 : h;

    private const string Day = "(?:ال)?(?:احد|اثنين|اتنين|ثلاثاء?|تلاتاء?|اربعاء?|خميس|جمعه|سبت)|(?:sun|mon|tues|wednes|thurs)days?";
    private const string NotCount = @"(?! (?:ساعه|ساعات|ماده|مواد|يوم|ايام|hours?|credits?|courses?|days?))";

    [GeneratedRegex(@"(?<n>\b\d{1,2}|\bال ?\d{1,2}) ?ونصف?\b")]
    private static partial Regex Half();

    [GeneratedRegex(@"(?<n>\b\d{1,2}|\bال ?\d{1,2}) ?وربع\b")]
    private static partial Regex Quarter();

    [GeneratedRegex(@"\b(?:(?:ع|عل|ب)الساعه |(?:عال|بال|ال|ع) ?(?=\d{1,2}\b" + NotCount + "))")]
    private static partial Regex AtHour();

    [GeneratedRegex(@"\b(?:(?:من|بين|between|from) )?\d{1,2} (?:(?:ل|الى|لحد|او|و|to|or|and) ?)?(?<last>\d{1,2}) (?=(?:ساعه|ساعات|hours?|credits?)\b)")]
    private static partial Regex HourRange();

    [GeneratedRegex(@"\b(?:اكثر|اكتر|اعلى|اقصى) (?:عدد )?(?:ساعات|ساعه)(?: ممكنه?)?|\b(?:max|maximum|most) (?:hours|credits)(?: possible)?\b")]
    private static partial Regex MostHours();

    [GeneratedRegex(@"\b(?:اقل|ادنى) (?:عدد )?(?:ساعات|ساعه)(?: ممكنه?)?|\b(?:min|minimum|fewest|least) (?:hours|credits)(?: possible)?\b")]
    private static partial Regex LeastHours();

    [GeneratedRegex(@"\b(?:ما ?(?:بقدر|بقدرش|فيني|بزبط|بيزبط|بناسبني|بيناسبني)|بقدرش|مش قادر|can t|cannot|can not) ")]
    private static partial Regex Cannot();

    [GeneratedRegex(@"\b(?:اداوم|دوامي|دوام|اجي|محاضرات|محاضراتي|classes|lectures|come) (?:بس|فقط|only) (?:(?:يوم|ايام|on) )?(?<days>(?:" + Day + @")(?:(?: و ?| and | )(?:" + Day + @"))*)\b(?! (?:فاضي|فارغ|عطله|اوف|free|off))")]
    private static partial Regex OnlyDays();

    [GeneratedRegex(@"\b(?:من|بين|between|from) (?:الساعه )?(?<from>\d{1,2})(?<fm> (?:15|30|45))? (?:ل|لل|الى|لحد|لغايه|حتى|و|to|and|until) ?(?:الساعه )?(?<to>\d{1,2})(?<tm> (?:15|30|45))?\b" + NotCount)]
    private static partial Regex TimeRange();

    [GeneratedRegex(@"\b(?:عندي (?:شغل|ارتباط|موعد)|بشتغل|مشغول|مشغوله|i work|i am busy|i m busy|busy) ")]
    private static partial Regex Busy();

    [GeneratedRegex(@"\b(?:و?[بحن]?[اين]?(?:خلص|روح|طلع)|finish|leave|end) (?:دوامي |الدوام |دوام )?(?:قبل |before |by |at |على )?(?:الساعه )?(?=\d)")]
    private static partial Regex Finish();

    [GeneratedRegex(@"\b(?:و?[بحن]?[اين]?(?:بدا|بلش)|start|begin) (?:دوامي |الدوام |دوام )?(?:من |at |from )?(?:الساعه )?(?=\d)")]
    private static partial Regex Start();

    [GeneratedRegex(@"^(?!.*\b(?:ما|لا|ولا|مش|no|not|don t)\b).*\b(?:و?[بحن]?[اين]?(?:بدا|بلش)|start|begin) (?:\S+ )?(?:قبل|before)\b")]
    private static partial Regex StartBefore();

    // "8 الصبح" and "8 am" have an hour, so they are exact.
    [GeneratedRegex(@"(?<!\d )\b(?:ال)?(?:صبح|صباح|صباحا|بكير|بدري|ظهر|عصر|مسا|مساء|ليل|متاخر|متاخره|mornings?|early|noon|afternoons?|evenings?|late)\b")]
    private static partial Regex Vague();

    [GeneratedRegex(@"\b(?:يومين|\d ايام|\d days|ايام اقل|اقل ايام)\b")]
    private static partial Regex DayCount();

    [GeneratedRegex(@"\b(?:مادتين|\d (?:مواد|courses|classes))\b")]
    private static partial Regex CourseCount();

    [GeneratedRegex(@"\b(?:ال)?(?:فراغات|فراغ|مضغوط|gaps?|compact)\b")]
    private static partial Regex Gaps();
}
