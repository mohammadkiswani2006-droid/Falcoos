using SmartAdvisor.Business.Import;
using SmartAdvisor.Business.Matching;

namespace SmartAdvisor.Business.Guide;

/// <param name="Quote">Word for word from the guide in use, or null when it has no such sentence.</param>
public record Quotation(int Article, int Page, string Title, string? Quote);

public enum QuoteTopic
{
    R1, R2, R3, R4, R4OnProbation, R4Overload, R5, R6, R7, R7Improve, R8, R9, R9OnProbation,
    Probation, GradeScale, Advisor, AdvisorOptional, AdvisoryOnly, NoAnswer, Privacy,
}

/// <summary>
/// Finds the sentence that states a rule. The words here only point to a sentence: what is shown is always
/// copied from the guide the admin uploaded, never from this code.
/// </summary>
public static class GuideQuotes
{
    private static readonly Dictionary<QuoteTopic, (int Article, string Words)> Places = new()
    {
        [QuoteTopic.R1] = (6, "تقدير D أو أعلى"),
        [QuoteTopic.R2] = (7, "يجب تسجيل المتطلب المتزامن"),
        [QuoteTopic.R3] = (9, "ولو بدقيقة"),
        [QuoteTopic.R4] = (4, "الحد الأعلى للعبء الدراسي للطالب غير"),
        [QuoteTopic.R4OnProbation] = (5, "كحد أقصى"),
        [QuoteTopic.R4Overload] = (4, "بموافقة المرشد"),
        [QuoteTopic.R5] = (10, "اكتملت سعتها"),
        [QuoteTopic.R6] = (8, "غير مطروحة"),
        [QuoteTopic.R7] = (12, "نجح فيها بتقدير"),
        [QuoteTopic.R7Improve] = (12, "أقل من C"),
        [QuoteTopic.R8] = (10, "أكثر من شعبة"),
        [QuoteTopic.R9] = (11, "أكثر من مادتين"),
        [QuoteTopic.R9OnProbation] = (11, "تحت الإنذار"),
        [QuoteTopic.Probation] = (5, "يوضع الطالب"),
        [QuoteTopic.GradeScale] = (15, "وفق السلم"),
        [QuoteTopic.Advisor] = (18, "تلزم موافقة"),
        [QuoteTopic.AdvisorOptional] = (18, "اختيارية"),
        [QuoteTopic.AdvisoryOnly] = (19, "تسجيلاً نهائياً"),
        [QuoteTopic.NoAnswer] = (19, "إذا لم يجد"),
        [QuoteTopic.Privacy] = (20, "لا يحق لأي طالب"),
    };

    /// <summary>Null when the guide does not have the article at all.</summary>
    public static Quotation? Find(IReadOnlyDictionary<int, GuideArticle> guide, QuoteTopic topic)
    {
        var (number, words) = Places[topic];
        if (!guide.TryGetValue(number, out var article)) return null;
        var key = CourseText.Normalize(words);
        return new(number, article.Page, article.Title, article.Sentences.FirstOrDefault(s => CourseText.Normalize(s).Contains(key)));
    }

    /// <param name="rule">A rule code such as "R4".</param>
    public static Quotation? ForRule(IReadOnlyDictionary<int, GuideArticle> guide, string? rule, bool onProbation = false, bool overload = false) =>
        !Enum.TryParse<QuoteTopic>(rule, out var topic) ? null : Find(guide, topic switch
        {
            QuoteTopic.R4 when onProbation => QuoteTopic.R4OnProbation,
            QuoteTopic.R4 when overload => QuoteTopic.R4Overload,
            QuoteTopic.R9 when onProbation => QuoteTopic.R9OnProbation,
            _ => topic,
        });
}
