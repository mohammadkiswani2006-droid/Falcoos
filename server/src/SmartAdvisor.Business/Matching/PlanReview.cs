using SmartAdvisor.Business.Import;
using SmartAdvisor.Business.Models;
using SmartAdvisor.Business.Services;

namespace SmartAdvisor.Business.Matching;

/// <param name="Student">Null until every question is answered.</param>
public record ReviewedPlan(
    IReadOnlyList<PlanQuestion> Questions, IReadOnlyList<string> Notes, decimal? Gpa, int? CompletedHours, StudentRecord? Student);

/// <summary>Turns a plan that was read into a student record, asking about everything doubtful first.</summary>
public static class PlanReview
{
    internal const string TotalsQuestion = "totals";

    public static ReviewedPlan Check(PlanDocument plan, TermData term, IReadOnlyDictionary<string, string> answers)
    {
        var match = PlanMatcher.Match(plan.Lines, term, answers);
        if (!match.IsReady) return new(match.Questions, match.Notes, null, null, null);

        var record = new AcademicRecord(match.Attempts);
        if ((plan.PrintedGpa is null || plan.PrintedHours is null) && !answers.ContainsKey(TotalsQuestion))
            return new([new(TotalsQuestion,
                $"لم نقدر أن نقرأ المعدل أو الساعات المطبوعة. المحسوب من العلامات: معدل {record.Gpa} و{record.CompletedHours} ساعة. هل يطابق خطتك؟",
                [new("ok", "نعم، يطابق")])], match.Notes, record.Gpa, record.CompletedHours, null);

        var differs = plan.PrintedGpa is { } gpa && gpa != record.Gpa || plan.PrintedHours is { } hours && hours != record.CompletedHours;
        if (differs && !answers.ContainsKey(TotalsQuestion))
            return new([new(TotalsQuestion,
                $"المطبوع في خطتك: معدل {plan.PrintedGpa} و{plan.PrintedHours} ساعة. والمحسوب من العلامات: معدل {record.Gpa} و{record.CompletedHours} ساعة. راجع العلامات، هل هي صحيحة؟",
                [new("ok", "نعم، العلامات صحيحة")])], match.Notes, record.Gpa, record.CompletedHours, null);

        return new([], match.Notes, record.Gpa, record.CompletedHours,
            new StudentRecord(match.Attempts, PlanHours: plan.PlanHours, Requirements: plan.Requirements));
    }
}
