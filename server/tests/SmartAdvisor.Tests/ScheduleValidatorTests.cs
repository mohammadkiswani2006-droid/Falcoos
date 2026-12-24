using SmartAdvisor.Business.Models;
using SmartAdvisor.Business.Rules;

namespace SmartAdvisor.Tests;

/// <summary>Made-up courses, used only here. The real files never appear in the code.</summary>
public class ScheduleValidatorTests
{
    private static readonly StudentRecord NewStudent = new([]);

    // GPA 1.7. Article 5 puts anyone below 2.0 on probation.
    private static readonly StudentRecord Probation = With(("OLD", Grade.CMinus));

    // Four plain courses of 3 hours on different days: a valid 12-hour schedule to build on.
    private static readonly string[] Base = ["B1", "B2", "B3", "B4"];

    private readonly List<Course> _courses = [];
    private readonly List<Section> _sections = [];

    public ScheduleValidatorTests()
    {
        for (var i = 0; i < Base.Length; i++)
            Add(Base[i], day: (DayOfWeek)i);
    }

    private void Add(string code, int hours = 3, int difficulty = 1, string[]? pre = null, string[]? co = null,
        DayOfWeek day = DayOfWeek.Saturday, string start = "08:00", string end = "09:00", int? seats = null)
    {
        _courses.Add(new Course(code, code, hours, difficulty, pre ?? [], co ?? []));
        AddSection(code, "1", day, start, end, seats);
    }

    private void AddSection(string code, string number, DayOfWeek day, string start, string end, int? seats = null) =>
        _sections.Add(new Section(code, number, [new Meeting(day, TimeOnly.Parse(start), TimeOnly.Parse(end))], seats));

    private ScheduleCheck Check(StudentRecord student, params string[] codes) =>
        CheckKeys(student, codes.Select(c => new SectionKey(c, "1")).ToArray());

    private ScheduleCheck CheckKeys(StudentRecord student, params SectionKey[] keys) =>
        new ScheduleValidator(new RegistrationPolicy()).Check(new TermData(_courses, _sections), student, keys);

    private static string[] Broken(ScheduleCheck check) =>
        check.Violations.Select(v => v.Rule.Code).Distinct().Order().ToArray();

    private static StudentRecord With(params (string Code, Grade Grade)[] attempts) =>
        new(attempts.Select(a => new CourseAttempt(a.Code, 3, a.Grade)).ToList());

    [Fact]
    public void Valid_schedule_breaks_nothing()
    {
        var check = Check(NewStudent, Base);
        Assert.True(check.IsValid);
        Assert.Empty(check.Conditions);
        Assert.Equal(12, check.TotalHours);
    }

    [Theory]
    [InlineData(Grade.A, true)]
    [InlineData(Grade.D, true)]
    [InlineData(Grade.F, false)]
    [InlineData(Grade.Withdrawn, false)]
    [InlineData(Grade.Incomplete, false)]
    public void R1_prerequisite_needs_D_or_higher(Grade grade, bool allowed)
    {
        Add("NEXT", pre: ["PRE"]);
        Assert.Equal(allowed ? [] : ["R1"], Broken(Check(With(("PRE", grade), ("OTHER", Grade.A)), [.. Base, "NEXT"])));
    }

    [Fact]
    public void R1_prerequisite_never_taken_is_broken_even_if_it_is_in_the_same_schedule()
    {
        Add("PRE", day: DayOfWeek.Friday);
        Add("NEXT", pre: ["PRE"]);
        Assert.Equal(["R1"], Broken(Check(NewStudent, [.. Base, "PRE", "NEXT"])));
    }

    [Fact]
    public void R1_prerequisite_in_progress_is_allowed_on_condition()
    {
        Add("NEXT", pre: ["PRE"]);
        var check = Check(With(("PRE", Grade.InProgress)), [.. Base, "NEXT"]);
        Assert.True(check.IsValid);
        Assert.Contains("PRE", Assert.Single(check.Conditions).Courses);
    }

    [Theory]
    [InlineData(87, false)]
    [InlineData(90, true)]
    public void R1_course_can_need_completed_hours(int completed, bool allowed)
    {
        Add("TRAINING");
        _courses[^1] = _courses[^1] with { RequiredHours = 90 };
        var student = new StudentRecord([new("OLD", completed, Grade.B)]);
        Assert.Equal(allowed ? [] : ["R1"], Broken(Check(student, [.. Base, "TRAINING"])));
    }

    [Fact]
    public void R2_corequisite_must_be_passed_or_in_the_schedule()
    {
        Add("LAB", hours: 1, co: ["THEORY"]);
        Add("THEORY", day: DayOfWeek.Friday);
        Assert.Equal(["R2"], Broken(Check(NewStudent, [.. Base, "LAB"])));
        Assert.True(Check(NewStudent, [.. Base, "LAB", "THEORY"]).IsValid);
        Assert.True(Check(With(("THEORY", Grade.D), ("OTHER", Grade.A)), [.. Base, "LAB"]).IsValid);
    }

    [Theory]
    [InlineData("08:59", true)]
    [InlineData("09:00", false)]
    public void R3_one_shared_minute_is_a_clash(string start, bool clash)
    {
        Add("X", day: DayOfWeek.Sunday, start: start, end: "10:00"); // B1 is Sunday 08:00-09:00
        Assert.Equal(clash ? ["R3"] : [], Broken(Check(NewStudent, [.. Base, "X"])));
    }

    [Fact]
    public void R3_section_without_a_time_clashes_with_nothing()
    {
        _courses.Add(new Course("PROJECT", "PROJECT", 3, 1, [], []));
        _sections.Add(new Section("PROJECT", "1", []));
        Assert.True(Check(NewStudent, [.. Base, "PROJECT"]).IsValid);
    }

    [Theory]
    [InlineData(-1, false)] // 11
    [InlineData(0, true)]   // 12
    [InlineData(6, true)]   // 18
    [InlineData(7, false)]  // 19
    public void R4_normal_load_is_12_to_18(int extra, bool allowed)
    {
        Assert.Equal(allowed ? [] : ["R4"], Broken(CheckWithExtraHours(NewStudent, extra)));
    }

    [Theory]
    [InlineData(Grade.B, true, 9, true)]        // GPA 3.0, approved, 21 hours
    [InlineData(Grade.B, true, 10, false)]      // 22 hours is never allowed
    [InlineData(Grade.B, false, 7, false)]      // no approval
    [InlineData(Grade.BMinus, true, 7, false)]  // GPA 2.7
    public void R4_overload_needs_approval_and_gpa(Grade grade, bool approved, int extra, bool allowed)
    {
        var student = With(("OLD", grade)) with { AdvisorApproved = approved };
        Assert.Equal(allowed ? [] : ["R4"], Broken(CheckWithExtraHours(student, extra)));
    }

    [Theory]
    [InlineData(123, true)]   // exactly 9 hours left
    [InlineData(120, false)]  // 12 left, so 9 is still too few
    public void R4_graduating_student_may_take_only_what_is_left(int completed, bool allowed)
    {
        var student = new StudentRecord([new("OLD", completed, Grade.B)], PlanHours: 132);
        Assert.Equal(allowed ? [] : ["R4"], Broken(Check(student, "B1", "B2", "B3")));
    }

    [Fact]
    public void R4_probation_caps_at_12_even_with_approval()
    {
        var student = Probation with { AdvisorApproved = true };
        Assert.True(CheckWithExtraHours(student, 0).IsValid);
        Assert.Equal(["R4"], Broken(CheckWithExtraHours(student, 1)));
    }

    private ScheduleCheck CheckWithExtraHours(StudentRecord student, int extra)
    {
        if (extra == 0) return Check(student, Base);
        if (extra > 0)
        {
            Add("EXTRA", hours: extra);
            return Check(student, [.. Base, "EXTRA"]);
        }
        Add("SHORT", hours: 3 + extra);
        return Check(student, [.. Base.Skip(1), "SHORT"]);
    }

    [Theory]
    [InlineData(0, false)]
    [InlineData(1, true)]
    [InlineData(null, true)]
    public void R5_zero_seats_is_full_and_empty_is_unknown(int? seats, bool allowed)
    {
        Add("X", seats: seats);
        Assert.Equal(allowed ? [] : ["R5"], Broken(Check(NewStudent, [.. Base, "X"])));
    }

    [Fact]
    public void R6_course_or_section_missing_from_the_timetable_is_broken()
    {
        _courses.Add(new Course("NOT-OFFERED", "NOT-OFFERED", 3, 1, [], []));
        Assert.Equal(["R6"], Broken(Check(NewStudent, [.. Base, "NOT-OFFERED"])));
        Assert.Equal(["R6"], Broken(Check(NewStudent, [.. Base, "INVENTED"])));
        Assert.Equal(["R6"], Broken(CheckKeys(NewStudent,
            [.. Base.Skip(1).Select(c => new SectionKey(c, "1")), new SectionKey("B1", "99")])));
    }

    [Theory]
    [InlineData(Grade.A, false)]
    [InlineData(Grade.C, false)]
    [InlineData(Grade.CMinus, true)]
    [InlineData(Grade.D, true)]
    [InlineData(Grade.F, true)]
    public void R7_repeat_is_only_for_grades_below_C(Grade grade, bool allowed)
    {
        Assert.Equal(allowed ? [] : ["R7"], Broken(Check(With(("B1", grade)), Base)));
    }

    [Fact]
    public void R8_two_sections_of_one_course_break_it_and_hours_count_once()
    {
        AddSection("B1", "2", DayOfWeek.Friday, "12:00", "13:00");
        var check = CheckKeys(NewStudent, [.. Base.Select(c => new SectionKey(c, "1")), new SectionKey("b1", "2")]);
        Assert.Equal(["R8"], Broken(check));
        Assert.Equal(12, check.TotalHours);
    }

    [Fact]
    public void R9_two_hard_courses_at_most_and_one_on_probation()
    {
        Add("H1", difficulty: 4, day: DayOfWeek.Thursday);
        Add("H2", difficulty: 5, day: DayOfWeek.Friday);
        Add("H3", difficulty: 4, day: DayOfWeek.Saturday);
        Assert.True(Check(NewStudent, "B1", "B2", "H1", "H2").IsValid);
        Assert.Equal(["R9"], Broken(Check(NewStudent, "B1", "H1", "H2", "H3")));
        Assert.True(Check(Probation, "B1", "B2", "B3", "H1").IsValid);
        Assert.Equal(["R9"], Broken(Check(Probation, "B1", "B2", "H1", "H2")));
    }

    [Fact]
    public void Wrong_schedule_names_every_rule_it_breaks()
    {
        Add("BAD", difficulty: 5, pre: ["PRE"], co: ["CO"], day: DayOfWeek.Sunday, seats: 0); // clashes with B1
        AddSection("BAD", "2", DayOfWeek.Friday, "12:00", "13:00");
        Add("H1", difficulty: 4, day: DayOfWeek.Friday);
        var student = With(("B1", Grade.C), ("OLD", Grade.F)); // GPA 1.0: on probation

        var check = CheckKeys(student,
            new("B1", "1"), new("BAD", "1"), new("BAD", "2"), new("H1", "1"), new("GHOST", "1"));

        Assert.Equal(["R1", "R2", "R3", "R4", "R5", "R6", "R7", "R8", "R9"], Broken(check));
    }
}
