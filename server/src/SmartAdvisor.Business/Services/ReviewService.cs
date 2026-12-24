using SmartAdvisor.Data.Entities;
using SmartAdvisor.Data.Repositories;

namespace SmartAdvisor.Business.Services;

public record ReviewRecord(string AuthorId, string AuthorName, string CourseCode, int Stars, string Comment, DateTime UpdatedAt);

/// <summary>
/// Opinions of the union advisors about courses. They are only shown: the rules, the official difficulty and the
/// suggested schedules never use them.
/// </summary>
public interface IReviewService
{
    Task<IReadOnlyList<ReviewRecord>> AllAsync();

    /// <summary>Each advisor has one review for a course, so saving again changes it. False when something is missing.</summary>
    Task<bool> SaveAsync(string authorId, string? authorName, string courseCode, int stars, string? comment);
    Task DeleteAsync(string authorId, string courseCode);
}

internal class ReviewService(IAdvisorRepository repository) : IReviewService
{
    private const int MaxName = 60, MaxComment = 500;

    public async Task<IReadOnlyList<ReviewRecord>> AllAsync() => (await repository.GetReviewsAsync())
        .Select(r => new ReviewRecord(r.AuthorId, r.AuthorName, r.CourseCode, r.Stars, r.Comment, r.UpdatedAt)).ToList();

    public async Task<bool> SaveAsync(string authorId, string? authorName, string courseCode, int stars, string? comment)
    {
        var (name, text) = (authorName?.Trim() ?? "", comment?.Trim() ?? "");
        if (stars is < 1 or > 5 || name.Length is 0 or > MaxName || text.Length is 0 or > MaxComment) return false;
        await repository.SaveReviewAsync(new()
        {
            Id = Key(authorId, courseCode), AuthorId = authorId, AuthorName = name, CourseCode = courseCode,
            Stars = stars, Comment = text, UpdatedAt = DateTime.UtcNow,
        });
        return true;
    }

    public Task DeleteAsync(string authorId, string courseCode) => repository.DeleteReviewAsync(Key(authorId, courseCode));

    private static string Key(string authorId, string courseCode) => $"{authorId}|{courseCode}";
}
