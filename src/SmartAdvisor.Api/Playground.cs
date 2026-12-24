using SmartAdvisor.Business.Import;
using SmartAdvisor.Business.Matching;
using SmartAdvisor.Business.Models;
using SmartAdvisor.Business.Rules;
using SmartAdvisor.Business.Services;

namespace SmartAdvisor.Api;

public record PlaygroundRequest(
    List<Course> Courses, List<Section> Sections, StudentRecord Student, List<SectionKey> Schedule);

/// <param name="Dataset">"main" or "report": which of the received catalogs to match against.</param>
public record PlanTryRequest(string Dataset, List<PlanLine> Lines, Dictionary<string, string> Answers);

public record AdviceRequest(string Dataset, StudentRecord Student);

/// <summary>
/// Tries the rules and the code matching from a page. Development only: in the real journeys the
/// timetable and the student record come from the server, never from the browser.
/// </summary>
public static class Playground
{
    public static void MapPlayground(this WebApplication app)
    {
        app.MapPost("/api/playground/check",
            (PlaygroundRequest request, ScheduleValidator validator, RegistrationPolicy policy) =>
            {
                var record = new AcademicRecord(request.Student.Attempts);
                var check = validator.Check(
                    new TermData(request.Courses, request.Sections), request.Student, request.Schedule);
                return new { record.Gpa, record.CompletedHours, OnProbation = policy.IsOnProbation(record.Gpa), check };
            });

        app.MapPost("/api/playground/plan", (PlanTryRequest request) =>
        {
            var match = PlanMatcher.Match(request.Lines, LoadTerm(app, request.Dataset), request.Answers);
            var record = match.IsReady ? new AcademicRecord(match.Attempts) : null;
            return new { match, record?.Gpa, record?.CompletedHours };
        });

        app.MapPost("/api/playground/advice", (AdviceRequest request, CourseAdvisor advisor, RegistrationPolicy policy) =>
        {
            var record = new AcademicRecord(request.Student.Attempts);
            var guide = GuideFile.Read(File.ReadAllBytes(Path.Combine(DataFolder(app), "guide/registration-guide.md")));
            return new
            {
                record.Gpa,
                record.CompletedHours,
                OnProbation = policy.IsOnProbation(record.Gpa),
                Courses = advisor.Advise(LoadTerm(app, request.Dataset), request.Student),
                Guide = guide.Values,
            };
        });

        app.MapGet("/api/playground/offering/{dataset}/{code}", (string dataset, string code) =>
        {
            var term = LoadTerm(app, dataset);
            var course = term.FindCourse(CourseText.CleanCode(code));
            return course is null
                ? Results.NotFound()
                : Results.Ok(new { course, sections = term.SectionsOf(course.Code).Count(), sameName = term.SameNameOfferings(course) });
        });
    }

    private static string DataFolder(WebApplication app) => Path.Combine(app.Environment.ContentRootPath, "../../data");

    private static TermData LoadTerm(WebApplication app, string dataset)
    {
        var data = DataFolder(app);
        var (catalog, timetable) = dataset == "report"
            ? ("report-sample/catalog.csv", "report-sample/timetable.csv")
            : ("catalog.csv", "timetable_2026-2.csv");
        return new TermData(
            CatalogFile.Read(File.ReadAllBytes(Path.Combine(data, catalog))).Items,
            TimetableFile.Read(File.ReadAllBytes(Path.Combine(data, timetable))).Items);
    }
}
