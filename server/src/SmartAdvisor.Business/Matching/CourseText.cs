using System.Text;

namespace SmartAdvisor.Business.Matching;

/// <summary>Makes codes and Arabic names comparable, whatever way they were typed or printed.</summary>
public static class CourseText
{
    /// <summary>Safe clean-up only: Arabic digits and hidden marks. It never swaps a letter for a digit.</summary>
    public static string CleanCode(string? text) =>
        string.Concat((text ?? "").Select(ToLatinDigit).Where(char.IsLetterOrDigit)).ToUpperInvariant();

    /// <summary>One spelling for hamza, "ة", "ى" and digits, with marks and punctuation removed.</summary>
    public static string Normalize(string? name)
    {
        var text = new StringBuilder();
        foreach (var c in ArabicLetters(name ?? "").Select(ToLatinDigit))
        {
            if (c is >= '\u064B' and <= '\u0652' or '\u0640') continue; // vowel marks and stretching
            text.Append(c switch
            {
                'أ' or 'إ' or 'آ' => 'ا',
                'ى' => 'ي',
                'ة' => 'ه',
                _ when char.IsLetterOrDigit(c) => char.ToLowerInvariant(c),
                _ => ' ',
            });
        }
        return string.Join(' ', text.ToString().Split(' ', StringSplitOptions.RemoveEmptyEntries));
    }

    /// <summary>Some PDF fonts give the Persian shapes of these two letters. They look the same but never match.</summary>
    public static string ArabicLetters(string text) => text.Replace('\u06A9', 'ك').Replace('\u06CC', 'ي');

    /// <summary>"البرمجة الكينونية (1)" and "برمجة كينونيه ١" give the same key.</summary>
    public static string NameKey(string? name) => string.Join(' ', Normalize(name).Split(' ').Select(WithoutArticle));

    public static string WithoutArticle(string word) => word.Length > 4 && word.StartsWith("ال") ? word[2..] : word;

    public static string LatinDigits(string text) => string.Concat(text.Select(ToLatinDigit)).Replace('٫', '.');

    /// <summary>True when at least half of the words are shared.</summary>
    public static bool NamesAreSimilar(string a, string b)
    {
        var (x, y) = (NameKey(a).Split(' ').ToHashSet(), NameKey(b).Split(' ').ToHashSet());
        return x.Intersect(y).Count() * 2 >= Math.Max(x.Count, y.Count);
    }

    /// <summary>
    /// How many characters were misread, lost or added between a printed code and a catalog code.
    /// Any letter standing where the catalog has a digit is free: it is surely a misread digit, whether
    /// O for 0, e for 9 or anything else. Null when too little of the code is left to trust.
    /// </summary>
    public static int? CodeDistance(string printed, string catalogCode)
    {
        var misread = printed.Count(char.IsLetter) - catalogCode.Count(char.IsLetter);
        if (misread * 2 > catalogCode.Length) return null;

        var row = Enumerable.Range(0, catalogCode.Length + 1).ToArray();
        for (var i = 1; i <= printed.Length; i++)
        {
            var diagonal = row[0];
            row[0] = i;
            for (var j = 1; j <= catalogCode.Length; j++)
            {
                var (p, c) = (printed[i - 1], catalogCode[j - 1]);
                var same = p == c || char.IsLetter(p) && char.IsDigit(c);
                var best = Math.Min(diagonal + (same ? 0 : 1), Math.Min(row[j], row[j - 1]) + 1);
                diagonal = row[j];
                row[j] = best;
            }
        }
        return row[^1];
    }

    private static char ToLatinDigit(char c) => c switch
    {
        >= '٠' and <= '٩' => (char)('0' + (c - '٠')),
        >= '۰' and <= '۹' => (char)('0' + (c - '۰')),
        _ => c,
    };
}
