using System.Text.Json;
using SmartAdvisor.Business.Models;
using SmartAdvisor.Business.Rules;
using SmartAdvisor.Business.Scheduling;
using SmartAdvisor.Business.Services;

namespace SmartAdvisor.Tests;

public class ScheduleBuilderTests
{
    private static readonly RegistrationPolicy Policy = new();
    private static readonly ScheduleValidator Validator = new(Policy);
    private static readonly ScheduleBuilder Builder = new(new CourseAdvisor(Validator), Validator, Policy);

    private static readonly Wish No8 = new(WishKind.NotBefore, true, Time: new(9, 0));
    private static readonly Wish FreeThursday = new(WishKind.FreeDay, false, Day: DayOfWeek.Thursday);

    private static ScheduleResult Build(string id, int? hours, params Wish[] wishes)
    {
        var (term, student) = DemoStudents.Get(id);
        return Builder.Build(term, student, new(hours, wishes));
    }

    private static string Codes(ScheduleOption o) => string.Join(' ', o.Courses.Select(c => c.Course.Code));

    [Fact]
    public void Sara_gets_three_schedules_of_15_hours_without_8_oclock()
    {
        var result = Build("s1001", 15, No8, FreeThursday);

        Assert.Equal(3, result.Options.Count);
        Assert.All(result.Options, o =>
        {
            Assert.Equal(15, o.TotalHours);
            Assert.All(o.Courses.SelectMany(c => c.Section.Meetings), m => Assert.True(m.Start >= new TimeOnly(9, 0)));
        });
        // A separate brute-force check found exactly two sets of courses that make 15 hours.
        Assert.Equal(2, result.Options.Select(Codes).Distinct().Count());
    }

    [Fact]
    public void Free_thursday_is_impossible_for_sara_and_the_reason_says_so()
    {
        Assert.All(Build("s1001", 15, No8, FreeThursday).Options, o =>
        {
            Assert.True(o.Wishes[0].IsMet);
            Assert.False(o.Wishes[1].IsMet);
            Assert.Contains("10 ساعات", o.Wishes[1].Reason); // linear algebra, physics, visual programming and its lab
        });
    }

    [Fact]
    public void As_a_condition_free_thursday_gives_no_schedule_and_is_blamed()
    {
        var result = Build("s1001", 15, No8, FreeThursday with { IsCondition = true });
        Assert.Empty(result.Options);
        Assert.Contains(result.Notes, n => n.Message.Contains("الخميس") && n.Message.Contains("15"));
        Assert.DoesNotContain(result.Notes, n => n.Message.Contains("09:00"));
    }

    [Fact]
    public void Same_request_gives_the_same_answer()
    {
        static string Json(ScheduleResult r) => JsonSerializer.Serialize(r);
        Assert.Equal(Json(Build("s1001", 15, No8, FreeThursday)), Json(Build("s1001", 15, No8, FreeThursday)));
    }

    public static TheoryData<string, int?> EveryStudentAndLoad()
    {
        var data = new TheoryData<string, int?>();
        foreach (var id in new[] { "s1001", "s1002", "s1003", "report-sample" })
            foreach (int? hours in new int?[] { null, 9, 12, 13, 15, 18, 24 })
                data.Add(id, hours);
        return data;
    }

    [Theory]
    [MemberData(nameof(EveryStudentAndLoad))]
    public void Every_schedule_passes_all_nine_rules_and_comes_from_the_timetable(string id, int? hours)
    {
        var (term, student) = DemoStudents.Get(id);
        foreach (var wishes in new Wish[][] { [], [No8], [No8, FreeThursday], [FreeThursday with { IsCondition = true }] })
        {
            var result = Builder.Build(term, student, new(hours, wishes));
            Assert.InRange(result.Options.Count, 0, 3);
            if (result.Options.Count == 0) Assert.NotEmpty(result.Notes);
            Assert.All(result.Options, o =>
            {
                var check = Validator.Check(term, student, o.Courses.Select(c => new SectionKey(c.Section.CourseCode, c.Section.Number)).ToList());
                Assert.Empty(check.Violations);
                Assert.Equal(check.TotalHours, o.TotalHours);
                // More than asked is allowed only when nothing else fits, and it is said openly.
                Assert.True(o.TotalHours <= Math.Max(hours ?? 15, 12) || result.Notes.Any(n => n.Message.Contains($"والأقرب هو {o.TotalHours}")));
                Assert.All(o.Wishes, w => Assert.True(w.IsMet || !w.IsCondition && w.Reason is not null));
                Assert.All(o.Courses, c => Assert.NotEmpty(c.Reasons));
            });
        }
    }

    [Fact]
    public void Fewer_hours_come_with_the_reason()
    {
        // Sara can reach 14 or 15 but no combination makes 13, so 13 becomes 12.
        var result = Build("s1001", 13);
        Assert.All(result.Options, o => Assert.Equal(12, o.TotalHours));
        Assert.Contains(result.Notes, n => n.Message.Contains("12 ساعة من 13"));
    }

    [Fact]
    public void Twenty_four_hours_is_cut_to_the_limit_with_its_article()
    {
        var result = Build("s1001", 24);
        Assert.All(result.Options, o => Assert.Equal(18, o.TotalHours));
        Assert.Contains(result.Notes, n => n.GuideArticles.Contains(4));
    }

    [Fact]
    public void Probation_gets_12_hours_with_one_hard_course_at_most()
    {
        var result = Build("s1003", 15);
        Assert.NotEmpty(result.Options);
        Assert.All(result.Options, o =>
        {
            Assert.Equal(12, o.TotalHours);
            Assert.True(o.Courses.Count(c => c.Course.Difficulty >= 4) <= 1);
        });
        Assert.Contains(result.Notes, n => n.GuideArticles.Contains(5));
        Assert.Contains("110108101", Codes(result.Options[0])); // failed calculus comes first
    }

    [Fact]
    public void Filled_electives_and_full_sections_are_not_suggested()
    {
        var codes = Build("report-sample", 15).Options.SelectMany(o => o.Courses).Select(c => c.Course.Code).ToHashSet();
        Assert.NotEmpty(codes);
        Assert.DoesNotContain("7702021205", codes);
        Assert.DoesNotContain("7702021209", codes);
        Assert.DoesNotContain("7705051206", codes);
    }

    [Fact]
    public void Asked_course_is_included_and_an_impossible_one_is_explained()
    {
        var with = Build("s1001", 15, new Wish(WishKind.Include, true, CourseCode: "1701081136"));
        Assert.NotEmpty(with.Options);
        Assert.All(with.Options, o => Assert.Contains("1701081136", Codes(o)));

        var impossible = Build("s1001", 15, new Wish(WishKind.Include, true, CourseCode: "151002471"));
        Assert.Empty(impossible.Options);
        Assert.Contains(impossible.Notes, n => n.GuideArticles.Contains(6));
    }

    [Fact]
    public void Preference_that_can_be_met_is_met_in_the_first_schedule()
    {
        Course Make(string code) => new(code, code, 3, 1, [], []);
        Section At(string code, string number, DayOfWeek day) => new(code, number, [new(day, new(10, 0), new(11, 0))]);
        var term = new TermData(new[] { "A", "B", "C", "D" }.Select(Make), [
            At("A", "1", DayOfWeek.Thursday), At("A", "2", DayOfWeek.Sunday),
            At("B", "1", DayOfWeek.Monday), At("C", "1", DayOfWeek.Tuesday), At("D", "1", DayOfWeek.Wednesday)]);

        var options = Builder.Build(term, new StudentRecord([]), new(12, [FreeThursday])).Options;
        Assert.True(options[0].Wishes[0].IsMet);
        Assert.False(options[1].Wishes[0].IsMet);
        Assert.Contains("جدول آخر", options[1].Wishes[0].Reason);
    }

    [Fact]
    public void Large_catalog_is_answered_quickly()
    {
        var courses = Enumerable.Range(0, 60).Select(i => new Course($"C{i:00}", $"C{i}", 3, 1 + i % 5, [], [])).ToList();
        var sections = courses.SelectMany((c, i) => Enumerable.Range(1, 8).Select(n =>
            new Section(c.Code, $"{n}", [new((DayOfWeek)((i + n) % 5), new(8 + (i * n) % 9, 0), new(9 + (i * n) % 9, 0))]))).ToList();

        var clock = System.Diagnostics.Stopwatch.StartNew();
        var result = Builder.Build(new TermData(courses, sections), new StudentRecord([]), new(18, [No8, FreeThursday]));
        Assert.Equal(3, result.Options.Count);
        Assert.True(clock.Elapsed < TimeSpan.FromSeconds(5), $"{clock.Elapsed}");
    }
}
