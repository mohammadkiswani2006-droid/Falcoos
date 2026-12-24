using Microsoft.Data.Sqlite;
using Microsoft.Extensions.DependencyInjection;
using SmartAdvisor.Business;
using SmartAdvisor.Business.Services;

namespace SmartAdvisor.Tests;

public sealed class ReviewTests : IDisposable
{
    private readonly string file = Path.Combine(Path.GetTempPath(), $"{Guid.NewGuid():N}.db");

    private async Task<IReviewService> StartAsync()
    {
        var services = new ServiceCollection().AddBusiness($"Data Source={file};Pooling=False", ".", new(null, "")).BuildServiceProvider();
        await services.PrepareStorageAsync();
        return services.CreateScope().ServiceProvider.GetRequiredService<IReviewService>();
    }

    [Fact]
    public async Task Each_advisor_has_one_review_for_a_course()
    {
        var reviews = await StartAsync();
        Assert.True(await reviews.SaveAsync("advisor", " سامر ", "151002240", 3, "مادة عملية"));
        Assert.True(await reviews.SaveAsync("advisor", "سامر", "151002240", 5, "عدلت رأيي"));
        Assert.True(await reviews.SaveAsync("advisor-2", "رنا", "151002240", 2, "تحتاج وقتاً"));
        await reviews.DeleteAsync("advisor-2", "110101241"); // not reviewed: nothing happens

        var all = await (await StartAsync()).AllAsync();
        Assert.Equal(["رنا 2 تحتاج وقتاً", "سامر 5 عدلت رأيي"], all.Select(r => $"{r.AuthorName} {r.Stars} {r.Comment}").Order());

        await reviews.DeleteAsync("advisor", "151002240");
        Assert.Equal("advisor-2", Assert.Single(await reviews.AllAsync()).AuthorId);
    }

    [Theory]
    [InlineData("سامر", 0, "تعليق")]
    [InlineData("سامر", 6, "تعليق")]
    [InlineData("  ", 4, "تعليق")]
    [InlineData("سامر", 4, " ")]
    public async Task An_incomplete_review_is_not_saved(string name, int stars, string comment)
    {
        var reviews = await StartAsync();
        Assert.False(await reviews.SaveAsync("advisor", name, "151002240", stars, comment));
        Assert.Empty(await reviews.AllAsync());
    }

    [Fact]
    public async Task A_database_from_before_reviews_gets_the_table_and_keeps_its_data()
    {
        await StartAsync();
        using (var db = new SqliteConnection($"Data Source={file};Pooling=False"))
        {
            db.Open();
            var command = db.CreateCommand();
            command.CommandText = "DROP TABLE Reviews; INSERT INTO Plans VALUES ('student-a', 'x', '{}', '{}', 0)";
            command.ExecuteNonQuery();
        }
        var reviews = await StartAsync();
        Assert.True(await reviews.SaveAsync("advisor", "سامر", "151002240", 4, "تعليق"));
        using var check = new SqliteConnection($"Data Source={file};Pooling=False");
        check.Open();
        var count = check.CreateCommand();
        count.CommandText = "SELECT COUNT(*) FROM Plans";
        Assert.Equal(1L, count.ExecuteScalar());
    }

    public void Dispose() => File.Delete(file);
}
