namespace SmartAdvisor.Data.Entities;

public class CourseEntity
{
    public required string Code { get; set; }
    public required string Name { get; set; }
    public int CreditHours { get; set; }
    public int Difficulty { get; set; }
    public List<string> Prerequisites { get; set; } = [];
    public List<string> Corequisites { get; set; } = [];
    public int? RequiredHours { get; set; }
}

public class SectionEntity
{
    public int Id { get; set; }
    public required string CourseCode { get; set; }
    public required string SectionNumber { get; set; }
    public string? Name { get; set; }
    public int? CreditHours { get; set; }
    public string? Department { get; set; }
    public string? Room { get; set; }

    /// <summary>Null means the timetable does not list seats; zero means full.</summary>
    public int? FreeSeats { get; set; }

    /// <summary>Empty for training or project sections that have no fixed time.</summary>
    public List<MeetingEntity> Meetings { get; set; } = [];
}

public class MeetingEntity
{
    public int Id { get; set; }
    public int SectionId { get; set; }
    public DayOfWeek Day { get; set; }
    public TimeOnly Start { get; set; }
    public TimeOnly End { get; set; }
}
