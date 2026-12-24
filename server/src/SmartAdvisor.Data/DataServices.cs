using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SmartAdvisor.Data.Repositories;

namespace SmartAdvisor.Data;

public static class DataServices
{
    public static IServiceCollection AddData(this IServiceCollection services, string connectionString) =>
        services
            .AddDbContext<AdvisorDbContext>(o => o.UseSqlite(connectionString))
            .AddScoped<IAdvisorRepository, AdvisorRepository>();

    public static async Task CreateDatabaseAsync(IServiceProvider services)
    {
        using var scope = services.CreateScope();
        var database = scope.ServiceProvider.GetRequiredService<AdvisorDbContext>().Database;
        if (await database.EnsureCreatedAsync()) return;
        // The file is from an earlier version: add the tables it does not have, and leave the others as they are.
        await database.ExecuteSqlRawAsync(database.GenerateCreateScript()
            .Replace("CREATE TABLE ", "CREATE TABLE IF NOT EXISTS ").Replace("CREATE INDEX ", "CREATE INDEX IF NOT EXISTS "));
    }
}
