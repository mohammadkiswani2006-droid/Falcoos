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
        await scope.ServiceProvider.GetRequiredService<AdvisorDbContext>().Database.EnsureCreatedAsync();
    }
}
