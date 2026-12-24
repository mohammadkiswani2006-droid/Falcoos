using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using SmartAdvisor.Business.Matching;
using SmartAdvisor.Business.Models;
using UglyToad.PdfPig;
using UglyToad.PdfPig.Content;

namespace SmartAdvisor.Business.Import;

/// <summary>
/// What was read from a study plan. The student's name and number are never read into it, so they cannot
/// reach a model, a log or the database from here.
/// </summary>
/// <param name="Lines">Oldest term first. Courses listed in the plan but not studied are left out.</param>
public record PlanDocument(
    IReadOnlyList<PlanLine> Lines, decimal? PrintedGpa, int? PrintedHours, int? PlanHours, IReadOnlyList<PlanRequirement> Requirements);

/// <param name="Error">Set when the whole file is rejected.</param>
public record PlanFileResult(PlanDocument? Plan, string? Error);

/// <summary>
/// Reads a plan. A picture goes to <see cref="PlanImage"/>. A PDF is read by where its words stand on the page, with plain code. Every course line starts from its
/// code, so it works for one or two courses in a line and for both reading directions. Text that is not part
/// of a course line, such as an instruction hidden in the file, is ignored.
/// </summary>
public static partial class PlanFile
{
    private const double SameLine = 2, WrappedLine = 12;

    public static PlanFileResult Read(byte[] content)
    {
        if (!content.AsSpan(0, Math.Min(5, content.Length)).SequenceEqual("%PDF-"u8))
            return PlanImage.IsImage(content) ? PlanImage.Read(content) : new(null, "الملف ليس PDF ولا صورة PNG أو JPG.");

        List<List<Row>> pages;
        try
        {
            using var pdf = PdfDocument.Open(content);
            pages = pdf.GetPages().Select(RowsOf).ToList();
        }
        catch (Exception)
        {
            return new(null, "تعذر فتح ملف الـ PDF. قد يكون تالفاً أو محمياً بكلمة مرور.");
        }

        if (pages.All(p => p.Count == 0))
            return new(null, "ملف الـ PDF صورة بدون نص. ارفعه كصورة PNG أو JPG.");

        var plan = Parse(pages);
        return plan.Lines.Count == 0 ? new(null, "لم نجد في الملف مواد مع علاماتها. هل هو خطة دراسية؟") : new(plan, null);
    }

    private record Word(string Text, double Left, double Right);

    /// <param name="Words">In Arabic reading order, from right to left.</param>
    private record Row(double Y, List<Word> Words)
    {
        public bool Has(string text) => Words.Any(w => w.Text.TrimEnd(':') == text);
    }

    /// <summary>A course line being read, with the part of the page that belongs to it.</summary>
    private class Cell
    {
        public required string Code;
        public required double Left, Right;
        public required int Hours;
        public required List<string> Name;
        public required string Grade, Term;
        public string? Equivalent;
    }

    private static PlanDocument Parse(List<List<Row>> pages)
    {
        var cells = new List<Cell>();
        var requirements = new List<(string Name, int Hours, List<string> Codes)>();
        decimal? gpa = null;
        int? hours = null, planHours = null;

        foreach (var rows in pages)
        {
            var inTable = false;
            List<Cell> above = [];
            var aboveY = double.MaxValue;
            foreach (var row in rows)
            {
                if (row.Has("CODE") || row.Has("المادة") && (row.Has("العلامة") || row.Has("التقدير")))
                {
                    inTable = true;
                    above = [];
                    continue;
                }
                if (row.Has("التراكمي"))
                {
                    gpa ??= row.Words.Select(w => GpaText().IsMatch(w.Text) ? decimal.Parse(w.Text, CultureInfo.InvariantCulture) : (decimal?)null)
                        .FirstOrDefault(g => g is not null);
                    hours ??= NumberAfter(row, "الساعات");
                }
                if (!inTable)
                {
                    // The student's name and number are up here: only the plan's hours are looked for.
                    planHours ??= NumberAfter(row, "الخطة");
                    continue;
                }
                if (row.Has("المتطلب"))
                {
                    var name = row.Words.Select(w => w.Text).SkipWhile(t => t != "المتطلب:").Skip(1).TakeWhile(t => t != "عدد");
                    requirements.Add((string.Join(' ', name), NumberAfter(row, "الساعات") ?? 0, []));
                    above = [];
                    continue;
                }

                var found = CellsOf(row);
                if (found.Count > 0)
                {
                    cells.AddRange(found);
                    if (requirements.Count > 0) requirements[^1].Codes.AddRange(found.Select(c => c.Code));
                    (above, aboveY) = (found, row.Y);
                }
                else if (above.Count > 0 && aboveY - row.Y <= WrappedLine)
                {
                    foreach (var word in row.Words)
                    {
                        var cell = above.FirstOrDefault(c => word.Left >= c.Left && word.Right <= c.Right);
                        if (cell is null) continue;
                        if (IsCode(word.Text)) cell.Equivalent = CourseText.CleanCode(word.Text);
                        else cell.Name.Add(word.Text);
                    }
                }
                else
                {
                    above = [];
                    // "Courses from outside the plan" ends the last requirement.
                    if (row.Words[0].Text == "المواد" && requirements.Count > 0) requirements.Add(("", 0, []));
                }
            }
        }

        requirements.RemoveAll(r => r.Name == "");
        var lines = OldestFirst(cells.Where(c => c.Grade != "" || c.Term != "").SelectMany(ToLines));
        return new(lines, gpa, hours,
            planHours ?? (requirements.Count > 0 ? requirements.Sum(r => r.Hours) : null),
            requirements.Where(r => r.Hours > 0).Select(r => new PlanRequirement(r.Name, r.Hours, r.Codes)).ToList());
    }

    internal static List<PlanLine> OldestFirst(IEnumerable<PlanLine> lines) => lines.OrderBy(l => TermOrder(l.Term)).ToList();

    private static List<Cell> CellsOf(Row row)
    {
        var codes = row.Words.Where(w => IsCode(w.Text)).ToList();
        if (codes.Count == 0) return [];
        var codeIsRight = IsCode(row.Words[0].Text);

        var cells = new List<Cell>();
        for (var i = 0; i < codes.Count; i++)
        {
            // Each course owns the page from its code up to the next code.
            var (left, right) = codeIsRight
                ? (i + 1 < codes.Count ? codes[i + 1].Right : double.MinValue, codes[i].Right)
                : (codes[i].Left, i > 0 ? codes[i - 1].Left : double.MaxValue);
            var words = row.Words.Where(w => w != codes[i] && w.Left >= left && w.Right <= right).ToList();
            if (!codeIsRight) words.Reverse(); // away from the code: name, hours, grade, term

            var hoursAt = words.FindLastIndex(w => w.Text.Length == 1 && char.IsAsciiDigit(w.Text[0]));
            if (hoursAt < 0) continue;
            var name = words.Take(hoursAt).Select(w => w.Text).ToList();
            if (!codeIsRight) name.Reverse();
            var rest = words.Skip(hoursAt + 1).Select(w => w.Text).ToList();
            cells.Add(new Cell
            {
                Code = codes[i].Text, Left = left, Right = right, Hours = words[hoursAt].Text[0] - '0', Name = name,
                Grade = string.Concat(rest.Where(t => !IsTerm(t))), Term = string.Join(' ', rest.Where(IsTerm)),
            });
        }
        return cells;
    }

    private static IEnumerable<PlanLine> ToLines(Cell cell)
    {
        var name = string.Join(' ', cell.Name.Where(n => n != "مك"));
        PlanLine Line(Grade? grade) => new(cell.Code, name, cell.Hours, grade, cell.Term, cell.Equivalent);

        var grade = cell.Grade.Replace("ـ", "").Trim('*', '$', '/', ' ');
        // "تدرس/هـ": failed before and studied again now. The F counts until the new grade comes.
        return grade == "تدرس/ه" ? [Line(Grade.F), Line(Grade.InProgress)] : [Line(ToGrade(grade))];
    }

    internal static Grade? ToGrade(string text) => text.ToUpperInvariant() switch
    {
        "A" or "A+" or "أ" or "أ+" => Grade.A,
        "A-" or "أ-" => Grade.AMinus,
        "B+" or "ب+" => Grade.BPlus,
        "B" or "ب" => Grade.B,
        "B-" or "ب-" => Grade.BMinus,
        "C+" or "ج+" => Grade.CPlus,
        "C" or "ج" => Grade.C,
        "C-" or "ج-" => Grade.CMinus,
        "D+" or "د+" => Grade.DPlus,
        "D" or "د" => Grade.D,
        "F" or "ه" => Grade.F,
        "P" or "ناجح" or "معفى" or "ه/معفى" => Grade.Passed,
        "W" or "منسحب" => Grade.Withdrawn,
        "I" or "غير مكتمل" => Grade.Incomplete,
        "تدرس" => Grade.InProgress,
        _ => null,
    };

    private static List<Row> RowsOf(Page page)
    {
        var rows = new List<Row>();
        foreach (var word in page.GetWords().OrderByDescending(w => w.Letters[0].StartBaseLine.Y))
        {
            var y = word.Letters[0].StartBaseLine.Y;
            if (rows.Count == 0 || rows[^1].Y - y > SameLine) rows.Add(new(y, []));
            rows[^1].Words.Add(new(Readable(word.Text), word.BoundingBox.Left, word.BoundingBox.Right));
        }
        foreach (var row in rows) row.Words.Sort((a, b) => b.Right.CompareTo(a.Right));
        return rows;
    }

    /// <summary>A PDF keeps Arabic letters as drawn shapes from left to right. This gives back normal text.</summary>
    private static string Readable(string text)
    {
        if (text.Any(c => char.GetUnicodeCategory(c) == UnicodeCategory.OtherLetter))
            text = new string(text.Reverse().ToArray());
        return CourseText.LatinDigits(text.Normalize(NormalizationForm.FormKC));
    }

    /// <summary>Seven characters or more and mostly digits, so a misread letter does not hide the course.</summary>
    internal static bool IsCode(string text) =>
        text.Length is >= 7 and <= 12 && text.All(char.IsAsciiLetterOrDigit) && text.Count(char.IsAsciiDigit) * 2 >= text.Length;

    private static bool IsTerm(string text) => TermText().IsMatch(text);

    private static int TermOrder(string term)
    {
        var numbers = NumberText().Matches(term).Select(m => int.Parse(m.Value)).ToList();
        if (numbers.Count == 0) return int.MaxValue;
        var part = numbers.Count > 1 ? numbers[1] : term.Contains("الأول") ? 1 : term.Contains("الثاني") ? 2 : 3;
        return numbers[0] * 10 + part;
    }

    /// <summary>The first whole number after a label, reading from right to left.</summary>
    private static int? NumberAfter(Row row, string label) =>
        row.Words.SkipWhile(w => w.Text.TrimEnd(':') != label).Skip(1)
            .Select(w => WholeNumber().IsMatch(w.Text) ? int.Parse(w.Text) : (int?)null).FirstOrDefault(n => n is not null);

    [GeneratedRegex(@"^\d\.\d{1,2}$")]
    private static partial Regex GpaText();

    [GeneratedRegex(@"^\d{1,3}$")]
    private static partial Regex WholeNumber();

    [GeneratedRegex(@"\d+")]
    private static partial Regex NumberText();

    [GeneratedRegex(@"^(20\d\d(-[1-3])?|الأول|الثاني|الصيفي)$")]
    private static partial Regex TermText();
}
