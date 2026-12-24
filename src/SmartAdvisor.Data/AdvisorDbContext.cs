using Microsoft.EntityFrameworkCore;
using SmartAdvisor.Data.Entities;

namespace SmartAdvisor.Data;

public class AdvisorDbContext(DbContextOptions<AdvisorDbContext> options) : DbContext(options)
{
    public DbSet<CourseEntity> Courses => Set<CourseEntity>();
    public DbSet<SectionEntity> Sections => Set<SectionEntity>();

    protected override void OnModelCreating(ModelBuilder model)
    {
        model.Entity<CourseEntity>().HasKey(c => c.Code);
        model.Entity<SectionEntity>().HasIndex(s => new { s.CourseCode, s.SectionNumber }).IsUnique();
        model.Entity<SectionEntity>().HasMany(s => s.Meetings).WithOne().HasForeignKey(m => m.SectionId);
    }
}
