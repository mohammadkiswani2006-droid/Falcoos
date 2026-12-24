using System.Text.Json;
using SmartAdvisor.Business.Import;
using SmartAdvisor.Business.Matching;
using SmartAdvisor.Business.Models;
using SmartAdvisor.Data.Entities;
using SmartAdvisor.Data.Repositories;

namespace SmartAdvisor.Business.Services;

/// <param name="Confirmed">The record to use, or null until the student has confirmed the plan.</param>
public record StudentPlan(
    string FileName, PlanDocument Document, IReadOnlyDictionary<string, string> Answers, ReviewedPlan Review, StudentRecord? Confirmed);

/// <summary>
/// The plan of one student. The owner always comes from the signed-in session, so no method here can reach
/// another student's plan. Any change to a plan takes its confirmation away.
/// </summary>
public interface IPlanService
{
    Task<StudentPlan?> FindAsync(string ownerId, TermData term);

    /// <returns>Why the file was rejected, or null.</returns>
    Task<string?> UploadAsync(string ownerId, string fileName, byte[] content);
    Task AnswerAsync(string ownerId, string questionId, string answer);
    Task ChangeGradeAsync(string ownerId, int line, Grade? grade);
    Task RemoveLineAsync(string ownerId, int line);
    Task AddLineAsync(string ownerId, Course course, Grade grade, string term);
    Task<bool> ConfirmAsync(string ownerId, TermData term);
    Task DeleteAsync(string ownerId);
}

internal class PlanService(IAdvisorRepository repository) : IPlanService
{
    public async Task<StudentPlan?> FindAsync(string ownerId, TermData term)
    {
        if (await repository.FindPlanAsync(ownerId) is not { } stored) return null;
        var (document, answers) = Open(stored);
        var review = PlanReview.Check(document, term, answers);
        // A new catalog can bring new questions, and then the old confirmation is not enough.
        return new(stored.FileName, document, answers, review, stored.IsConfirmed ? review.Student : null);
    }

    public async Task<string?> UploadAsync(string ownerId, string fileName, byte[] content)
    {
        var (plan, error) = PlanFile.Read(content);
        if (plan is not null) await SaveAsync(ownerId, fileName, plan, []);
        return error;
    }

    public Task AnswerAsync(string ownerId, string questionId, string answer) => ChangeAsync(ownerId, (plan, answers) =>
    {
        if (questionId != PlanReview.TotalsQuestion) answers.Remove(PlanReview.TotalsQuestion);
        answers[questionId] = answer;
        return plan;
    });

    public Task ChangeGradeAsync(string ownerId, int line, Grade? grade) => ChangeAsync(ownerId, (plan, answers) =>
    {
        if (line < 0 || line >= plan.Lines.Count) return plan;
        answers.Remove($"grade-{line}");
        answers.Remove(PlanReview.TotalsQuestion);
        return plan with { Lines = plan.Lines.Select((l, i) => i == line ? l with { Grade = grade } : l).ToList() };
    });

    public Task RemoveLineAsync(string ownerId, int line) => ChangeAsync(ownerId, (plan, answers) =>
        Reorder(plan, answers, plan.Lines.Where((_, i) => i != line).ToList()));

    public Task AddLineAsync(string ownerId, Course course, Grade grade, string term) => ChangeAsync(ownerId, (plan, answers) =>
        Reorder(plan, answers, PlanFile.OldestFirst(plan.Lines.Append(new PlanLine(course.Code, course.Name, course.CreditHours, grade, term)))));

    public async Task<bool> ConfirmAsync(string ownerId, TermData term)
    {
        if (await FindAsync(ownerId, term) is not { Review.Student: not null }) return false;
        var stored = (await repository.FindPlanAsync(ownerId))!;
        stored.IsConfirmed = true;
        await repository.SavePlanAsync(stored);
        return true;
    }

    public Task DeleteAsync(string ownerId) => repository.DeleteStudentDataAsync(ownerId);

    /// <summary>Question ids carry line numbers, so the answers move with their lines.</summary>
    private static PlanDocument Reorder(PlanDocument plan, Dictionary<string, string> answers, List<PlanLine> lines)
    {
        var old = answers.ToList();
        answers.Clear();
        foreach (var (id, answer) in old)
        {
            var parts = id.Split('-');
            if (parts.Length != 2 || !int.TryParse(parts[1], out var from) || from >= plan.Lines.Count) continue;
            var to = lines.FindIndex(l => ReferenceEquals(l, plan.Lines[from]));
            if (to >= 0) answers[$"{parts[0]}-{to}"] = answer;
        }
        return plan with { Lines = lines };
    }

    private async Task ChangeAsync(string ownerId, Func<PlanDocument, Dictionary<string, string>, PlanDocument> change)
    {
        if (await repository.FindPlanAsync(ownerId) is not { } stored) return;
        var (plan, answers) = Open(stored);
        await SaveAsync(ownerId, stored.FileName, change(plan, answers), answers);
    }

    private Task SaveAsync(string ownerId, string fileName, PlanDocument plan, Dictionary<string, string> answers) =>
        repository.SavePlanAsync(new StoredPlan
        {
            OwnerId = ownerId, FileName = fileName,
            PlanJson = JsonSerializer.Serialize(plan), AnswersJson = JsonSerializer.Serialize(answers),
        });

    private static (PlanDocument Plan, Dictionary<string, string> Answers) Open(StoredPlan stored) =>
        (JsonSerializer.Deserialize<PlanDocument>(stored.PlanJson)!, JsonSerializer.Deserialize<Dictionary<string, string>>(stored.AnswersJson)!);
}
