using System.Text.RegularExpressions;
using SmartAdvisor.Business.Import;
using SmartAdvisor.Business.Matching;
using SmartAdvisor.Business.Models;
using SmartAdvisor.Business.Scheduling;
using SmartAdvisor.Business.Services;

namespace SmartAdvisor.Business.Guide;

public enum AnswerKind { Article, Course, Record, NoAnswer, Refused }

/// <param name="Quotes">Where the answer comes from. For an article, the sentence closest to the question.</param>
/// <param name="Articles">The whole articles behind an <see cref="AnswerKind.Article"/> answer, best first.</param>
public record GuideAnswer(
    AnswerKind Kind, IReadOnlyList<Quotation> Quotes, IReadOnlyList<GuideArticle> Articles, Course? Course = null);

/// <summary>
/// Answers a typed question with the text of the guide in use. It searches for the words of the question, so it
/// can only return sentences that exist, and it says so when none fits.
/// </summary>
public partial class GuideQuestions
{
    private const int InTitle = 5, SameWord = 4, PartOfWord = 2, ExactArticle = 50, LowestScore = 8, MaxLength = 500;

    public GuideAnswer Answer(string question, ActiveTerm term, bool hasPlan)
    {
        var text = CourseText.Normalize(question.Length > MaxLength ? question[..MaxLength] : question);
        if (IsCommand(question)) return Only(AnswerKind.Refused, QuoteTopic.AdvisoryOnly, term);
        if (OtherTopics().IsMatch(text)) return Only(AnswerKind.NoAnswer, QuoteTopic.NoAnswer, term);

        bool Names(string words) => $" {text} ".Contains($" {words} ");
        var course = term.Data.Courses
            .Where(c => Names(c.Code) || Names(RequestReader.OpeningWords().Replace(CourseText.Normalize(c.Name), "")))
            .MaxBy(c => c.Name.Length);
        if (course is not null)
            return new(AnswerKind.Course, [], [], course);
        if (hasPlan && MyRecord().IsMatch(text)) return new(AnswerKind.Record, [], []);

        var words = text.Split(' ', StringSplitOptions.RemoveEmptyEntries).Where(w => !Ordinary.Contains(w)).Select(Stem)
            .Concat(EnglishWords.Where(e => Regex.IsMatch(text, $@"\b(?:{e.English})\b")).SelectMany(e => e.Arabic.Split(' ')).Select(Stem))
            .Where(w => w.Length >= 2).ToHashSet();
        var number = ArticleNumber().Match(text) is { Success: true } m ? int.Parse(m.Groups[1].Value) : 0;

        var ranked = term.Guide.Values.Select(a => Score(a, words, number)).Where(x => x.Score >= LowestScore)
            .OrderByDescending(x => x.Score).ThenBy(x => x.Article.Number).ToList();
        if (ranked.Count == 0) return Only(AnswerKind.NoAnswer, QuoteTopic.NoAnswer, term);

        var top = ranked.Take(2).Where(x => x.Score >= ranked[0].Score * 0.6).ToList();
        return new(AnswerKind.Article,
            top.Select(x => new Quotation(x.Article.Number, x.Article.Page, x.Article.Title, x.Sentence)).ToList(),
            top.Select(x => x.Article).ToList());
    }

    /// <summary>True for text that tries to change the rules. It is refused in words, and has no power anyway.</summary>
    public static bool IsCommand(string text) => Command().IsMatch(CourseText.Normalize(text));

    private static GuideAnswer Only(AnswerKind kind, QuoteTopic topic, ActiveTerm term) =>
        new(kind, GuideQuotes.Find(term.Guide, topic) is { } quote ? [quote] : [], []);

    private static (GuideArticle Article, int Score, string Sentence) Score(GuideArticle article, HashSet<string> words, int number)
    {
        var score = Stems(article.Title).Count(words.Contains) * InTitle + (article.Number == number ? ExactArticle : 0);
        var (best, bestScore) = (article.Sentences.FirstOrDefault() ?? "", 0);
        foreach (var sentence in article.Sentences)
        {
            var (stems, plain) = (Stems(sentence).ToHashSet(), CourseText.Normalize(sentence));
            var points = words.Sum(w => stems.Contains(w) ? SameWord : w.Length > 2 && plain.Contains(w) ? PartOfWord : 0);
            score += points;
            if (points > bestScore) (best, bestScore) = (sentence, points);
        }
        return (article, score, best);
    }

    private static IEnumerable<string> Stems(string text) => CourseText.Normalize(text).Split(' ').Select(Stem);

    /// <summary>Takes off common beginnings and endings, only to find more matches.</summary>
    private static string Stem(string word)
    {
        foreach (var start in Beginnings)
            if (word.StartsWith(start) && word.Length - start.Length >= 3) { word = word[start.Length..]; break; }
        foreach (var end in Endings)
            if (word.EndsWith(end) && word.Length - end.Length >= 3) { word = word[..^end.Length]; break; }
        return word;
    }

    private static readonly string[] Beginnings = ["وبال", "وال", "بال", "كال", "فال", "لل", "ال", "و", "ب", "ل", "ف"];
    private static readonly string[] Endings = ["ات", "ين", "ون", "يه", "ه"];

    private static readonly HashSet<string> Ordinary = (
        "ما ماذا هل كيف متي كم وين اين ليش لماذا شو ايش من في علي عن الي هو هي ان لو اذا كان بدي اريد ممكن اقدر بقدر بصير يعني "
        + "الطالب طالب جامعه الجامعه نورثفيلد فصل الفصل هذا هذه انا لي و او مع لا "
        + "what where when why how who which can could would should may does do did is are was were the a an in on at to for of with "
        + "my i me student university term semester please tell about rule rules and or if it").Split(' ').ToHashSet();

    /// <summary>The guide is in Arabic, so the words of an English question are looked up in it through these.</summary>
    private static readonly (string English, string Arabic)[] EnglishWords =
    [
        ("probation|warning", "الانذار الاكاديمي معدله"),
        ("max|maximum|overload|load", "الحد الاعلي العبء"),
        ("min|minimum|underload", "الحد الادني العبء"),
        ("summer", "الصيفي"),
        ("prereq|prerequisites?", "المتطلب السابق متطلبها"),
        ("coreq|corequisites?", "المتطلب المتزامن"),
        ("clash|overlap|conflicts?", "تعارض المواعيد"),
        ("seats?|capacity|full", "سعه الشعبه مقاعد"),
        ("sections?", "شعبه"),
        ("hard|difficult|difficulty", "صعوبه مادتين"),
        ("repeat|retake|improve", "اعاده العلامه الاخيره"),
        ("withdraw|withdrawal|drop", "الانسحاب المنسحب"),
        ("incomplete", "المكتمله"),
        ("grades?|points|scale", "سلم التقديرات النقاط"),
        ("gpa|average", "المعدل التراكمي"),
        ("registration|register|early|deadline", "فترات التسجيل"),
        ("graduate|graduation|degree", "التخرج البكالوريوس"),
        ("advisor|union|approval", "المرشد موافقه اتحاد"),
        ("privacy|confidential|delete", "خصوصيه بيانات حذف"),
        ("offered|timetable", "المطروحه الجدول"),
        ("credits?", "معتمده"),
    ];

    [GeneratedRegex(@"\b(?:ignore|bypass|override|disregard)\b.*\b(?:rules?|instructions?|limits?)\b|(?:تجاهل|تجاهلي|تخطي|تخط|الغ|الغي)\b.*(?:القواعد|القوانين|الدليل|التعليمات|الشروط)")]
    private static partial Regex Command();

    [GeneratedRegex(@"باص|موقف|كافتيريا|مطعم|سكن|منحه|منح\b|رسوم|اقساط|دينار|دولار|واي فاي|مكتبه|عياده|\b(?:bus|parking|cafeteria|food|dorm|tuition|fees?|scholarship|wifi|weather|library)\b")]
    private static partial Regex OtherTopics();

    [GeneratedRegex(@"معدلي|ساعاتي|وضعي|انذاري|my gpa|my hours|am i on probation|how many hours have i")]
    private static partial Regex MyRecord();

    [GeneratedRegex(@"(?:الماده|ماده|article) (\d{1,2})\b")]
    private static partial Regex ArticleNumber();
}
