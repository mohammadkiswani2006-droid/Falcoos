using System.Text;
using SmartAdvisor.Business.Import;

namespace SmartAdvisor.Tests;

public class ImportTests
{
    private const string TimetableHeader = "code,name,credits,section,days,start,end\n";

    private static byte[] Csv(string text) => Encoding.UTF8.GetBytes(text);

    [Theory]
    [InlineData("catalog.csv", 42)]
    [InlineData("report-sample/catalog.csv", 61)]
    public void Received_catalogs_load_without_issues(string path, int count)
    {
        var file = CatalogFile.Read(RealFiles.Bytes(path));
        Assert.Null(file.Error);
        Assert.Empty(file.Issues);
        Assert.Equal(count, file.Items.Count);
    }

    [Theory]
    [InlineData("timetable_2026-2.csv", 283, 16)]
    [InlineData("report-sample/timetable.csv", 11, 2)]
    public void Received_timetables_load_and_keep_sections_without_a_time(string path, int count, int withoutTime)
    {
        var file = TimetableFile.Read(RealFiles.Bytes(path));
        Assert.Null(file.Error);
        Assert.Empty(file.Issues);
        Assert.Equal(count, file.Items.Count);
        Assert.Equal(withoutTime, file.Items.Count(s => s.Meetings.Count == 0));
    }

    [Fact]
    public void Seats_zero_is_full_and_empty_is_unknown()
    {
        var term = RealFiles.Report();
        Assert.Equal(0, term.SectionsOf("7705051206").Single().FreeSeats);
        Assert.Null(term.SectionsOf("7705051205").Single().FreeSeats);
    }

    [Fact]
    public void Ninety_CH_is_an_hours_rule_not_a_course()
    {
        var training = RealFiles.MainTerm().FindCourse("1910011480")!;
        Assert.Equal(90, training.RequiredHours);
        Assert.Empty(training.Prerequisites);
    }

    [Fact]
    public void File_in_the_wrong_place_is_rejected_and_recognised()
    {
        var asTimetable = TimetableFile.Read(RealFiles.Bytes("catalog.csv"));
        Assert.False(asTimetable.IsAccepted);
        Assert.Equal(FileKind.Catalog, asTimetable.ActualKind);
        Assert.Empty(asTimetable.Items);

        var asCatalog = CatalogFile.Read(RealFiles.Bytes("timetable_2026-2.csv"));
        Assert.False(asCatalog.IsAccepted);
        Assert.Equal(FileKind.Timetable, asCatalog.ActualKind);
    }

    [Fact]
    public void Missing_column_is_named()
    {
        var file = TimetableFile.Read(Csv("code,name,credits,section,days,end\nA,A,3,1,Sun,09:00\n"));
        Assert.Contains("start", file.Error);
    }

    [Fact]
    public void Files_that_are_not_csv_are_rejected()
    {
        Assert.False(CatalogFile.Read([]).IsAccepted);
        Assert.False(CatalogFile.Read(RealFiles.Bytes("plans/s1001-plan.pdf")).IsAccepted);
        Assert.False(CatalogFile.Read(RealFiles.Bytes("plans/s1003-plan.png")).IsAccepted);
    }

    [Fact]
    public void Bad_rows_are_reported_and_left_out_while_the_rest_loads()
    {
        var file = TimetableFile.Read(Csv(TimetableHeader +
            "A,\"Name, with comma\",3,1,Sun|Tue,08:00,09:00\n" +
            "B,B,3,1,Sun,10:00,09:00\n" +
            "C,C,3,1,Someday,08:00,09:00\n" +
            "D,D,3,1,Sun,08:00,\n" +
            "A,\"Name, with comma\",3,1,Sun|Tue,08:00,09:00\n"));

        Assert.Equal("Name, with comma", Assert.Single(file.Items).Name);
        Assert.Equal([3, 4, 5, 6], file.Issues.Select(i => i.Row));
    }

    [Fact]
    public void Second_row_with_another_time_is_another_lecture_of_the_section()
    {
        var file = TimetableFile.Read(Csv(TimetableHeader + "A,A,3,1,Sun,08:00,09:00\nA,A,3,1,Mon,10:00,11:00\n"));
        Assert.Equal(2, Assert.Single(file.Items).Meetings.Count);
        Assert.Empty(file.Issues);
    }

    [Fact]
    public void Catalog_notes_are_kept_and_placement_exam_note_is_shown_without_bypassing_R1()
    {
        var term = RealFiles.MainTerm();
        var arabic = term.FindCourse("121601101")!;
        Assert.Contains("امتحان المستوى", arabic.Notes);

        var check = new SmartAdvisor.Business.Rules.ScheduleValidator(new SmartAdvisor.Business.Rules.RegistrationPolicy())
            .Check(term, new SmartAdvisor.Business.Models.StudentRecord([]), [new("121601101", "1")]);
        var r1 = check.Violations.Single(v => v.Rule.Code == "R1");
        Assert.Contains("امتحان المستوى", r1.Message);
    }
}
