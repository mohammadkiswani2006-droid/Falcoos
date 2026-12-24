using SmartAdvisor.Business.Models;
using SmartAdvisor.Business.Rules;
using SmartAdvisor.Business.Services;

namespace SmartAdvisor.Business.Scheduling;

public enum WishKind { NotBefore, NotAfter, NotAt, FreeDay, Include, Exclude, NoHardCourses }

/// <summary>One thing the student asked for. NotAt means the whole hour that starts at the time. Which value is used depends on the kind.</summary>
/// <param name="IsCondition">A condition is never broken. A preference may be, with the reason.</param>
public record Wish(WishKind Kind, bool IsCondition, TimeOnly? Time = null, DayOfWeek? Day = null, string? CourseCode = null);

/// <param name="Hours">The most credit hours the student wants; fewer are offered only when needed.</param>
public record ScheduleRequest(int? Hours, IReadOnlyList<Wish> Wishes);

public record ScheduledCourse(Course Course, Section Section, IReadOnlyList<CourseReason> Reasons);

/// <param name="Reason">Why a preference is not met, or null when it is.</param>
public record WishOutcome(string Text, bool IsCondition, bool IsMet, string? Reason);

/// <param name="Conditions">What the student must be told, such as a prerequisite in progress.</param>
public record ScheduleOption(
    int TotalHours, IReadOnlyList<ScheduledCourse> Courses, IReadOnlyList<WishOutcome> Wishes, IReadOnlyList<RuleFinding> Conditions);

/// <param name="Notes">Why the result differs from the request, or why there is none.</param>
public record ScheduleResult(IReadOnlyList<ScheduleOption> Options, IReadOnlyList<CourseReason> Notes);
