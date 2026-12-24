using SmartAdvisor.Business.Models;
using SmartAdvisor.Business.Rules;
using SmartAdvisor.Data.Entities;
using SmartAdvisor.Data.Repositories;

namespace SmartAdvisor.Business.Services;

public record ScheduleRecord(
    string Id, string OwnerId, string OptionJson, string RequestText, int Hours, decimal? Gpa,
    bool IsSubmitted, bool IsConfirmed, string AdvisorStatus, string AdvisorNote, DateTime CreatedAt);

public enum Access { Allowed, Forbidden, NotFound }

/// <summary>Saved schedules. Every method checks on the server who is asking.</summary>
public interface IScheduleService
{
    Task<IReadOnlyList<ScheduleRecord>> OwnAsync(string ownerId);

    /// <summary>Article 18: the advisor sees only the schedules whose owners asked for a review.</summary>
    Task<IReadOnlyList<ScheduleRecord>> SubmittedAsync();
    Task<(Access Access, ScheduleRecord? Record)> OpenAsync(string id, string userId, bool isAdvisor);
    Task<ScheduleRecord> SaveAsync(string ownerId, string optionJson, string requestText, int hours, decimal? gpa, bool askAdvisor);
    Task<bool> ConfirmAsync(string id, string ownerId);
    Task<bool> DecideAsync(string id, bool approve, string note);
}

internal class ScheduleService(IAdvisorRepository repository, RegistrationPolicy policy) : IScheduleService
{
    private const int MaxText = 1000;

    public async Task<IReadOnlyList<ScheduleRecord>> OwnAsync(string ownerId) =>
        (await repository.GetOwnSchedulesAsync(ownerId)).Select(ToRecord).ToList();

    public async Task<IReadOnlyList<ScheduleRecord>> SubmittedAsync() =>
        (await repository.GetSubmittedSchedulesAsync()).Select(ToRecord).ToList();

    public async Task<(Access Access, ScheduleRecord? Record)> OpenAsync(string id, string userId, bool isAdvisor)
    {
        if (await repository.FindScheduleAsync(id) is not { } schedule) return (Access.NotFound, null);
        var allowed = isAdvisor ? schedule.IsSubmitted : schedule.OwnerId == userId;
        return allowed ? (Access.Allowed, ToRecord(schedule)) : (Access.Forbidden, null);
    }

    public async Task<ScheduleRecord> SaveAsync(
        string ownerId, string optionJson, string requestText, int hours, decimal? gpa, bool askAdvisor)
    {
        var submitted = askAdvisor || NeedsApproval(hours);
        var schedule = new SavedSchedule
        {
            Id = Guid.NewGuid().ToString("N"), OwnerId = ownerId, OptionJson = optionJson, RequestText = Short(requestText),
            Hours = hours, Gpa = gpa, IsSubmitted = submitted, IsConfirmed = !submitted,
            AdvisorStatus = submitted ? "pending" : "none", CreatedAt = DateTime.UtcNow,
        };
        await repository.SaveScheduleAsync(schedule);
        return ToRecord(schedule);
    }

    public async Task<bool> ConfirmAsync(string id, string ownerId)
    {
        if (await repository.FindScheduleAsync(id) is not { } schedule || schedule.OwnerId != ownerId) return false;
        if (NeedsApproval(schedule.Hours) && schedule.AdvisorStatus != "approved") return false;
        schedule.IsConfirmed = true;
        await repository.SaveScheduleAsync(schedule);
        return true;
    }

    public async Task<bool> DecideAsync(string id, bool approve, string note)
    {
        if (await repository.FindScheduleAsync(id) is not { IsSubmitted: true } schedule) return false;
        schedule.AdvisorStatus = approve ? "approved" : "rejected";
        schedule.AdvisorNote = Short(note);
        if (!approve && NeedsApproval(schedule.Hours)) schedule.IsConfirmed = false;
        await repository.SaveScheduleAsync(schedule);
        return true;
    }

    private bool NeedsApproval(int hours) => hours > policy.MaxHours;

    private static string Short(string? text) => (text ?? "") is var t && t.Length > MaxText ? t[..MaxText] : t;

    private static ScheduleRecord ToRecord(SavedSchedule s) => new(s.Id, s.OwnerId, s.OptionJson, s.RequestText, s.Hours,
        s.Gpa, s.IsSubmitted, s.IsConfirmed, s.AdvisorStatus, s.AdvisorNote, s.CreatedAt);
}
