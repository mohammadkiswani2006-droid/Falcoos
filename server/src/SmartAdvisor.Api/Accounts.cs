using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;

namespace SmartAdvisor.Api;

public static class Roles
{
    public const string Student = "student", Admin = "admin", Advisor = "advisor";
}

/// <summary>An invented account for the demo, from the "DemoAccounts" part of appsettings.json.</summary>
public record Account(string Id, string Role, string NameAr, string NameEn, string Password);

public record LoginRequest(string? Id, string? Password);

public static class Accounts
{
    public static string Id(this ClaimsPrincipal user) => user.FindFirstValue(ClaimTypes.NameIdentifier)!;

    public static void AddLogin(this IServiceCollection services, IConfiguration configuration)
    {
        services.AddSingleton<IReadOnlyList<Account>>(configuration.GetSection("DemoAccounts").Get<List<Account>>() ?? []);
        services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme).AddCookie(o =>
        {
            o.Cookie.Name = "falcoos";
            o.Cookie.HttpOnly = true;
            o.Cookie.SameSite = SameSiteMode.Strict;
            // An API answers with a status, not with a redirect to a login page.
            o.Events.OnRedirectToLogin = c => { c.Response.StatusCode = 401; return Task.CompletedTask; };
            o.Events.OnRedirectToAccessDenied = c => { c.Response.StatusCode = 403; return Task.CompletedTask; };
        });
        services.AddAuthorizationBuilder()
            .AddPolicy(Roles.Student, p => p.RequireRole(Roles.Student))
            .AddPolicy(Roles.Admin, p => p.RequireRole(Roles.Admin))
            .AddPolicy(Roles.Advisor, p => p.RequireRole(Roles.Advisor));
    }

    public static void MapLogin(this WebApplication app)
    {
        app.MapPost("/api/login", async (LoginRequest request, IReadOnlyList<Account> accounts, HttpContext http) =>
        {
            var account = accounts.FirstOrDefault(a => a.Id == request.Id);
            if (account is null || !Same(account.Password, request.Password ?? "")) return Results.Unauthorized();
            await http.SignInAsync(new ClaimsPrincipal(new ClaimsIdentity(
                [new(ClaimTypes.NameIdentifier, account.Id), new(ClaimTypes.Role, account.Role)],
                CookieAuthenticationDefaults.AuthenticationScheme)));
            return Results.NoContent();
        });
        app.MapPost("/api/logout", async (HttpContext http) => { await http.SignOutAsync(); return Results.NoContent(); });
    }

    private static bool Same(string a, string b) =>
        CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(a), Encoding.UTF8.GetBytes(b));
}
