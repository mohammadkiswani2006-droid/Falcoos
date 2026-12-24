using System.Text.RegularExpressions;
using SmartAdvisor.Business.Matching;
using SmartAdvisor.Business.Models;

namespace SmartAdvisor.Business.Import;

public static partial class CatalogFile
{
    public static FileResult<Course> Read(byte[] content)
    {
        var table = CsvTable.Read(content, FileKind.Catalog);
        if (table.Error is not null) return new([], [], table.Kind, table.Error);

        var courses = new Dictionary<string, (int Line, Course Course)>();
        var issues = new List<RowIssue>();
        foreach (var (line, cells) in table.Rows)
        {
            var code = CourseText.CleanCode(table.Cell(cells, "code"));
            var name = table.Cell(cells, "name");
            var hoursOk = int.TryParse(table.Cell(cells, "credits"), out var hours) && hours is >= 0 and <= 12;
            var difficultyOk = int.TryParse(table.Cell(cells, "difficulty"), out var difficulty) && difficulty is >= 1 and <= 5;

            var problem =
                code == "" || name == "" ? "رمز المادة أو اسمها ناقص."
                : !hoursOk ? $"ساعات المادة {code} غير صحيحة."
                : !difficultyOk ? $"صعوبة المادة {code} يجب أن تكون من 1 إلى 5."
                : courses.ContainsKey(code) ? $"رمز المادة {code} مكرر."
                : null;
            if (problem is not null)
            {
                issues.Add(new(line, problem));
                continue;
            }

            // "90CH" means 90 completed hours, not a course.
            var needs = CsvTable.SplitList(table.Cell(cells, "prerequisites")).Select(CourseText.CleanCode).ToList();
            var hourRules = needs.Where(n => HoursRule().IsMatch(n)).ToList();
            var notes = table.Cell(cells, "notes");
            courses.Add(code, (line, new Course(code, name, hours, difficulty,
                needs.Except(hourRules).ToList(),
                CsvTable.SplitList(table.Cell(cells, "corequisites")).Select(CourseText.CleanCode).ToList(),
                hourRules.Count == 0 ? null : hourRules.Max(r => int.Parse(r[..^2])),
                notes == "" ? null : notes)));
        }

        // The course is kept: a prerequisite we cannot find stays unmet, which is the safe side.
        foreach (var (line, course) in courses.Values)
        foreach (var unknown in course.Prerequisites.Concat(course.Corequisites).Where(p => !courses.ContainsKey(p)))
            issues.Add(new(line, $"المادة {course.Code} تعتمد على {unknown} وهي غير موجودة في الكتالوج."));

        return new(courses.Values.Select(c => c.Course).ToList(), issues.OrderBy(i => i.Row).ToList(), FileKind.Catalog, null);
    }

    [GeneratedRegex(@"^\d{1,3}CH$")]
    private static partial Regex HoursRule();
}
