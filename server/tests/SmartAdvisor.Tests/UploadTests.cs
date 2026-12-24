using System.Runtime.CompilerServices;
using System.Text;
using Microsoft.Extensions.DependencyInjection;
using SmartAdvisor.Business;
using SmartAdvisor.Business.Services;

namespace SmartAdvisor.Tests;

public sealed class UploadTests : IDisposable
{
    private static readonly string Data = DataFolder();
    private readonly string file = Path.Combine(Path.GetTempPath(), $"{Guid.NewGuid():N}.db");

    private static string DataFolder([CallerFilePath] string here = "") =>
        Path.GetFullPath(Path.Combine(Path.GetDirectoryName(here)!, "../../../data"));

    private async Task<ITermService> StartAsync()
    {
        var services = new ServiceCollection().AddBusiness($"Data Source={file};Pooling=False", Data, new(null, "")).BuildServiceProvider();
        await services.PrepareStorageAsync();
        return services.CreateScope().ServiceProvider.GetRequiredService<ITermService>();
    }

    public static TheoryData<string, SourceFile, SourceFile> EveryFileInEveryPlace()
    {
        var all = new TheoryData<string, SourceFile, SourceFile>();
        foreach (var (path, kind) in new[]
        {
            ("report-sample/catalog.csv", SourceFile.Catalog), ("report-sample/timetable.csv", SourceFile.Timetable),
            ("catalog.csv", SourceFile.Catalog), ("timetable_2026-2.csv", SourceFile.Timetable),
            ("guide/registration-guide.md", SourceFile.Guide),
        })
            foreach (var place in Enum.GetValues<SourceFile>()) all.Add(path, kind, place);
        return all;
    }

    [Theory]
    [MemberData(nameof(EveryFileInEveryPlace))]
    public async Task A_file_goes_to_its_own_place_wherever_it_was_uploaded(string path, SourceFile kind, SourceFile place)
    {
        var terms = await StartAsync();
        var before = await terms.LoadAsync();
        var result = await terms.UploadAsync(place, "new-file", File.ReadAllBytes(Path.Combine(Data, path)));

        Assert.Equal((null, kind), (result.Error, result.SavedAs));
        var after = await terms.LoadAsync();
        foreach (var source in Enum.GetValues<SourceFile>())
            Assert.Equal(source == kind ? "new-file" : before.Sources[source].Name, after.Sources[source].Name);
    }

    [Theory]
    [InlineData("name,phone\nsamer,0790000000")]
    [InlineData("just some text")]
    [InlineData("\u0089PNG")]
    public async Task A_file_that_is_none_of_the_three_is_refused_everywhere(string content)
    {
        var terms = await StartAsync();
        var before = await terms.LoadAsync();
        foreach (var place in Enum.GetValues<SourceFile>())
        {
            var result = await terms.UploadAsync(place, "wrong", Encoding.UTF8.GetBytes(content));
            Assert.NotNull(result.Error);
            Assert.Null(result.SavedAs);
        }
        Assert.Equal(before.Sources.Values.Select(s => s.Name), (await terms.LoadAsync()).Sources.Values.Select(s => s.Name));
    }

    public void Dispose() => File.Delete(file);
}
