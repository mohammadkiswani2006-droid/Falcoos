using Microsoft.EntityFrameworkCore;
using SmartAdvisor.Data.Entities;

namespace SmartAdvisor.Data.Repositories;

public interface IAdvisorRepository
{
    Task<List<StoredFile>> GetFilesAsync();
    Task SaveFilesAsync(params StoredFile[] files);

    Task<StoredPlan?> FindPlanAsync(string ownerId);
    Task SavePlanAsync(StoredPlan plan);

    Task<SavedSchedule?> FindScheduleAsync(string id);
    Task<List<SavedSchedule>> GetOwnSchedulesAsync(string ownerId);
    Task<List<SavedSchedule>> GetSubmittedSchedulesAsync();
    Task SaveScheduleAsync(SavedSchedule schedule);

    Task<List<CourseReview>> GetReviewsAsync();
    Task SaveReviewAsync(CourseReview review);
    Task DeleteReviewAsync(string id);

    /// <summary>Deletes the plan and the schedules made from it.</summary>
    Task DeleteStudentDataAsync(string ownerId);
}

public class AdvisorRepository(AdvisorDbContext db) : IAdvisorRepository
{
    public Task<List<StoredFile>> GetFilesAsync() => db.Files.AsNoTracking().ToListAsync();

    public async Task SaveFilesAsync(params StoredFile[] files)
    {
        foreach (var file in files) await PutAsync(file, file.Kind);
        await db.SaveChangesAsync();
    }

    public Task<StoredPlan?> FindPlanAsync(string ownerId) =>
        db.Plans.AsNoTracking().FirstOrDefaultAsync(p => p.OwnerId == ownerId);

    public async Task SavePlanAsync(StoredPlan plan)
    {
        await PutAsync(plan, plan.OwnerId);
        await db.SaveChangesAsync();
    }

    public Task<SavedSchedule?> FindScheduleAsync(string id) =>
        db.Schedules.AsNoTracking().FirstOrDefaultAsync(s => s.Id == id);

    public Task<List<SavedSchedule>> GetOwnSchedulesAsync(string ownerId) =>
        db.Schedules.AsNoTracking().Where(s => s.OwnerId == ownerId).OrderBy(s => s.CreatedAt).ToListAsync();

    public Task<List<SavedSchedule>> GetSubmittedSchedulesAsync() =>
        db.Schedules.AsNoTracking().Where(s => s.IsSubmitted).OrderBy(s => s.CreatedAt).ToListAsync();

    public async Task SaveScheduleAsync(SavedSchedule schedule)
    {
        await PutAsync(schedule, schedule.Id);
        await db.SaveChangesAsync();
    }

    public Task<List<CourseReview>> GetReviewsAsync() => db.Reviews.AsNoTracking().OrderBy(r => r.UpdatedAt).ToListAsync();

    public async Task SaveReviewAsync(CourseReview review)
    {
        await PutAsync(review, review.Id);
        await db.SaveChangesAsync();
    }

    public Task DeleteReviewAsync(string id) => db.Reviews.Where(r => r.Id == id).ExecuteDeleteAsync();

    public async Task DeleteStudentDataAsync(string ownerId)
    {
        await db.Schedules.Where(s => s.OwnerId == ownerId).ExecuteDeleteAsync();
        await db.Plans.Where(p => p.OwnerId == ownerId).ExecuteDeleteAsync();
    }

    private async Task PutAsync<T>(T row, string key) where T : class
    {
        if (await db.Set<T>().FindAsync(key) is { } known) db.Entry(known).CurrentValues.SetValues(row);
        else db.Add(row);
    }
}
