using SmartAdvisor.Business.Models;
using SmartAdvisor.Business.Services;

namespace SmartAdvisor.Tests;

public class AcademicRecordTests
{
    [Fact]
    public void Gpa_is_weighted_by_hours_and_ignores_courses_without_a_grade()
    {
        var record = new AcademicRecord([
            new("A1", 3, Grade.A), new("B1", 1, Grade.C), new("F1", 3, Grade.F),
            new("W1", 3, Grade.Withdrawn), new("I1", 3, Grade.Incomplete), new("P1", 3, Grade.InProgress),
        ]);

        Assert.Equal(2.0m, record.Gpa); // (12 + 2 + 0) / 7
        Assert.Equal(4, record.CompletedHours);
        Assert.True(record.IsInProgress("P1"));
    }

    [Fact]
    public void Repeated_course_counts_once_with_its_last_grade()
    {
        var record = new AcademicRecord([new("X", 3, Grade.B), new("x", 3, Grade.D)]);
        Assert.Equal(1.0m, record.Gpa);
        Assert.Equal(3, record.CompletedHours);
    }

    [Fact]
    public void Failed_course_being_retaken_still_counts_as_F()
    {
        var record = new AcademicRecord([new("X", 3, Grade.F), new("X", 3, Grade.InProgress), new("Y", 3, Grade.B)]);
        Assert.Equal(1.5m, record.Gpa);
        Assert.True(record.IsInProgress("X"));
    }

    // Grades and hours copied from the received plans. The expected numbers are printed on them.
    [Theory]
    [InlineData("s1001", 2.87, 50, "a:3:B b:1:A- c:3:B+ d:3:B e:3:B- f:3:C g:3:B h:1:A i:3:C+ j:3:F k:3:B l:3:A j:3:C m:3:C+ n:3:B+ o:3:W p:3:A- q:3:C r:3:B- s:3:B")]
    [InlineData("s1002", 3.45, 79, "a:3:A b:1:A c:3:A- d:3:B+ e:3:A- f:3:B+ g:3:A- h:1:A i:3:B+ j:3:B k:3:A- l:3:A- m:3:B+ n:1:A o:3:A- p:3:A q:3:A- r:1:A s:3:B t:3:B+ u:3:B v:3:B w:3:A- x:3:B+ y:3:A z:3:B aa:3:B- bb:3:B+ cc:3:B")]
    [InlineData("s1003", 1.45, 29, "a:3:C b:1:B- c:3:C d:3:C- e:3:D+ f:3:D g:1:C+ h:3:F i:3:B j:3:D+ k:3:F l:3:B- m:3:F n:3:C-")]
    [InlineData("report-sample", 2.83, 110, "u1:3:B+ u2:3:A u3:3:B u4:2:A- u5:2:NOW u6:2:C+ v1:3:A v2:3:B- v3:3:A f1:3:B f2:3:C+ f3:3:B+ f4:1:A f5:3:C f6:3:B f7:3:C+ f8:2:A- m1:3:B m2:1:A- m3:3:C+ m4:3:B+ m5:1:A m6:3:C m7:3:B- m8:3:C+ m9:3:B m10:3:D+ m11:1:B m12:3:A m13:3:B+ m14:3:C- m15:3:D m16:3:B m17:3:NOW m18:3:F m18:3:NOW m19:1:NOW m20:3:NOW m25:3:B m26:1:A m27:3:C+ m28:3:B- m29:2:A- m30:1:B+ e1:3:A- e2:3:B+ e3:3:NOW r1:0:P r2:0:P r3:3:P r4:3:P")]
    public void Received_plans_match_their_printed_gpa_and_hours(string plan, double gpa, int hours, string lines)
    {
        var record = new AcademicRecord(lines.Split(' ').Select(line =>
        {
            var parts = line.Split(':');
            return new CourseAttempt(parts[0], int.Parse(parts[1]), Read(parts[2]));
        }));

        Assert.True(record.Gpa == (decimal)gpa && record.CompletedHours == hours,
            $"{plan}: {record.Gpa} and {record.CompletedHours}");
    }

    private static Grade Read(string text) => text switch
    {
        "NOW" => Grade.InProgress,
        "W" => Grade.Withdrawn,
        "P" => Grade.Passed,
        _ => Enum.Parse<Grade>(text.Replace("+", "Plus").Replace("-", "Minus")),
    };

    [Fact]
    public void Withdrawing_from_a_repeat_keeps_the_earlier_pass()
    {
        var record = new AcademicRecord([new("X", 3, Grade.D), new("X", 3, Grade.Withdrawn)]);
        Assert.True(record.HasPassed("X"));
    }

    [Fact]
    public void Student_with_no_grades_has_no_gpa()
    {
        Assert.Null(new AcademicRecord([]).Gpa);
    }
}
