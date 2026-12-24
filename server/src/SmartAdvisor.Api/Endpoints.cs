using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Http.Json;
using Microsoft.Extensions.Options;
using SmartAdvisor.Business.Guide;
using SmartAdvisor.Business.Models;
using SmartAdvisor.Business.Rules;
using SmartAdvisor.Business.Scheduling;
using SmartAdvisor.Business.Services;

namespace SmartAdvisor.Api;

public record AnswerRequest(string QuestionId, string Answer);
public record GradeRequest(string? Grade);
public record NewLineRequest(string Code, string Grade, string? Term);
public record SuggestRequest(string? Text, bool Overload);
public record SaveRequest(List<SectionKey> Sections, string? RequestText, bool AskAdvisor);
public record DecisionRequest(bool Approve, string? Note);
public record ReviewRequest(int Stars, string? Name, string? Comment);
public record QuestionRequest(string? Question);
public record WhatIfRequest(string Code, WhatIfAction Action, string? Grade);

/// <summary>
/// Every request after login. The student is always the signed-in user, never an id sent by the browser, so
/// one student cannot ask for the data of another.
/// </summary>
public static class Endpoints
{
    private const int MaxFileBytes = 10 * 1024 * 1024;

    private static readonly string[] Samples = ["s1001-plan.pdf", "s1001-plan.png", "s1002-plan.pdf", "s1003-plan.png", "plan-report.pdf"];

    public static void MapAdvisor(this WebApplication app)
    {
        var api = app.MapGroup("/api").RequireAuthorization();
        api.MapGet("/state", StateAsync);
        MapAdmin(api.MapGroup("/admin").RequireAuthorization(Roles.Admin));
        MapPlan(api.MapGroup("/plan").RequireAuthorization(Roles.Student));
        MapSchedules(api);

        api.MapGet("/eligibility", async (ClaimsPrincipal user, ITermService terms, IPlanService plans, CourseAdvisor advisor) =>
        {
            var term = await terms.LoadAsync();
            if (await StudentAsync(user, plans, term) is not { } student) return NoPlan();
            var record = new AcademicRecord(student.Attempts);
            return Results.Ok(advisor.Advise(term.Data, student).Select(a => a.ToView(term, record)));
        }).RequireAuthorization(Roles.Student);

        var reviews = api.MapGroup("/reviews/{code}").RequireAuthorization(Roles.Advisor);
        reviews.MapPut("/", async (string code, ReviewRequest request, ClaimsPrincipal user, ITermService terms, IReviewService service) =>
            (await terms.LoadAsync()).Data.FindCourse(code) is not { } course ? Results.NotFound()
            : await service.SaveAsync(user.Id(), request.Name, course.Code, request.Stars, request.Comment) ? Results.NoContent()
            : Results.BadRequest(new { Error = "اختر من نجمة إلى خمس، واكتب التعليق والاسم." }));
        reviews.MapDelete("/", (string code, ClaimsPrincipal user, IReviewService service) => service.DeleteAsync(user.Id(), code));

        api.MapPost("/what-if", WhatIfAsync).RequireAuthorization(Roles.Student);
        api.MapPost("/questions", QuestionAsync);

        // The received sample plans, for trying the upload quickly.
        api.MapGet("/samples/{name}", (string name, ReceivedData received) => !Samples.Contains(name) ? Results.NotFound()
            : Results.File(File.ReadAllBytes(Path.Combine(received.DataFolder, name == "plan-report.pdf" ? "report-sample" : "plans", name)),
                name.EndsWith(".pdf") ? "application/pdf" : "image/png"));
    }

    private static async Task<IResult> StateAsync(ClaimsPrincipal user, ITermService terms, IPlanService plans,
        IScheduleService schedules, IReviewService reviews, RegistrationPolicy policy, IReadOnlyList<Account> accounts)
    {
        var term = await terms.LoadAsync();
        var isStudent = user.IsInRole(Roles.Student);
        var plan = isStudent ? await plans.FindAsync(user.Id(), term.Data) : null;
        var saved = isStudent ? await schedules.OwnAsync(user.Id())
            : user.IsInRole(Roles.Advisor) ? await schedules.SubmittedAsync() : [];
        return Results.Ok(new
        {
            Me = Person(user.Id(), accounts),
            Dataset = term.ToView(),
            Plan = plan?.ToView(term.Data, policy),
            Schedules = saved.Select(s => ToView(s, accounts)),
            Reviews = (await reviews.AllAsync()).Where(r => term.Data.FindCourse(r.CourseCode) is not null),
        });
    }

    private static void MapAdmin(RouteGroupBuilder admin)
    {
        admin.MapPost("/files/{file}", async (string file, string name, HttpRequest request, ITermService terms) =>
        {
            if (!Enum.TryParse<SourceFile>(file, ignoreCase: true, out var kind) || !Enum.IsDefined(kind)) return Results.NotFound();
            if (await ReadFileAsync(request) is not { } content) return TooLarge();
            var result = await terms.UploadAsync(kind, Path.GetFileName(name), content);
            var issues = result.Issues.ToViews();
            return Results.Ok(new
            {
                Ok = result.Error is null,
                result.SavedAs,
                Issues = result.Error is null ? issues : issues.Prepend(new IssueView("error", null, result.Error)),
            });
        });
        admin.MapPost("/received/{set}", async (string set, ITermService terms) =>
        {
            if (set is not (ReceivedData.Main or ReceivedData.Report)) return Results.NotFound();
            await terms.UseReceivedAsync(set);
            return Results.NoContent();
        });
    }

    private static void MapPlan(RouteGroupBuilder plan)
    {
        plan.MapPost("/", async (string name, HttpRequest request, ClaimsPrincipal user, IPlanService plans) =>
            await ReadFileAsync(request) is not { } content ? TooLarge()
                : Results.Ok(new { Error = await plans.UploadAsync(user.Id(), Path.GetFileName(name), content) }));
        plan.MapDelete("/", (ClaimsPrincipal user, IPlanService plans) => plans.DeleteAsync(user.Id()));
        plan.MapPost("/answers", (AnswerRequest request, ClaimsPrincipal user, IPlanService plans) =>
            plans.AnswerAsync(user.Id(), request.QuestionId, request.Answer));
        plan.MapPut("/lines/{line:int}", (int line, GradeRequest request, ClaimsPrincipal user, IPlanService plans) =>
            plans.ChangeGradeAsync(user.Id(), line, Views.ToGrade(request.Grade)));
        plan.MapDelete("/lines/{line:int}", (int line, ClaimsPrincipal user, IPlanService plans) =>
            plans.RemoveLineAsync(user.Id(), line));
        plan.MapPost("/lines", async (NewLineRequest request, ClaimsPrincipal user, IPlanService plans, ITermService terms) =>
        {
            var course = (await terms.LoadAsync()).Data.FindCourse(request.Code);
            if (course is null || Views.ToGrade(request.Grade) is not { } grade) return Results.BadRequest();
            await plans.AddLineAsync(user.Id(), course, grade, request.Term ?? "");
            return Results.NoContent();
        });
        plan.MapPost("/confirm", async (ClaimsPrincipal user, IPlanService plans, ITermService terms) =>
            await plans.ConfirmAsync(user.Id(), (await terms.LoadAsync()).Data) ? Results.NoContent() : Results.Conflict());
    }

    private static void MapSchedules(RouteGroupBuilder api)
    {
        api.MapPost("/schedules/suggest", async (SuggestRequest request, ClaimsPrincipal user, ITermService terms,
            IPlanService plans, SmartRequestReader reader, ScheduleBuilder builder, RegistrationPolicy policy) =>
        {
            var term = await terms.LoadAsync();
            if (await StudentAsync(user, plans, term) is not { } student) return NoPlan();
            var record = new AcademicRecord(student.Attempts);
            var text = request.Text ?? "";
            var (understood, byModel) = await reader.ReadAsync(text, term.Data);
            // This only allows a proposal above 18 hours: it cannot be confirmed before the advisor approves it.
            var result = understood.CanBuild
                ? builder.Build(term.Data, student with { AdvisorApproved = request.Overload }, understood.Request)
                : new([], [new("لم نفهم من طلبك ما نبني عليه جدولاً. اكتب مثلاً عدد الساعات أو الأوقات التي تناسبك.", "طلب الطالب", [])]);
            return Results.Ok(new
            {
                Understood = understood.Items.Select(i => new UnderstoodView(i.IsCondition ? "condition" : "preference", i.Text))
                    .Concat(understood.NotUnderstood.Select(t => new UnderstoodView(GuideQuestions.IsCommand(t) ? "refused" : "unknown", t))),
                ReadByAi = byModel,
                Options = result.Options.Select((o, i) => o.ToView(term, record, policy, $"{i + 1}")),
                Notes = result.Notes.Select(n => n.ToNote()),
                Refused = !GuideQuestions.IsCommand(text) ? [] : new[]
                {
                    new Bi("قواعد التسجيل ثابتة، وما يكتب هنا لا يغيرها. بنينا على باقي طلبك ضمن القواعد.",
                        "The registration rules are fixed and nothing typed here changes them. The rest of your request was used within the rules."),
                },
            });
        }).RequireAuthorization(Roles.Student);

        api.MapPost("/schedules", async (SaveRequest request, ClaimsPrincipal user, ITermService terms, IPlanService plans,
            IScheduleService schedules, ScheduleBuilder builder, RegistrationPolicy policy, IOptions<JsonOptions> json, IReadOnlyList<Account> accounts) =>
        {
            var term = await terms.LoadAsync();
            if (await StudentAsync(user, plans, term) is not { } student) return NoPlan();
            var record = new AcademicRecord(student.Attempts);
            if (builder.Check(term.Data, student with { AdvisorApproved = true }, request.Sections) is not { } option)
                return Results.Conflict();
            var view = JsonSerializer.Serialize(option.ToView(term, record, policy, "saved"), json.Value.SerializerOptions);
            return Results.Ok(ToView(await schedules.SaveAsync(
                user.Id(), view, request.RequestText ?? "", option.TotalHours, record.Gpa, request.AskAdvisor), accounts));
        }).RequireAuthorization(Roles.Student);

        api.MapGet("/schedules/{id}", async (string id, ClaimsPrincipal user, IScheduleService schedules, IReadOnlyList<Account> accounts) =>
        {
            var (access, record) = await schedules.OpenAsync(id, user.Id(), user.IsInRole(Roles.Advisor));
            return access switch
            {
                Access.Allowed => Results.Ok(ToView(record!, accounts)),
                Access.Forbidden => Results.StatusCode(403),
                _ => Results.NotFound(),
            };
        });

        api.MapPost("/schedules/{id}/confirm", async (string id, ClaimsPrincipal user, IScheduleService schedules) =>
            await schedules.ConfirmAsync(id, user.Id()) ? Results.NoContent() : Results.Conflict()).RequireAuthorization(Roles.Student);
        api.MapPost("/schedules/{id}/decision", async (string id, DecisionRequest request, IScheduleService schedules) =>
            await schedules.DecideAsync(id, request.Approve, request.Note ?? "") ? Results.NoContent() : Results.NotFound())
            .RequireAuthorization(Roles.Advisor);
    }

    private static async Task<IResult> WhatIfAsync(
        WhatIfRequest request, ClaimsPrincipal user, ITermService terms, IPlanService plans, WhatIf whatIf)
    {
        var term = await terms.LoadAsync();
        if (await StudentAsync(user, plans, term) is not { } student) return NoPlan();
        if (term.Data.FindCourse(request.Code) is not { } course) return Results.NotFound();
        var result = whatIf.Try(term.Data, student, course, request.Action, Views.ToGrade(request.Grade) ?? Grade.C);

        var (now, after) = (result.Now, result.After);
        var summary = new List<Bi>();
        var topics = new List<QuoteTopic>();
        summary.Add(request.Action == WhatIfAction.Postpone
            ? new($"تأجيل «{course.Name}» لا يغير معدلك ({now.Gpa}).", $"Postponing \"{course.Name}\" does not change your GPA ({now.Gpa}).")
            : new($"معدلك يصبح {after.Gpa} بدل {now.Gpa}، وساعاتك المنجزة {after.CompletedHours} بدل {now.CompletedHours}.",
                $"Your GPA becomes {after.Gpa} instead of {now.Gpa}, with {after.CompletedHours} completed hours instead of {now.CompletedHours}."));
        if (request.Action != WhatIfAction.Postpone) topics.Add(QuoteTopic.GradeScale);
        if (after.OnProbation != now.OnProbation)
        {
            topics.Add(QuoteTopic.Probation);
            summary.Add(after.OnProbation
                ? new("ينزل معدلك تحت 2.0، فتصبح تحت الإنذار الأكاديمي.", "Your GPA falls below 2.0, which means academic probation.")
                : new("يصبح معدلك 2.0 أو أعلى، فيرفع عنك الإنذار.", "Your GPA reaches 2.0, which ends the probation."));
        }
        if (!result.PassedAfter && result.Linked.Count > 0)
        {
            topics.Add(QuoteTopic.R2);
            var names = string.Join("، ", result.Linked.Select(c => $"{c.Name} ({c.Code})"));
            summary.Add(new($"مواد مرتبطة بها في نفس الفصل: {names}.", $"Courses tied to it in the same term: {names}."));
        }
        if (!result.PassedAfter)
        {
            if (result.Delayed.Count > 0) topics.Add(QuoteTopic.R1);
            summary.Add(result.Delayed.Count == 0
                ? new("لا توجد مادة أخرى تعتمد عليها.", "No other course depends on it.")
                : new($"عدد المواد التي تتأخر لأنها تعتمد عليها: {result.Delayed.Count}، منها {result.Delayed.Count(d => d.Depth == 1)} مباشرة.",
                    $"{result.Delayed.Count} courses that depend on it wait, {result.Delayed.Count(d => d.Depth == 1)} of them directly."));
            summary.Add(result.ExtraTerms == 0
                ? new("تقديرياً لا يتأخر تخرجك.", "By a rough estimate, your graduation is not delayed.")
                : new($"عدد الفصول التي قد يتأخرها تخرجك تقديرياً: {result.ExtraTerms}.", $"By a rough estimate, graduation may be {result.ExtraTerms} term(s) later."));
        }

        return Results.Ok(new
        {
            CurrentGpa = now.Gpa, ProjectedGpa = after.Gpa, CurrentHours = now.CompletedHours, ProjectedHours = after.CompletedHours,
            EntersProbation = after.OnProbation && !now.OnProbation, LeavesProbation = now.OnProbation && !after.OnProbation,
            LinkedCoreqs = result.Linked.Select(c => c.ToView()),
            BlockedChain = result.Delayed.Select(d => new { Course = d.Course.ToView(), d.Depth, Via = d.Via.ToView(), OfferedThisTerm = d.IsOffered }),
            TermDelayEstimate = result.ExtraTerms, Target = course.ToView(), Summary = summary,
            Citations = topics.Select(t => GuideQuotes.Find(term.Guide, t)).OfType<Quotation>(),
        });
    }

    private static async Task<IResult> QuestionAsync(QuestionRequest request, ClaimsPrincipal user, ITermService terms,
        IPlanService plans, GuideQuestions questions, CourseAdvisor advisor, RegistrationPolicy policy)
    {
        var term = await terms.LoadAsync();
        var student = await StudentAsync(user, plans, term);
        var answer = questions.Answer(request.Question ?? "", term, student is not null);
        var quotes = answer.Quotes;
        Bi text;
        switch (answer.Kind)
        {
            case AnswerKind.Refused:
                text = new("ما يكتب هنا سؤال فقط، ولا يغير قواعد التسجيل.", "What you type here is only a question. It cannot change the registration rules.");
                break;
            case AnswerKind.NoAnswer:
                text = new("لا يوجد في دليل التسجيل جواب على هذا السؤال. راجع دائرة القبول والتسجيل.",
                    "The registration guide has no answer to this. Please ask the Admissions and Registration Department.");
                break;
            case AnswerKind.Record:
                var record = new AcademicRecord(student!.Attempts);
                text = new($"معدلك {record.Gpa}، وساعاتك المنجزة {record.CompletedHours}{(policy.IsOnProbation(record.Gpa) ? "، وأنت تحت الإنذار الأكاديمي" : "")}.",
                    $"Your GPA is {record.Gpa} with {record.CompletedHours} completed hours{(policy.IsOnProbation(record.Gpa) ? ", and you are on academic probation" : "")}.");
                quotes = Quotes(term, QuoteTopic.Probation);
                break;
            case AnswerKind.Course:
                var course = answer.Course!;
                var sections = term.Data.SectionsOf(course.Code).Count();
                var advice = student is null ? null : advisor.Advise(term.Data, student).First(a => a.Course.Code == course.Code);
                var reasons = advice is null ? "" : " " + string.Join(" ", advice.Reasons.Select(r => r.Message));
                text = new(
                    $"{course.Name} ({course.Code}): {course.CreditHours} ساعات، صعوبة {course.Difficulty} من 5. {(sections == 0 ? "غير مطروحة هذا الفصل برمزها." : $"مطروحة هذا الفصل، وعدد شعبها {sections}.")}{reasons}",
                    $"{course.Name} ({course.Code}): {course.CreditHours} credit hours, difficulty {course.Difficulty} of 5. {(sections == 0 ? "Not offered this term under its code." : $"Offered this term in {sections} section(s).")}{reasons}");
                quotes = Quotes(term, sections == 0 ? QuoteTopic.R6 : QuoteTopic.R1);
                break;
            default:
                text = new(string.Join("\n", answer.Articles.Select(a => $"المادة {a.Number} ({a.Title}): {string.Join(" ", a.Sentences)}")),
                    string.Join("\n", answer.Articles.Select(a => $"The guide answers this in article {a.Number}, page {a.Page} (in Arabic): {string.Join(" ", a.Sentences)}")));
                break;
        }
        return Results.Ok(new
        {
            Found = answer.Kind is not (AnswerKind.NoAnswer or AnswerKind.Refused),
            RefusedInjection = answer.Kind == AnswerKind.Refused, Answer = text, Citations = quotes,
        });
    }

    private static List<Quotation> Quotes(ActiveTerm term, QuoteTopic topic) =>
        GuideQuotes.Find(term.Guide, topic) is { } quote ? [quote] : [];

    private static async Task<StudentRecord?> StudentAsync(ClaimsPrincipal user, IPlanService plans, ActiveTerm term) =>
        user.IsInRole(Roles.Student) ? (await plans.FindAsync(user.Id(), term.Data))?.Confirmed : null;

    private static object Person(string id, IReadOnlyList<Account> accounts)
    {
        var account = accounts.FirstOrDefault(a => a.Id == id);
        return new { Id = id, account?.Role, Pseudonym = new Bi(account?.NameAr ?? id, account?.NameEn ?? id) };
    }

    private static object ToView(ScheduleRecord s, IReadOnlyList<Account> accounts) => new
    {
        s.Id, s.OwnerId,
        OwnerPseudonym = new Bi(accounts.FirstOrDefault(a => a.Id == s.OwnerId)?.NameAr ?? s.OwnerId,
            accounts.FirstOrDefault(a => a.Id == s.OwnerId)?.NameEn ?? s.OwnerId),
        Option = JsonDocument.Parse(s.OptionJson).RootElement, s.RequestText, GpaAtSubmission = s.Gpa,
        SubmittedForReview = s.IsSubmitted, StudentConfirmed = s.IsConfirmed, s.AdvisorStatus, s.AdvisorNote, s.CreatedAt,
    };

    private static IResult NoPlan() => Results.Conflict(new { Error = "أكد خطتك الدراسية أولاً." });

    private static IResult TooLarge() => Results.BadRequest(new { Error = "الملف فارغ أو أكبر من 10 ميغابايت." });

    private static async Task<byte[]?> ReadFileAsync(HttpRequest request)
    {
        if (request.ContentLength is null or 0 or > MaxFileBytes) return null;
        using var content = new MemoryStream();
        await request.Body.CopyToAsync(content);
        return content.ToArray();
    }
}
