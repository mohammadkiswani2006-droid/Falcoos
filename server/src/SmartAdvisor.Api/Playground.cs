using SmartAdvisor.Business.Import;
using SmartAdvisor.Business.Matching;
using SmartAdvisor.Business.Models;
using SmartAdvisor.Business.Rules;
using SmartAdvisor.Business.Scheduling;
using SmartAdvisor.Business.Services;

namespace SmartAdvisor.Api;

public record PlaygroundRequest(
    List<Course> Courses, List<Section> Sections, StudentRecord Student, List<SectionKey> Schedule);

/// <param name="Dataset">"main" or "report": which of the received catalogs to match against.</param>
public record PlanTryRequest(string Dataset, List<PlanLine> Lines, Dictionary<string, string> Answers);

public record AdviceRequest(string Dataset, StudentRecord Student);

public record ReviewRequest(string Dataset, PlanDocument Plan, Dictionary<string, string> Answers);

public record AskRequest(string Dataset, StudentRecord Student, string Text);

/// <summary>
/// Tries the rules and the code matching from a page. Development only: in the real journeys the
/// timetable and the student record come from the server, never from the browser.
/// </summary>
public static class Playground
{
    private const int MaxPlanBytes = 10 * 1024 * 1024;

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

        // The file is read in memory and never saved.
        app.MapPost("/api/playground/read-plan", async (HttpRequest request) =>
        {
            if (request.ContentLength is null or > MaxPlanBytes)
                return Results.Ok(new { Error = "الملف أكبر من 10 ميغابايت." });
            using var content = new MemoryStream();
            await request.Body.CopyToAsync(content);
            var (plan, error) = PlanFile.Read(content.ToArray());
            // There is no admin upload yet, so the received catalog that knows more of the courses is used.
            var dataset = plan is null ? null : new[] { "main", "report" }
                .Select(d => (Name: d, Term: LoadTerm(app, d)))
                .MaxBy(d => plan.Lines.Count(l => d.Term.FindCourse(CourseText.CleanCode(l.Code)) is not null)).Name;
            // A picture gives no names: the page shows the catalog's name for the student to compare.
            var names = plan is null ? null : LoadTerm(app, dataset!).Courses.ToDictionary(c => c.Code, c => c.Name);
            return Results.Ok(new { plan, error, dataset, names });
        });

        app.MapPost("/api/playground/review-plan", (ReviewRequest request) =>
            PlanReview.Check(request.Plan, LoadTerm(app, request.Dataset), request.Answers));

        app.MapPost("/api/playground/ask", (AskRequest request, ScheduleBuilder builder) =>
        {
            if (request.Student is null || request.Text is null) return Results.BadRequest();
            var term = LoadTerm(app, request.Dataset);
            var understood = RequestReader.Read(request.Text, term);
            return Results.Ok(new
            {
                understood.Items,
                understood.NotUnderstood,
                Result = understood.CanBuild ? builder.Build(term, request.Student, understood.Request) : null,
                Guide = GuideFile.Read(File.ReadAllBytes(Path.Combine(DataFolder(app), "guide/registration-guide.md"))).Values,
            });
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

    private static string DataFolder(WebApplication app) => Path.Combine(app.Environment.ContentRootPath, "../../../data");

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
