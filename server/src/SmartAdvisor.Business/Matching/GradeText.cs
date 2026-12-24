using System.Text;
using SmartAdvisor.Business.Models;

namespace SmartAdvisor.Business.Matching;

/// <summary>
/// Parses printed transcript grades in Arabic or English, including OCR quirks (RTL-reversed signs,
/// bidi marks, exemption symbols like "/معفى $$" or "هـ/معفى $$") and retake notations like "تدرس/هـ".
/// Returns an empty list for anything unclear so callers ask the student instead of guessing.
/// </summary>
public static class GradeText
{
    private static readonly Dictionary<string, Grade> SingleGrades = new(StringComparer.OrdinalIgnoreCase)
    {
        ["A+"] = Grade.A, ["A"] = Grade.A, ["A-"] = Grade.AMinus,
        ["B+"] = Grade.BPlus, ["B"] = Grade.B, ["B-"] = Grade.BMinus,
        ["C+"] = Grade.CPlus, ["C"] = Grade.C, ["C-"] = Grade.CMinus,
        ["D+"] = Grade.DPlus, ["D"] = Grade.D,
        ["F"] = Grade.F, ["W"] = Grade.Withdrawn, ["I"] = Grade.Incomplete,
        ["P"] = Grade.Passed, ["PASS"] = Grade.Passed, ["PASSED"] = Grade.Passed,
        ["ا+"] = Grade.A, ["ا"] = Grade.A, ["ا-"] = Grade.AMinus,
        ["ب+"] = Grade.BPlus, ["ب"] = Grade.B, ["ب-"] = Grade.BMinus,
        ["ج+"] = Grade.CPlus, ["ج"] = Grade.C, ["ج-"] = Grade.CMinus,
        ["د+"] = Grade.DPlus, ["د"] = Grade.D,
        ["ه"] = Grade.F, ["راسب"] = Grade.F,
        ["منسحب"] = Grade.Withdrawn,
        ["غير مكتمل"] = Grade.Incomplete,
        ["تدرس"] = Grade.InProgress,
        ["ناجح"] = Grade.Passed,
        ["معفي"] = Grade.Passed,
    };

    /// <summary>
    /// Returns the grade attempt(s) in chronological order (oldest first).
    /// Empty means unreadable/unknown and must become a question for the student.
    /// </summary>
    public static IReadOnlyList<Grade> Parse(string? text)
    {
        var normalized = Normalize(text);
        if (normalized == "") return [];

        var parts = normalized.Split('/', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        if (parts.Length == 0) return [];

        var parsed = new List<Grade>(parts.Length);
        foreach (var part in parts)
        {
            if (!TryParseSingle(part, out var grade)) return [];
            parsed.Add(grade);
        }

        // Report forms print "/معفى $$" or "هـ/معفى $$" for an exempted remedial course:
        // treat both consistently as a single Passed grade so pages do not conflict.
        if (parsed.Contains(Grade.Passed)) return [Grade.Passed];

        // "تدرس/هـ" means previously failed and currently retaking: keep fail before InProgress.
        if (parsed.Count == 2 && parsed.Contains(Grade.F) && parsed.Contains(Grade.InProgress))
            return [Grade.F, Grade.InProgress];

        return parsed.Count == 1 ? parsed : [];
    }

    /// <summary>The grade that an unreadable one looks like, such as B+ for "8+". Only for asking the student.</summary>
    public static Grade? Meant(string? raw)
    {
        var text = Normalize(raw).Replace(" ", "").ToUpperInvariant();
        if (text == "" || Parse(text).Count > 0) return null;
        var fixedText = text.Replace("13", "B").Replace("8", "B").Replace("4", "A").Replace("0", "D").Replace("O", "D")
            .Replace("(", "C").Replace("G", "C").Replace("€", "C").Replace("1", "I").Replace("L", "I").Replace("_", "-").Replace("T", "+");
        return Parse(fixedText) is [var grade] ? grade : null;
    }

    private static bool TryParseSingle(string raw, out Grade grade)
    {
        var compact = raw.Replace(" ", "");
        if (SingleGrades.TryGetValue(raw, out grade) || SingleGrades.TryGetValue(compact, out grade))
            return true;

        // PDF/OCR extraction in RTL sometimes flips the sign before the letter (e.g. "-A", "+B").
        if (compact.Length == 2 && compact[0] is '+' or '-')
            return SingleGrades.TryGetValue($"{compact[1]}{compact[0]}", out grade);

        grade = default;
        return false;
    }

    private static string Normalize(string? text)
    {
        var sb = new StringBuilder();
        foreach (var c in text ?? "")
        {
            // Ignore tatweel, Arabic vowel marks, footnote/currency markers, and bidi control chars.
            if (c is '\u0640' or '$' or '*' or '\u061C' or '\u200E' or '\u200F'
                or >= '\u064B' and <= '\u0652' or >= '\u202A' and <= '\u202E' or >= '\u2066' and <= '\u2069')
                continue;

            sb.Append(c switch
            {
                'أ' or 'إ' or 'آ' => 'ا',
                'ى' => 'ي',
                'ة' => 'ه',
                '−' or '–' => '-',
                _ => c,
            });
        }

        return string.Join(' ', sb.ToString().Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
    }
}
