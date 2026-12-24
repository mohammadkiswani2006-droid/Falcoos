using SmartAdvisor.Business.Models;
using SmartAdvisor.Data.Repositories;

namespace SmartAdvisor.Business.Services;

public interface ITermService
{
    Task<TermData> LoadAsync(CancellationToken ct = default);
}

/// <summary>Turns stored rows into the models that the rules work on.</summary>
internal class TermService(ITermRepository repository) : ITermService
{
    public async Task<TermData> LoadAsync(CancellationToken ct = default)
    {
        var courses = await repository.GetCoursesAsync(ct);
        var sections = await repository.GetSectionsAsync(ct);
        return new TermData(
            courses.Select(c => new Course(c.Code, c.Name, c.CreditHours, c.Difficulty, c.Prerequisites, c.Corequisites, c.RequiredHours)),
            sections.Select(s => new Section(
                s.CourseCode, s.SectionNumber,
                s.Meetings.Select(m => new Meeting(m.Day, m.Start, m.End)).ToList(),
                s.FreeSeats, s.Room, s.Name, s.CreditHours, s.Department)));
    }
}
