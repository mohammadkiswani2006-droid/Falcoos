using System.Runtime.CompilerServices;
using SmartAdvisor.Business.Import;
using SmartAdvisor.Business.Models;

namespace SmartAdvisor.Tests;

internal static class RealFiles
{
    public static byte[] Bytes(string path, [CallerFilePath] string here = "") =>
        File.ReadAllBytes(Path.Combine(Path.GetDirectoryName(here)!, "../../../data", path));

    public static TermData MainTerm() => Load("catalog.csv", "timetable_2026-2.csv");

    public static TermData Report() => Load("report-sample/catalog.csv", "report-sample/timetable.csv");

    private static TermData Load(string catalog, string timetable) =>
        new(CatalogFile.Read(Bytes(catalog)).Items, TimetableFile.Read(Bytes(timetable)).Items);
}
