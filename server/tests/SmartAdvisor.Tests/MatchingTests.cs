using SmartAdvisor.Business.Matching;
using SmartAdvisor.Business.Models;
using SmartAdvisor.Business.Rules;
using SmartAdvisor.Business.Services;

namespace SmartAdvisor.Tests;

public class MatchingTests
{
    private static PlanLine Line(string code, string name, Grade grade = Grade.B, string term = "2024-1",
        string? equivalent = null, int hours = 3) => new(code, name, hours, grade, term, equivalent);

    [Theory]
    [InlineData("البرمجة الكينونية (1)", "برمجة كينونيه ١")]
    [InlineData("الإنذار", "الانذار")]
    [InlineData("مادة", "ماده")]
    [InlineData("تراكيب", "ترا\u06A9\u06CCب")] // Persian letter shapes from some PDF fonts
    public void Names_match_however_they_are_written(string a, string b) =>
        Assert.Equal(CourseText.NameKey(a), CourseText.NameKey(b));

    [Fact]
    public void Similar_course_names_stay_different() =>
        Assert.NotEqual(CourseText.NameKey("برمجة كينونية 1"), CourseText.NameKey("برمجة كينونية 2"));

    [Theory]
    [InlineData("191OO11100", 0)]    // O for 0
    [InlineData("1E10011100", 0)]    // e for 9
    [InlineData("LEIOOIIIOO", null)] // nothing certain is left
    [InlineData("1EZ0O111S0", 0)]    // any letter, several times
    [InlineData("191001110", 1)]     // one digit lost
    [InlineData("19100111000", 1)]   // one digit added
    [InlineData("1910011700", 1)]    // one digit wrong
    [InlineData("1E10011700", 1)]    // a letter and a wrong digit
    [InlineData("1910011777", 3)]
    public void Code_distance(string printed, int? distance) =>
        Assert.Equal(distance, CourseText.CodeDistance(printed, "1910011100"));

    [Theory]
    [InlineData("1e1ZO11z5o", "تراكيب البيانات")]
    [InlineData("1e1ZO11z5o", "")]
    [InlineData("4910081250", "")]
    [InlineData("####", "تراكيب البيانات")]
    public void Any_misread_character_still_leads_to_the_right_suggestion(string code, string name)
    {
        var match = PlanMatcher.Match([Line(code, name)], RealFiles.MainTerm());
        Assert.Contains("1910011250", Assert.Single(match.Questions).Options.Select(o => o.Value));
    }

    [Fact]
    public void Arabic_digits_need_no_question()
    {
        var match = PlanMatcher.Match([Line("٧٧٠٣٠٣١٠٠٣", "مقدمة في البرمجة")], RealFiles.Report());
        Assert.Equal("7703031003", Assert.Single(match.Attempts).CourseCode);
    }

    [Fact]
    public void Equivalent_codes_printed_twice_count_once_in_either_order()
    {
        var plan = Line("7703031002", "الرياضيات المتقطعة", Grade.CPlus, equivalent: "8810042001");
        var outside = Line("8810042001", "رياضيات متقطعة", Grade.CPlus, equivalent: "7703031002");

        foreach (var lines in new[] { new[] { plan, outside }, [outside, plan] })
        {
            var match = PlanMatcher.Match(lines, RealFiles.Report());
            Assert.Equal("7703031002", Assert.Single(match.Attempts).CourseCode);
            Assert.Single(match.Notes);
        }
    }

    [Fact]
    public void Only_the_old_code_still_counts_as_the_plan_course()
    {
        var match = PlanMatcher.Match([Line("8810042001", "رياضيات متقطعة", equivalent: "7703031002")], RealFiles.Report());
        Assert.Equal("7703031002", Assert.Single(match.Attempts).CourseCode);
    }

    [Fact]
    public void Equivalent_codes_in_two_terms_are_a_repeat()
    {
        var match = PlanMatcher.Match([
            Line("8810042001", "رياضيات متقطعة", Grade.F, "2022-1", "7703031002"),
            Line("7703031002", "الرياضيات المتقطعة", Grade.C, "2022-2", "8810042001"),
        ], RealFiles.Report());

        Assert.Equal(2, match.Attempts.Count);
        Assert.Equal(2.0m, new AcademicRecord(match.Attempts).Gpa);
    }

    [Fact]
    public void Equivalent_codes_with_different_grades_become_a_question()
    {
        PlanLine[] lines =
        [
            Line("7703031002", "الرياضيات المتقطعة", Grade.C, equivalent: "8810042001"),
            Line("8810042001", "رياضيات متقطعة", Grade.A, equivalent: "7703031002"),
        ];
        var match = PlanMatcher.Match(lines, RealFiles.Report());
        Assert.False(match.IsReady);
        Assert.Empty(match.Attempts);

        var question = Assert.Single(match.Questions);
        var answered = PlanMatcher.Match(lines, RealFiles.Report(), new Dictionary<string, string> { [question.Id] = "1" });
        Assert.Equal(new CourseAttempt("7703031002", 3, Grade.A), Assert.Single(answered.Attempts));
    }

    [Fact]
    public void Misread_code_is_asked_about_and_never_fixed_silently()
    {
        PlanLine[] lines = [Line("191OO1125O", "تراكيب البيانات"), Line("1910011100", "مقدمة في البرمجة")];
        var match = PlanMatcher.Match(lines, RealFiles.MainTerm());

        Assert.Empty(match.Attempts); // the certain line waits too
        var question = Assert.Single(match.Questions);
        Assert.Equal("1910011250", question.Options[0].Value);

        var answered = PlanMatcher.Match(lines, RealFiles.MainTerm(), new Dictionary<string, string> { [question.Id] = "1910011250" });
        Assert.Equal(["1910011250", "1910011100"], answered.Attempts.Select(a => a.CourseCode));
    }

    [Theory]
    [InlineData("191OO1125O", "تراكيب البيانات", "الحرف O مكان الرقم 0. هل تقصد 1910011250؟")]
    [InlineData("191OO1125O", "", "الحرف O مكان الرقم 0. هل تقصد 1910011250؟")]
    [InlineData("1e1OO1125O", "تراكيب البيانات", "الحرف E مكان الرقم 9، والحرف O مكان الرقم 0. هل تقصد 1910011250؟")]
    [InlineData("191OO1175O", "تراكيب البيانات", "الحرف O مكان الرقم 0، وفيه 7 مكان 2. هل تقصد 1910011250؟")]
    [InlineData("1910011257", "تراكيب البيانات", "فيه 7 مكان 0. هل تقصد 1910011250؟")]
    [InlineData("191001150", "تراكيب البيانات", "ناقصه الرقم 2. هل تقصد 1910011250؟")]
    [InlineData("19100112750", "تراكيب البيانات", "فيه خانة زائدة (7). هل تقصد 1910011250؟")]
    [InlineData("1910012150", "تراكيب البيانات", "فيه الرقمان 2 و1 بترتيب معكوس. هل تقصد 1910011250؟")]
    [InlineData("4910081250", "تراكيب البيانات", "غير موجود في الكتالوج. هل تقصد إحدى هذه المواد؟")] // too different to say more
    [InlineData("###", "تراكيب البيانات", "غير مقروء. أي مادة تقصد؟")]
    public void A_misread_code_question_says_what_is_wrong(string code, string name, string expected)
    {
        var question = Assert.Single(PlanMatcher.Match([Line(code, name)], RealFiles.MainTerm()).Questions);
        Assert.EndsWith(expected, question.Message);
        Assert.Equal("1910011250", question.Options[0].Value);
    }

    [Theory]
    [InlineData("8+", "B+")]
    [InlineData("13", "B")]
    [InlineData("4-", "A-")]
    [InlineData("X", null)]
    public void An_unreadable_grade_is_asked_about_with_the_likely_one_first(string raw, string? likely)
    {
        PlanLine[] lines = [Line("1910011250", "تراكيب البيانات") with { Grade = null, RawGrade = raw }];
        var question = Assert.Single(PlanMatcher.Match(lines, RealFiles.MainTerm()).Questions);
        Assert.Contains($"\"{raw}\"", question.Message);
        Assert.Equal(likely is null ? "ناجح أو معفى" : $"نعم، {likely}", question.Options[0].Label);
    }

    [Fact]
    public void Hours_that_differ_from_the_catalog_are_asked_about()
    {
        var question = Assert.Single(PlanMatcher.Match([new("1910011250", "تراكيب البيانات", 8, Grade.B, "2024-1")], RealFiles.MainTerm()).Questions);
        Assert.Equal(("3", true), (question.Options[0].Value, question.Options.Any(o => o.Value == "8")));
    }

    [Fact]
    public void A_misread_term_is_asked_about_and_puts_the_attempts_in_order()
    {
        // Read as the newest one, but the student says that it is the oldest: the other grade counts.
        PlanLine[] lines =
        [
            new("1910011250", "تراكيب البيانات", 3, Grade.B, "2024-1"),
            new("1910011250", "تراكيب البيانات", 3, Grade.F, "2O25-1"),
            new("1910011100", "مقدمة في البرمجة", 3, Grade.A, "2023-1"),
        ];
        var question = Assert.Single(PlanMatcher.Match(lines, RealFiles.MainTerm()).Questions);
        Assert.Equal(["2025-1", "2024-1", "2023-1"], question.Options.Select(o => o.Value));
        var match = PlanMatcher.Match(lines, RealFiles.MainTerm(), new Dictionary<string, string> { [question.Id] = "2023-1" });
        Assert.Equal(Grade.B, match.Attempts.Last(a => a.CourseCode == "1910011250").Grade);
    }

    [Fact]
    public void One_course_under_two_codes_in_one_term_counts_once_with_the_grade_the_student_chooses()
    {
        PlanLine[] lines =
        [
            new("1910011250", "تراكيب البيانات", 3, Grade.B, "2024-1"),
            new("1910011777", "تراكيب البيانات", 3, Grade.AMinus, "2024-1"),
        ];
        var answers = new Dictionary<string, string>();
        var code = Assert.Single(PlanMatcher.Match(lines, RealFiles.MainTerm(), answers).Questions);
        answers[code.Id] = "1910011250";

        var which = Assert.Single(PlanMatcher.Match(lines, RealFiles.MainTerm(), answers).Questions);
        Assert.Contains("A-", which.Options[1].Label);
        answers[which.Id] = "1";

        var match = PlanMatcher.Match(lines, RealFiles.MainTerm(), answers);
        Assert.Equal(new CourseAttempt("1910011250", 3, Grade.AMinus), Assert.Single(match.Attempts));
    }

    [Fact]
    public void Real_code_with_another_courses_name_is_asked_about()
    {
        // One digit away: ...101 is the lab of ...100.
        var match = PlanMatcher.Match([Line("1910011101", "مقدمة في البرمجة")], RealFiles.MainTerm());
        Assert.Equal(["1910011101", "1910011100"], Assert.Single(match.Questions).Options.Take(2).Select(o => o.Value));
    }

    [Fact]
    public void Answer_that_was_not_offered_is_ignored()
    {
        var match = PlanMatcher.Match([Line("191OO1125O", "تراكيب البيانات")], RealFiles.MainTerm(),
            new Dictionary<string, string> { ["line-0"] = "1910011491" });
        Assert.False(match.IsReady);
    }

    [Fact]
    public void Same_code_twice_is_a_repeat()
    {
        var match = PlanMatcher.Match([
            Line("110101102", "التفاضل والتكامل 2", Grade.F, "2024-2"),
            Line("110101102", "التفاضل والتكامل 2", Grade.C, "2025-1"),
        ], RealFiles.MainTerm());
        Assert.Equal(2, match.Attempts.Count);
        Assert.Equal(3, new AcademicRecord(match.Attempts).CompletedHours);
    }

    // Both pages of report-sample/plan-report.pdf: code:hours:grade, then the term and the equivalent code.
    private const string WholeReport = """
        7701011101:3:BPlus 7701011102:3:A 7701011103:3:B 7701011104:2:AMinus 7701011105:2:InProgress 7701011106:2:CPlus
        7702021201:3:A 7702021202:3:BMinus 7702021203:3:A 7703031001:3:B 7703031002:3:CPlus:t1:8810042001 7703031003:3:BPlus
        7703031004:1:A 7703031005:3:C 7703031006:3:B 7703031007:3:CPlus 7703031008:2:AMinus 7704041101:3:B 7704041102:1:AMinus
        7704041103:3:CPlus 7704041104:3:BPlus 7704041105:1:A 7704041106:3:C 7704041107:3:BMinus 7704041108:3:CPlus 7704041109:3:B
        7704041110:3:DPlus 7704041111:1:B 7704041112:3:A 7704041113:3:BPlus:t2:8810042113 7704041114:3:CMinus 7704041115:3:D
        7704041116:3:B 7704041117:3:InProgress 7704041118:3:F 7704041118:3:InProgress 7704041119:1:InProgress 7704041120:3:InProgress
        7704041125:3:B 7704041126:1:A 7704041127:3:CPlus 7704041128:3:BMinus 7704041129:2:AMinus 7704041130:1:BPlus
        7705051201:3:AMinus:t3:8810031201 7705051202:3:BPlus 7705051203:3:InProgress
        1101096:0:Passed 1102096:0:Passed 7706061098:3:Passed 7706061099:3:Passed:t0:8810061099
        8810061099:3:Passed:t0:7706061099 8810042001:3:CPlus:t1:7703031002 8810042113:3:BPlus:t2:7704041113 8810031201:3:AMinus:t3:7705051201
        """;

    [Fact]
    public void Whole_report_with_its_outside_page_gives_the_printed_result()
    {
        var term = RealFiles.Report();
        var lines = WholeReport.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries).Select(text =>
        {
            var p = text.Split(':');
            return new PlanLine(p[0], term.FindCourse(p[0])?.Name ?? "", int.Parse(p[1]), Enum.Parse<Grade>(p[2]),
                p.ElementAtOrDefault(3) ?? "", p.ElementAtOrDefault(4));
        }).ToList();

        var match = PlanMatcher.Match(lines, term);
        Assert.Equal(4, match.Notes.Count);
        Assert.Equal(4, match.Questions.Count); // the remedial courses are not in the catalog

        // The student confirms that they are printed on the plan as they are.
        var answers = match.Questions.ToDictionary(q => q.Id, q => q.Options[^1].Value);
        var record = new AcademicRecord(PlanMatcher.Match(lines, term, answers).Attempts);
        Assert.Equal((2.83m, 110), (record.Gpa!.Value, record.CompletedHours));
    }

    [Fact]
    public void Course_offered_under_another_code_needs_confirmation_then_works()
    {
        const string project = "7704041121", offered = "7708880499";
        var term = RealFiles.Report();
        var student = new StudentRecord([new("7704041119", 1, Grade.B), new("OLD", 119, Grade.B)], PlanHours: 132);
        var validator = new ScheduleValidator(new RegistrationPolicy());
        SectionKey[] schedule = [new(project, "1"), new("7704041122", "1"), new("7704041123", "1"), new("7704041124", "2")];

        var before = validator.Check(term, student, schedule).Violations.Single(v => v.Rule.Code == "R6");
        Assert.Contains(offered, before.Message);

        var candidate = Assert.Single(term.SameNameOfferings(term.FindCourse(project)!));
        Assert.Equal((offered, 3), (candidate.Code, candidate.CreditHours));

        var after = validator.Check(term.WithConfirmedOffering(project, offered), student, schedule);
        Assert.True(after.IsValid);
        Assert.Equal(12, after.TotalHours);
        Assert.Throws<ArgumentException>(() => term.WithConfirmedOffering(project, "7704041122"));
    }

    [Fact]
    public void Main_timetable_has_the_same_name_in_another_department()
    {
        var term = RealFiles.MainTerm();
        var candidate = Assert.Single(term.SameNameOfferings(term.FindCourse("110101152")!));
        Assert.Equal("2010042101", candidate.Code);
        Assert.NotNull(candidate.Department);
    }

    [Theory]
    [InlineData("1910011490", "2010031496", 1, 3)]
    [InlineData("1910011491", "2010031499", 2, 3)]
    public void Graduation_projects_under_another_code_flag_credit_difference(
        string planCode, string offeredCode, int catalogHours, int timetableHours)
    {
        var term = RealFiles.MainTerm();
        var course = term.FindCourse(planCode)!;
        var candidate = Assert.Single(term.SameNameOfferings(course));
        Assert.Equal((offeredCode, catalogHours, timetableHours), (candidate.Code, course.CreditHours, candidate.CreditHours));

        var check = new ScheduleValidator(new RegistrationPolicy())
            .Check(term, new StudentRecord([]), [new(planCode, "1")]);
        var r6 = check.Violations.Single(v => v.Rule.Code == "R6");
        Assert.Contains($"{offeredCode} ({timetableHours} ساعات بدل {catalogHours})", r6.Message);
    }

    [Theory]
    [InlineData("A-", Grade.AMinus)]
    [InlineData("-A", Grade.AMinus)]
    [InlineData("+B", Grade.BPlus)]
    [InlineData("أ-", Grade.AMinus)]
    [InlineData("أ+", Grade.A)]
    [InlineData("A+", Grade.A)]
    [InlineData("ب+", Grade.BPlus)]
    [InlineData("ج", Grade.C)]
    [InlineData("تدرس", Grade.InProgress)]
    [InlineData("ناجح", Grade.Passed)]
    [InlineData("/معفى $$", Grade.Passed)]
    [InlineData("هـ/معفى $$", Grade.Passed)]
    [InlineData("معفى***", Grade.Passed)]
    public void GradeText_parses_english_arabic_and_ocr_grades(string raw, Grade expected) =>
        Assert.Equal([expected], GradeText.Parse(raw));

    [Fact]
    public void GradeText_parses_retake_in_progress_and_rejects_unreadable()
    {
        Assert.Equal([Grade.F, Grade.InProgress], GradeText.Parse("تدرس/هـ"));
        Assert.Empty(GradeText.Parse(""));
        Assert.Empty(GradeText.Parse("???"));
        Assert.Empty(GradeText.Parse("X+"));
    }
}
