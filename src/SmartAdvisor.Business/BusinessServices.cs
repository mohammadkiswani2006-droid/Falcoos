using Microsoft.Extensions.DependencyInjection;
using SmartAdvisor.Business.Rules;
using SmartAdvisor.Business.Scheduling;
using SmartAdvisor.Business.Services;
using SmartAdvisor.Data;

namespace SmartAdvisor.Business;

public static class BusinessServices
{
    /// <summary>Registers this tier and the data tier below it, so Api never touches Data.</summary>
    public static IServiceCollection AddBusiness(this IServiceCollection services, string connectionString) =>
        services
            .AddData(connectionString)
            .AddSingleton<RegistrationPolicy>()
            .AddSingleton<ScheduleValidator>()
            .AddSingleton<CourseAdvisor>()
            .AddSingleton<ScheduleBuilder>()
            .AddScoped<ITermService, TermService>();

    public static Task PrepareStorageAsync(this IServiceProvider services) => DataServices.CreateDatabaseAsync(services);
}
