using SmartAdvisor.Business.Import;
using SmartAdvisor.Business.Models;
using SmartAdvisor.Data.Entities;
using SmartAdvisor.Data.Repositories;

namespace SmartAdvisor.Business.Services;

public enum SourceFile { Catalog, Timetable, Guide }

public record SourceInfo(string Name, DateTime UploadedAt, IReadOnlyList<RowIssue> Issues);

/// <summary>Everything the admin uploaded, read and ready for the rules.</summary>
public record ActiveTerm(
    TermData Data, IReadOnlyDictionary<int, GuideArticle> Guide, IReadOnlyDictionary<SourceFile, SourceInfo> Sources);

/// <param name="Error">Set when the file is rejected. Then the file in use before it stays in use.</param>
/// <param name="SavedAs">What the file really is, which can differ from the place it was uploaded to.</param>
public record UploadResult(string? Error, IReadOnlyList<RowIssue> Issues, SourceFile? SavedAs = null);

/// <param name="DataFolder">The files received with the project, used until the admin uploads others.</param>
public record ReceivedData(string DataFolder)
{
    public const string Main = "main", Report = "report-sample";

    public string PathOf(string set, SourceFile file) => Path.Combine(DataFolder, (set, file) switch
    {
        (_, SourceFile.Guide) => "guide/registration-guide.md",
        (Report, SourceFile.Catalog) => "report-sample/catalog.csv",
        (Report, _) => "report-sample/timetable.csv",
        (_, SourceFile.Catalog) => "catalog.csv",
        _ => "timetable_2026-2.csv",
    });
}

public interface ITermService
{
    Task<ActiveTerm> LoadAsync();
    Task<UploadResult> UploadAsync(SourceFile kind, string name, byte[] content);
    Task UseReceivedAsync(string set);
}

internal class TermService(IAdvisorRepository repository, ReceivedData received) : ITermService
{
    public async Task<ActiveTerm> LoadAsync()
    {
        var files = await repository.GetFilesAsync();
        if (files.Count == 0)
        {
            await UseReceivedAsync(ReceivedData.Main);
            files = await repository.GetFilesAsync();
        }

        StoredFile File(SourceFile kind) => files.Single(f => f.Kind == $"{kind}");
        SourceInfo Info(SourceFile kind, IReadOnlyList<RowIssue> issues) => new(File(kind).Name, File(kind).UploadedAt, issues);

        var catalog = CatalogFile.Read(File(SourceFile.Catalog).Content);
        var timetable = TimetableFile.Read(File(SourceFile.Timetable).Content);
        return new(new TermData(catalog.Items, timetable.Items), GuideFile.Read(File(SourceFile.Guide).Content),
            new Dictionary<SourceFile, SourceInfo>
            {
                [SourceFile.Catalog] = Info(SourceFile.Catalog, catalog.Issues),
                [SourceFile.Timetable] = Info(SourceFile.Timetable, timetable.Issues),
                [SourceFile.Guide] = Info(SourceFile.Guide, []),
            });
    }

    public async Task<UploadResult> UploadAsync(SourceFile kind, string name, byte[] content)
    {
        var result = Check(kind, content);
        if (result.Error is not null)
        {
            // A good file in the wrong place goes to its own place, but only when it can be nothing else.
            var fits = Enum.GetValues<SourceFile>().Where(k => k != kind && Check(k, content).Error is null).ToList();
            if (fits.Count != 1) return result;
            kind = fits[0];
            result = Check(kind, content);
        }
        await LoadAsync(); // the other two files must exist before one of them is replaced
        await repository.SaveFilesAsync(Stored(kind, name, content));
        return result with { SavedAs = kind };
    }

    public Task UseReceivedAsync(string set) => repository.SaveFilesAsync(Enum.GetValues<SourceFile>()
        .Select(kind => (Kind: kind, Path: received.PathOf(set, kind)))
        .Select(f => Stored(f.Kind, Path.GetRelativePath(received.DataFolder, f.Path).Replace('\\', '/'), File.ReadAllBytes(f.Path)))
        .ToArray());

    private static UploadResult Check(SourceFile kind, byte[] content)
    {
        switch (kind)
        {
            case SourceFile.Catalog:
                var catalog = CatalogFile.Read(content);
                return new(catalog.Error ?? (catalog.Items.Count == 0 ? "لا يوجد في الملف أي مادة صحيحة." : null), catalog.Issues);
            case SourceFile.Timetable:
                var timetable = TimetableFile.Read(content);
                return new(timetable.Error ?? (timetable.Items.Count == 0 ? "لا يوجد في الملف أي شعبة صحيحة." : null), timetable.Issues);
            default:
                return new(GuideFile.Read(content).Count == 0 ? "لم نجد في الملف أي مادة مكتوبة بصيغة \"### المادة 1: العنوان\"." : null, []);
        }
    }

    private static StoredFile Stored(SourceFile kind, string name, byte[] content) =>
        new() { Kind = $"{kind}", Name = name, Content = content, UploadedAt = DateTime.UtcNow };
}
