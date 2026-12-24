namespace SmartAdvisor.Business.Models;

/// <summary>
/// Ordered from lowest to highest, so passing grades can be compared. The scale is article 15.
/// </summary>
public enum Grade
{
    InProgress,
    Withdrawn,
    Incomplete,
    F,
    D,
    DPlus,
    CMinus,
    C,
    CPlus,
    BMinus,
    B,
    BPlus,
    AMinus,
    A,

    /// <summary>P or an exemption: the hours are completed, but it is not in the GPA.</summary>
    Passed,
}

/// <summary>One line of a study plan, after the student has confirmed it.</summary>
public record CourseAttempt(string CourseCode, int CreditHours, Grade Grade);

/// <summary>
/// What the rules need to know about a student. It has no name or university number on purpose.
/// </summary>
/// <param name="Attempts">Oldest first: the order decides which attempt is the latest.</param>
/// <param name="Requirements">The parts of the plan, when the plan lists them.</param>
/// <param name="PlanHours">Hours needed to graduate, or null when the plan does not state them.</param>
public record StudentRecord(
    IReadOnlyList<CourseAttempt> Attempts,
    bool AdvisorApproved = false,
    int? PlanHours = null,
    IReadOnlyList<PlanRequirement>? Requirements = null);

/// <summary>A part of the plan with its own hours, such as "university electives, 9 hours".</summary>
public record PlanRequirement(string Name, int RequiredHours, IReadOnlyList<string> CourseCodes);
