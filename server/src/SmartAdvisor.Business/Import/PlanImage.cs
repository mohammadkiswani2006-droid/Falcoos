using System.Globalization;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using SmartAdvisor.Business.Matching;
using SmartAdvisor.Business.Models;
using Tesseract;

namespace SmartAdvisor.Business.Import;

/// <summary>
/// Reads a photo or scan of a plan on this computer: the picture is never sent anywhere. It reads codes, hours,
/// grades and terms. Arabic names are not read, so the catalog gives the name and the student checks it.
/// </summary>
internal static partial class PlanImage
{
    private const int UsualWidth = 1250, MaxSide = 12_000, Dark = 185, White = 255, Margin = 20;
    private const float Sure = 0.8f, SureOfCode = 0.6f;
    private const string NoTable = "لم نجد في الصورة جدول مواد واضحاً. جرب صورة أوضح ومستقيمة، أو ملف PDF.";

    private record Word(string Text, float Confidence, Rect Box);

    public static bool IsImage(byte[] content) =>
        content.AsSpan().StartsWith(new byte[] { 0x89, 0x50, 0x4E, 0x47 }) || content.AsSpan().StartsWith(new byte[] { 0xFF, 0xD8, 0xFF });

    public static PlanFileResult Read(byte[] content)
    {
        try
        {
            using var picture = Pix.LoadFromMemory(content);
            if (Math.Max(picture.Width, picture.Height) > MaxSide) return new(null, "الصورة كبيرة جداً. جرب صورة أصغر.");
            using var page = Prepare(picture);
            using var engine = new TesseractEngine(Path.Combine(AppContext.BaseDirectory, "tessdata"), "eng", EngineMode.LstmOnly);
            var words = Words(engine, page);

            var codes = words.Where(w => PlanFile.IsCode(w.Text) && w.Confidence >= SureOfCode).OrderBy(w => w.Box.Y1).ToList();
            if (codes.Count == 0) return new(null, NoTable);

            var lines = codes.Select(c => ReadLine(engine, page, words, c)).OfType<PlanLine>().ToList();
            // A line that is lost must not pass quietly.
            if (lines.Count < codes.Count) return new(null, NoTable);

            var (top, bottom) = (codes[0].Box.Y1, codes[^1].Box.Y2);
            var after = words.Where(w => w.Box.Y1 > bottom && w.Confidence >= Sure).ToList();
            var gpa = Only(after.Where(w => GpaText().IsMatch(w.Text)));
            return new(new PlanDocument(PlanFile.OldestFirst(lines),
                gpa is null ? null : decimal.Parse(gpa, CultureInfo.InvariantCulture),
                ToNumber(Only(after.Where(w => HoursText().IsMatch(w.Text)))),
                // Above the table only the plan's hours are taken, never the name or the number.
                ToNumber(Only(words.Where(w => w.Box.Y2 < top && w.Confidence >= Sure && PlanHoursText().IsMatch(w.Text)))),
                []), null);
        }
        catch (Exception e) when (e is IOException or TesseractException or InvalidOperationException or ArgumentException)
        {
            return new(null, "تعذرت قراءة الصورة. جرب صورة أخرى أو ملف PDF.");
        }
    }

    private static Pix Prepare(Pix picture)
    {
        using var gray = picture.Depth == 32 ? picture.ConvertRGBToGray() : picture.Clone();
        var scale = picture.Width is < 1000 or > 1800 ? (float)UsualWidth / picture.Width : 1;
        using var sized = scale == 1 ? gray.Clone() : gray.Scale(scale, scale);
        return sized.Deskew(); // the table lines must stand straight
    }

    private static List<Word> Words(TesseractEngine engine, Pix page)
    {
        using var read = engine.Process(page, PageSegMode.SparseText);
        using var item = read.GetIterator();
        var words = new List<Word>();
        item.Begin();
        do
        {
            if (item.TryGetBoundingBox(PageIteratorLevel.Word, out var box) && item.GetText(PageIteratorLevel.Word)?.Trim() is { Length: > 0 } text)
                words.Add(new(text, item.GetConfidence(PageIteratorLevel.Word) / 100, box));
        } while (item.Next(PageIteratorLevel.Word));
        return words;
    }

    /// <summary>The cells after the code are: name, hours, grade, term.</summary>
    private static PlanLine? ReadLine(TesseractEngine engine, Pix page, List<Word> words, Word code)
    {
        var borders = Borders(page, code.Box);
        var at = borders.FindIndex(b => b > code.Box.X2);
        if (at < 0 || at + 4 >= borders.Count) return null;

        var term = words.FirstOrDefault(w => TermText().IsMatch(w.Text) && w.Confidence >= Sure
            && w.Box.X1 > borders[at + 3] && w.Box.X2 < borders[at + 4] && w.Box.Y1 < code.Box.Y2 && w.Box.Y2 > code.Box.Y1);
        if (term is null) return null;

        // One letter is easy to misread, so each cell is read at two sizes. If they differ, the student is asked.
        string? Cell(int cell)
        {
            using var part = Clean(page, borders[at + cell - 1] + 5, code.Box.Y1 - 5, borders[at + cell] - 4, code.Box.Y2 + 5);
            using var large = part.Scale(2, 2);
            var text = ReadCell(engine, part);
            return text == ReadCell(engine, large) ? text : null;
        }

        return new(code.Text, "", Cell(2) is { Length: 1 } hours && char.IsAsciiDigit(hours[0]) ? hours[0] - '0' : PlanLine.UnreadHours,
            GradeText.Parse(Cell(3)) is [var grade] ? grade : null, term.Text,
            RawGrade: GradeText.Meant(Cell(3)) is null ? null : Cell(3).Trim());
    }

    private static string ReadCell(TesseractEngine engine, Pix cell)
    {
        using var read = engine.Process(cell, PageSegMode.SingleLine);
        var text = read.GetText().Trim().ToUpperInvariant();
        return text.Length == 2 && text[0] == text[1] ? text[..1] : text; // a wide letter such as W can be seen twice
    }

    /// <summary>A copy of one cell without the dots and grey of a scan, on a white margin.</summary>
    private static Pix Clean(Pix page, int left, int top, int right, int bottom)
    {
        var from = page.GetData();
        var cell = Pix.Create(right - left + 2 * Margin, bottom - top + 2 * Margin, 8);
        var to = cell.GetData();
        Span<byte> near = stackalloc byte[9];
        for (var y = 0; y < cell.Height; y++)
        for (var x = 0; x < cell.Width; x++)
        {
            byte value = White;
            var (px, py) = (left + x - Margin, top + y - Margin);
            if (px >= left && px < right && py >= top && py < bottom)
            {
                for (var i = 0; i < 9; i++)
                    near[i] = Pixel(from, Math.Clamp(px + i % 3 - 1, 0, page.Width - 1), Math.Clamp(py + i / 3 - 1, 0, page.Height - 1));
                near.Sort();
                value = near[4] > 200 ? (byte)White : near[4];
            }
            Marshal.WriteByte(to.Data, y * to.WordsPerLine * 4 + (x ^ 3), value);
        }
        return cell;
    }

    /// <summary>Leptonica keeps four pixels in each 32-bit word, the first one in the highest byte.</summary>
    private static byte Pixel(PixData data, int x, int y) => Marshal.ReadByte(data.Data, y * data.WordsPerLine * 4 + (x ^ 3));

    /// <summary>The vertical table lines next to one course line.</summary>
    private static List<int> Borders(Pix page, Rect code)
    {
        var (top, bottom) = (Math.Max(0, code.Y1 - 6), Math.Min(page.Height - 1, code.Y2 + 6));
        var data = page.GetData();
        bool IsDark(int x, int y) => Pixel(data, x, y) < Dark;

        var borders = new List<int>();
        for (var x = 0; x + 2 < page.Width; x++)
        {
            var dark = 0;
            for (var y = top; y <= bottom; y++) if (IsDark(x, y) || IsDark(x + 1, y) || IsDark(x + 2, y)) dark++; // it may lean a little
            if (dark < (bottom - top + 1) * 0.9) continue;
            if (borders.Count > 0 && x - borders[^1] <= 6) borders[^1] = x; // the same thick line
            else borders.Add(x);
        }
        return borders;
    }

    private static string? Only(IEnumerable<Word> words)
    {
        var found = words.Take(2).ToList();
        return found.Count == 1 ? found[0].Text : null;
    }

    private static int? ToNumber(string? text) => text is null ? null : int.Parse(text);

    [GeneratedRegex(@"^[0-4]\.\d\d$")]
    private static partial Regex GpaText();

    [GeneratedRegex(@"^\d{1,3}$")]
    private static partial Regex HoursText();

    [GeneratedRegex(@"^1\d\d$")]
    private static partial Regex PlanHoursText();

    [GeneratedRegex(@"^20\d\d-[1-3]$")]
    private static partial Regex TermText();
}
