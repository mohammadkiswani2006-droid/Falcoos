using System.Runtime.CompilerServices;
using System.Text.Json;
using System.Text.Json.Serialization;
using SmartAdvisor.Business.Models;

namespace SmartAdvisor.Tests;

/// <summary>The four received plans, copied by hand until the plan reader is ready.</summary>
internal static class DemoStudents
{
    private record DemoStudent(string Id, string Dataset, StudentRecord Student);

    public static (TermData Term, StudentRecord Student) Get(string id)
    {
        var options = new JsonSerializerOptions(JsonSerializerDefaults.Web) { Converters = { new JsonStringEnumConverter() } };
        var demo = JsonSerializer.Deserialize<List<DemoStudent>>(File.ReadAllText(DemoFile()), options)!.Single(d => d.Id == id);
        return (demo.Dataset == "report" ? RealFiles.Report() : RealFiles.MainTerm(), demo.Student);
    }

    private static string DemoFile([CallerFilePath] string here = "") =>
        Path.Combine(Path.GetDirectoryName(here)!, "../../src/SmartAdvisor.Api/wwwroot/demo-students.json");
}
