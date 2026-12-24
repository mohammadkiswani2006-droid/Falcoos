namespace SmartAdvisor.Data.Entities;

/// <summary>The catalog, timetable or guide in use, exactly as the admin uploaded it.</summary>
public class StoredFile
{
    public required string Kind { get; set; }
    public required string Name { get; set; }
    public required byte[] Content { get; set; }
    public DateTime UploadedAt { get; set; }
}

/// <summary>One student's plan. It has no name or university number on purpose.</summary>
public class StoredPlan
{
    public required string OwnerId { get; set; }
    public required string FileName { get; set; }
    public required string PlanJson { get; set; }
    public required string AnswersJson { get; set; }
    public bool IsConfirmed { get; set; }
}

public class SavedSchedule
{
    public required string Id { get; set; }
    public required string OwnerId { get; set; }

    /// <summary>The schedule as the student saw it, so a new timetable does not change it silently.</summary>
    public required string OptionJson { get; set; }
    public required string RequestText { get; set; }
    public int Hours { get; set; }
    public decimal? Gpa { get; set; }
    public bool IsSubmitted { get; set; }
    public bool IsConfirmed { get; set; }
    public string AdvisorStatus { get; set; } = "none";
    public string AdvisorNote { get; set; } = "";
    public DateTime CreatedAt { get; set; }
}

/// <summary>What one union advisor wrote about one course. Every student sees it.</summary>
public class CourseReview
{
    public required string Id { get; set; }
    public required string AuthorId { get; set; }
    public required string AuthorName { get; set; }
    public required string CourseCode { get; set; }
    public int Stars { get; set; }
    public required string Comment { get; set; }
    public DateTime UpdatedAt { get; set; }
}
