using System.Text.Json.Serialization;
using SmartAdvisor.Api;
using SmartAdvisor.Business;

var builder = WebApplication.CreateBuilder(args);
var root = builder.Environment.ContentRootPath;
builder.Services.AddBusiness(
    builder.Configuration.GetConnectionString("Advisor") ?? $"Data Source={Path.Combine(root, "advisor.db")}",
    Path.GetFullPath(builder.Configuration["DataFolder"] ?? "../../../data", root));
builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.Converters.Add(new JsonStringEnumConverter()));
builder.Services.AddLogin(builder.Configuration);

var app = builder.Build();
await app.Services.PrepareStorageAsync();

app.UseAuthentication();
app.UseAuthorization();
app.MapGet("/api/health", () => new { status = "ok" });
app.MapLogin();
app.MapAdvisor();

app.Run();
