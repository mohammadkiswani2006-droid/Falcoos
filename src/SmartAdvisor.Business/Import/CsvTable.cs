using System.Text;

namespace SmartAdvisor.Business.Import;

public enum FileKind { Unknown, Catalog, Timetable }

/// <param name="Row">The line number as the admin sees it in the file.</param>
public record RowIssue(int Row, string Message);

/// <param name="Error">Set when the whole file is rejected; then nothing from it is used.</param>
/// <param name="ActualKind">What the file looks like, so a file in the wrong place can be redirected.</param>
/// <param name="Issues">Rows left out of <paramref name="Items"/>, each with its reason.</param>
public record FileResult<T>(IReadOnlyList<T> Items, IReadOnlyList<RowIssue> Issues, FileKind ActualKind, string? Error)
{
    public bool IsAccepted => Error is null;
}

/// <summary>A small CSV reader: quoted cells, a header row, and columns found by name.</summary>
internal class CsvTable
{
    private static readonly string[] CatalogColumns = ["code", "name", "credits", "prerequisites", "difficulty"];
    private static readonly string[] TimetableColumns = ["code", "name", "credits", "section", "days", "start", "end"];

    private readonly Dictionary<string, int> _columns = new(StringComparer.OrdinalIgnoreCase);

    public List<(int Line, string[] Cells)> Rows { get; } = [];
    public FileKind Kind { get; private init; }
    public string? Error { get; private init; }

    public static CsvTable Read(byte[] content, FileKind expected)
    {
        string text;
        try
        {
            text = new UTF8Encoding(false, throwOnInvalidBytes: true).GetString(content).TrimStart('\uFEFF');
        }
        catch (DecoderFallbackException)
        {
            return new CsvTable { Error = "الملف ليس ملف CSV بترميز UTF-8." };
        }

        var rows = Split(text);
        var header = rows.Count == 0 ? [] : rows[0].Cells.Select(c => c.Trim()).ToArray();
        bool Has(string column) => header.Contains(column, StringComparer.OrdinalIgnoreCase);

        var kind = Has("section") && Has("days") ? FileKind.Timetable
            : Has("prerequisites") || Has("difficulty") ? FileKind.Catalog
            : FileKind.Unknown;
        var missing = (expected == FileKind.Catalog ? CatalogColumns : TimetableColumns).Where(c => !Has(c)).ToList();

        var error =
            rows.Count == 0 ? "الملف فارغ."
            : kind != FileKind.Unknown && kind != expected ? $"هذا ملف {Name(kind)} وليس {Name(expected)}."
            : missing.Count > 0 ? $"الملف ينقصه: {string.Join("، ", missing)}."
            : rows.Count == 1 ? "الملف لا يحتوي على أي سطر بيانات."
            : null;

        var table = new CsvTable { Kind = kind, Error = error };
        for (var i = 0; i < header.Length; i++) table._columns.TryAdd(header[i], i);
        table.Rows.AddRange(rows.Skip(1));
        return table;
    }

    /// <summary>The trimmed cell, or an empty string when the column or the cell is missing.</summary>
    public string Cell(string[] cells, string column) =>
        _columns.TryGetValue(column, out var i) && i < cells.Length ? cells[i].Trim() : "";

    public static string[] SplitList(string cell) =>
        cell.Split(['|', ';', ',', '،'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

    private static string Name(FileKind kind) => kind == FileKind.Catalog ? "كتالوج المواد" : "جدول الفصل";

    private static List<(int Line, string[] Cells)> Split(string text)
    {
        var rows = new List<(int, string[])>();
        var cells = new List<string>();
        var cell = new StringBuilder();
        var (quoted, line, start) = (false, 1, 1);

        void EndRow()
        {
            cells.Add(cell.ToString());
            cell.Clear();
            if (cells.Any(c => !string.IsNullOrWhiteSpace(c))) rows.Add((start, cells.ToArray()));
            cells.Clear();
        }

        for (var i = 0; i < text.Length; i++)
        {
            var c = text[i];
            if (c == '\n') line++;
            if (quoted)
            {
                if (c != '"') cell.Append(c);
                else if (i + 1 < text.Length && text[i + 1] == '"') { cell.Append('"'); i++; }
                else quoted = false;
            }
            else if (c == '"') quoted = true;
            else if (c == ',') { cells.Add(cell.ToString()); cell.Clear(); }
            else if (c == '\n') { EndRow(); start = line; }
            else if (c != '\r') cell.Append(c);
        }
        EndRow();
        return rows;
    }
}
