using Microsoft.EntityFrameworkCore;
using SmartAdvisor.Data.Entities;

namespace SmartAdvisor.Data.Repositories;

public interface ITermRepository
{
    Task<List<CourseEntity>> GetCoursesAsync(CancellationToken ct = default);
    Task<List<SectionEntity>> GetSectionsAsync(CancellationToken ct = default);
}

public class TermRepository(AdvisorDbContext db) : ITermRepository
{
    public Task<List<CourseEntity>> GetCoursesAsync(CancellationToken ct = default) =>
        db.Courses.AsNoTracking().OrderBy(c => c.Code).ToListAsync(ct);

    public Task<List<SectionEntity>> GetSectionsAsync(CancellationToken ct = default) =>
        db.Sections.AsNoTracking().Include(s => s.Meetings)
            .OrderBy(s => s.CourseCode).ThenBy(s => s.SectionNumber).ToListAsync(ct);
}
