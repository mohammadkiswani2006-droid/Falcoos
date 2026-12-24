namespace SmartAdvisor.Business.Rules;

/// <summary>Every number the rules use, in one place, with its article in the registration guide.</summary>
public record RegistrationPolicy
{
    // Article 3
    public int MinHours { get; init; } = 12;

    // Article 4
    public int MaxHours { get; init; } = 18;
    public int MaxHoursWithApproval { get; init; } = 21;
    public decimal MinGpaForApproval { get; init; } = 3.0m;

    // Article 5
    public decimal ProbationBelowGpa { get; init; } = 2.0m;
    public int MaxHoursOnProbation { get; init; } = 12;

    // Article 11
    public int HardCourseDifficulty { get; init; } = 4;
    public int MaxHardCourses { get; init; } = 2;
    public int MaxHardCoursesOnProbation { get; init; } = 1;

    public bool IsOnProbation(decimal? gpa) => gpa < ProbationBelowGpa;
}
