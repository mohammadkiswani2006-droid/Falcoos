using Microsoft.EntityFrameworkCore;
using SmartAdvisor.Data.Entities;

namespace SmartAdvisor.Data;

public class AdvisorDbContext(DbContextOptions<AdvisorDbContext> options) : DbContext(options)
{
    public DbSet<StoredFile> Files => Set<StoredFile>();
    public DbSet<StoredPlan> Plans => Set<StoredPlan>();
    public DbSet<SavedSchedule> Schedules => Set<SavedSchedule>();
    public DbSet<CourseReview> Reviews => Set<CourseReview>();

    protected override void OnModelCreating(ModelBuilder model)
    {
        model.Entity<StoredFile>().HasKey(f => f.Kind);
        model.Entity<StoredPlan>().HasKey(p => p.OwnerId);
        model.Entity<SavedSchedule>().HasIndex(s => s.OwnerId);
    }
}
