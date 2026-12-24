using System.Text.Json;
using SmartAdvisor.Business.Import;
using SmartAdvisor.Business.Matching;
using SmartAdvisor.Business.Models;

namespace SmartAdvisor.Tests;

public class PlanFileTests
{
    private static readonly Dictionary<string, string> NoAnswers = [];

    private static PlanDocument Plan(string file) => PlanFile.Read(RealFiles.Bytes(file)).Plan!;

    [Theory]
    [InlineData("s1001", "plans/s1001-plan.pdf", 2.87, 50, 0)]
    [InlineData("s1001", "plans/s1001-plan.png", 2.87, 50, 0)]
    [InlineData("s1003", "plans/s1003-plan.png", 1.45, 29, 0)]
    [InlineData("s1002", "plans/s1002-plan.pdf", 3.45, 79, 0)]
    [InlineData("report-sample", "report-sample/plan-report.pdf", 2.83, 110, 4)] // exams and remedial courses the catalog does not have
    public void Real_plan_gives_the_same_record_as_reading_it_by_eye(string id, string file, double gpa, int hours, int questions)
    {
        var (term, byEye) = DemoStudents.Get(id);
        var plan = Plan(file);
        var asked = PlanReview.Check(plan, term, NoAnswers).Questions;
        Assert.Equal(questions, asked.Count);
        var review = PlanReview.Check(plan, term, asked.ToDictionary(q => q.Id, q => q.Options[^1].Value));

        Assert.Empty(review.Questions);
        Assert.Equal((decimal)gpa, plan.PrintedGpa);
        Assert.Equal(hours, plan.PrintedHours);
        Assert.Equal((decimal)gpa, review.Gpa);
        Assert.Equal(hours, review.CompletedHours);
        Assert.Equal(132, review.Student!.PlanHours);
        Assert.Equal(Sorted(byEye.Attempts), Sorted(review.Student.Attempts));
        Assert.Equal(JsonSerializer.Serialize(byEye.Requirements ?? []), JsonSerializer.Serialize(review.Student.Requirements));

        static List<string> Sorted(IEnumerable<CourseAttempt> attempts) => attempts.Select(a => $"{a}").Order(StringComparer.Ordinal).ToList();
    }

    [Theory]
    [InlineData("plans/s1001-plan.pdf", "سارة", "0457")]
    [InlineData("plans/s1002-plan.pdf", "الطالب", "0311")]
    [InlineData("plans/s1003-plan.png", "جود", "0189")]
    [InlineData("report-sample/plan-report.pdf", "خالد", "8800215")]
    public void Name_and_university_number_are_never_read(string file, string name, string number)
    {
        var all = Plan(file).ToString() + string.Join('\n', Plan(file).Lines) + string.Join('\n', Plan(file).Requirements);
        Assert.DoesNotContain(name, all);
        Assert.DoesNotContain(number, all);
    }

    [Fact]
    public void Names_that_wrap_to_the_next_line_are_joined()
    {
        var names = Plan("report-sample/plan-report.pdf").Lines.Select(l => l.Name).ToList();
        Assert.Contains("مهارات الاتصال باللغة الإنجليزية", names);
        Assert.Contains("مدخل إلى ريادة الأعمال والابتكار في المجتمع المعاصر", names);
    }

    [Fact]
    public void Other_files_are_rejected_with_a_reason()
    {
        var result = PlanFile.Read(RealFiles.Bytes("catalog.csv"));
        Assert.Null(result.Plan);
        Assert.Contains("PDF", result.Error);
    }

    [Fact]
    public void Broken_pdf_is_rejected_not_crashed() =>
        Assert.NotNull(PlanFile.Read("%PDF-1.7 nothing here"u8.ToArray()).Error);

    [Fact]
    public void Broken_picture_is_rejected_not_crashed() =>
        Assert.NotNull(PlanFile.Read([0x89, 0x50, 0x4E, 0x47, 1, 2, 3]).Error);

    [Fact]
    public void Hours_that_do_not_fit_the_code_are_asked_about_when_there_is_no_name()
    {
        // 1910011111 is a lab of one hour: one misread digit away from the lecture 1910011110.
        PlanLine[] lines = [new("1910011111", "", 3, Grade.B, "2024-1")];
        var question = Assert.Single(PlanMatcher.Match(lines, RealFiles.MainTerm()).Questions);
        Assert.Contains("1910011111", question.Message);
    }

    [Fact]
    public void Unreadable_grade_becomes_a_question_and_nothing_is_used_until_it_is_answered()
    {
        var term = RealFiles.MainTerm();
        var plan = Plan("plans/s1001-plan.pdf");
        plan = plan with { Lines = plan.Lines.Select((l, i) => i == 0 ? l with { Grade = null } : l).ToList() };

        var question = Assert.Single(PlanReview.Check(plan, term, NoAnswers).Questions);
        Assert.Null(PlanReview.Check(plan, term, NoAnswers).Student);
        Assert.Equal(50, PlanReview.Check(plan, term, new Dictionary<string, string> { [question.Id] = "B" }).CompletedHours);
    }

    [Fact]
    public void Totals_that_differ_from_the_printed_ones_are_asked_about()
    {
        var term = RealFiles.MainTerm();
        var plan = Plan("plans/s1001-plan.pdf") with { PrintedGpa = 3.10m };
        var question = Assert.Single(PlanReview.Check(plan, term, NoAnswers).Questions);
        Assert.Contains("3.10", question.Message);
        Assert.NotNull(PlanReview.Check(plan, term, new Dictionary<string, string> { [question.Id] = "ok" }).Student);
    }
}
