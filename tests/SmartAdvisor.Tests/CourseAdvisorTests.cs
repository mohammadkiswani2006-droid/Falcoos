using System.Runtime.CompilerServices;
using System.Text.Json;
using System.Text.Json.Serialization;
using SmartAdvisor.Business.Import;
using SmartAdvisor.Business.Models;
using SmartAdvisor.Business.Rules;
using SmartAdvisor.Business.Services;

namespace SmartAdvisor.Tests;

public class CourseAdvisorTests
{
    private record DemoStudent(string Id, string Dataset, StudentRecord Student);

    private static readonly CourseAdvisor Advisor = new(new ScheduleValidator(new RegistrationPolicy()));

    private static (TermData Term, StudentRecord Student) Demo(string id)
    {
        var options = new JsonSerializerOptions(JsonSerializerDefaults.Web) { Converters = { new JsonStringEnumConverter() } };
        var demo = JsonSerializer.Deserialize<List<DemoStudent>>(File.ReadAllText(DemoFile()), options)!.Single(d => d.Id == id);
        return (demo.Dataset == "report" ? RealFiles.Report() : RealFiles.MainTerm(), demo.Student);
    }

    private static string DemoFile([CallerFilePath] string here = "") =>
        Path.Combine(Path.GetDirectoryName(here)!, "../../src/SmartAdvisor.Api/wwwroot/demo-students.json");

    private static Dictionary<string, CourseAdvice> Advise(string id)
    {
        var (term, student) = Demo(id);
        return Advisor.Advise(term, student).ToDictionary(a => a.Course.Code);
    }

    [Theory]
    [InlineData("s1001", 2.87, 50)]
    [InlineData("s1002", 3.45, 79)]
    [InlineData("s1003", 1.45, 29)]
    [InlineData("report-sample", 2.83, 110)]
    public void Demo_students_match_their_plans(string id, double gpa, int hours)
    {
        var record = new AcademicRecord(Demo(id).Student.Attempts);
        Assert.Equal(((decimal)gpa, hours), (record.Gpa!.Value, record.CompletedHours));
    }

    [Theory]
    [InlineData("s1001")]
    [InlineData("s1002")]
    [InlineData("s1003")]
    [InlineData("report-sample")]
    public void Every_catalog_course_has_a_reason_a_source_and_real_articles(string id)
    {
        var guide = GuideFile.Read(RealFiles.Bytes("guide/registration-guide.md"));
        var advice = Advise(id);
        Assert.Equal(Demo(id).Term.Courses.Count(), advice.Count);
        Assert.All(advice.Values, a =>
        {
            Assert.NotEmpty(a.Reasons);
            Assert.All(a.Reasons, r =>
            {
                Assert.NotEmpty(r.Message);
                Assert.NotEmpty(r.Source);
                Assert.All(r.GuideArticles, n => Assert.NotEmpty(guide[n].Sentences));
            });
        });
    }

    [Fact]
    public void Sara_can_take_exactly_these()
    {
        var allowed = Advise("s1001").Values.Where(a => a.Status == CourseStatus.Allowed).Select(a => a.Course.Code);
        Assert.Equal([
            "110101241",                 // linear algebra
            "151002240", "151002241",    // databases and its lab
            "1701081136",                // physics, withdrawn before
            "1910011212", "1910011213",  // OOP 2 and its lab
            "1910011214", "1910011215",  // visual programming and its lab
        ], allowed.Order(StringComparer.Ordinal));
    }

    [Fact]
    public void Corequisites_are_named_unless_already_passed()
    {
        Assert.Equal(["151002241"], Advise("s1001")["151002240"].TakeWith);

        var (term, student) = Demo("s1001");
        var labPassed = student with { Attempts = [.. student.Attempts, new("151002241", 1, Grade.B)] };
        Assert.Empty(Advisor.Advise(term, labPassed).Single(a => a.Course.Code == "151002240").TakeWith);
    }

    [Fact]
    public void Course_is_blocked_when_its_corequisite_cannot_be_taken()
    {
        Course Make(string code, string[] pre, string[] co) => new(code, code, 3, 1, pre, co);
        Section Open(string code) => new(code, "1", []);
        var term = new TermData([Make("LAB", [], ["THEORY"]), Make("THEORY", ["MISSING"], [])], [Open("LAB"), Open("THEORY")]);

        var lab = Advisor.Advise(term, new StudentRecord([])).Single(a => a.Course.Code == "LAB");
        Assert.Equal(CourseStatus.NotAllowed, lab.Status);
        Assert.Equal([7], lab.Reasons.Single().GuideArticles);
    }

    [Theory]
    [InlineData("7704041123", CourseStatus.Allowed)]
    [InlineData("7705051205", CourseStatus.Allowed)]     // elective: 9 of 12 hours covered, seats unknown
    [InlineData("7705051206", CourseStatus.NotAllowed)]  // full
    [InlineData("7702021205", CourseStatus.NotNeeded)]   // university electives are complete
    [InlineData("7702021209", CourseStatus.NotNeeded)]
    [InlineData("7704041117", CourseStatus.NotAllowed)]  // studying it now
    [InlineData("7704041121", CourseStatus.NotAllowed)]  // offered under another code, not confirmed yet
    public void Report_sample(string code, CourseStatus status) => Assert.Equal(status, Advise("report-sample")[code].Status);

    [Fact]
    public void Project_is_conditional_once_its_other_code_is_confirmed()
    {
        var (term, student) = Demo("report-sample");
        var project = Advisor.Advise(term.WithConfirmedOffering("7704041121", "7708880499"), student)
            .Single(a => a.Course.Code == "7704041121");
        Assert.Equal(CourseStatus.Conditional, project.Status);
        Assert.Contains("7704041119", project.Reasons[0].Message);
    }

    [Fact]
    public void Low_grade_can_be_repeated_and_the_reason_says_so()
    {
        var advice = Advise("s1003");
        Assert.Equal(CourseStatus.Allowed, advice["1910011110"].Status); // D
        Assert.Contains("إعادتها", advice["1910011110"].Reasons[0].Message);
        Assert.Equal(CourseStatus.NotAllowed, advice["1910011100"].Status); // C
    }

    [Fact]
    public void Guide_is_read_word_for_word_with_its_pages()
    {
        var bytes = RealFiles.Bytes("guide/registration-guide.md");
        var text = System.Text.Encoding.UTF8.GetString(bytes);
        var guide = GuideFile.Read(bytes);

        Assert.Equal(Enumerable.Range(1, 20), guide.Keys.Order());
        Assert.Equal((3, 8), (guide[6].Page, guide[20].Page));
        Assert.All(guide.Values.SelectMany(a => a.Sentences), s => Assert.Contains(s, text));
    }
}
