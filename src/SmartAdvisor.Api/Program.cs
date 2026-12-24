using System.Text.Json.Serialization;
using SmartAdvisor.Api;
using SmartAdvisor.Business;
using SmartAdvisor.Business.Rules;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddBusiness(builder.Configuration.GetConnectionString("Advisor") ?? "Data Source=advisor.db");
builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.Converters.Add(new JsonStringEnumConverter()));

var app = builder.Build();
await app.Services.PrepareStorageAsync();

app.MapGet("/api/health", () => new { status = "ok" });
app.MapGet("/api/rules", () => RuleBook.All);

if (app.Environment.IsDevelopment())
{
    app.UseDefaultFiles();
    app.UseStaticFiles();
    app.MapPlayground();
}

app.Run();
