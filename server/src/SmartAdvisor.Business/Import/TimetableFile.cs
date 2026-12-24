using System.Globalization;
using SmartAdvisor.Business.Matching;
using SmartAdvisor.Business.Models;

namespace SmartAdvisor.Business.Import;

public static class TimetableFile
{
    private static readonly Dictionary<string, DayOfWeek> Days =
        Enum.GetValues<DayOfWeek>().ToDictionary(d => d.ToString()[..3], StringComparer.OrdinalIgnoreCase);

    public static FileResult<Section> Read(byte[] content)
    {
        var table = CsvTable.Read(content, FileKind.Timetable);
        if (table.Error is not null) return new([], [], table.Kind, table.Error);

        var sections = new Dictionary<(string, string), Section>();
        var issues = new List<RowIssue>();
        foreach (var (line, cells) in table.Rows)
        {
            var code = CourseText.CleanCode(table.Cell(cells, "code"));
            var number = table.Cell(cells, "section");
            var name = table.Cell(cells, "name");
            var hoursOk = int.TryParse(table.Cell(cells, "credits"), out var hours) && hours is >= 0 and <= 12;
            var seatsText = table.Cell(cells, "seats"); // empty or no column: unknown
            var seatsOk = int.TryParse(seatsText, out var seats) && seats >= 0;
            var meetings = ReadMeetings(table.Cell(cells, "days"), table.Cell(cells, "start"), table.Cell(cells, "end"));

            var problem =
                code == "" || number == "" ? "رمز المادة أو رقم الشعبة ناقص."
                : !hoursOk ? $"ساعات المادة {code} غير صحيحة."
                : meetings is null ? $"أيام أو وقت المادة {code} شعبة {number} غير صحيح."
                : seatsText != "" && !seatsOk ? $"مقاعد المادة {code} شعبة {number} غير صحيحة."
                : null;
            if (problem is not null)
            {
                issues.Add(new(line, problem));
                continue;
            }

            var section = new Section(code, number, meetings!, seatsText == "" ? null : seats,
                NullIfEmpty(table.Cell(cells, "room")), NullIfEmpty(name), hours, NullIfEmpty(table.Cell(cells, "department")),
                Instructor: NullIfEmpty(table.Cell(cells, "instructor")), Term: NullIfEmpty(table.Cell(cells, "term")));
            if (sections.TryAdd((code, number), section)) continue;

            // A second row with another time is another lecture of the same section, so no clash is missed.
            var first = sections[(code, number)];
            var added = section.Meetings.Except(first.Meetings).ToList();
            if (added.Count == 0) issues.Add(new(line, $"المادة {code} شعبة {number} مكررة."));
            else sections[(code, number)] = first with { Meetings = [.. first.Meetings, .. added] };
        }

        return new(sections.Values.ToList(), issues, FileKind.Timetable, null);
    }

    /// <summary>Empty when all three cells are empty, such as training; null when they make no sense.</summary>
    private static List<Meeting>? ReadMeetings(string days, string start, string end)
    {
        if (days == "" && start == "" && end == "") return [];
        if (!TryTime(start, out var from) || !TryTime(end, out var to) || from >= to) return null;
        var names = CsvTable.SplitList(days);
        return names.Length > 0 && names.All(Days.ContainsKey)
            ? names.Distinct().Select(d => new Meeting(Days[d], from, to)).ToList()
            : null;
    }

    private static bool TryTime(string text, out TimeOnly time) =>
        TimeOnly.TryParseExact(text, ["HH:mm", "H:mm"], CultureInfo.InvariantCulture, DateTimeStyles.None, out time);

    private static string? NullIfEmpty(string text) => text == "" ? null : text;
}
