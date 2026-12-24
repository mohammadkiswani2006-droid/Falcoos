namespace SmartAdvisor.Business.Matching;

/// <summary>Says in words how a printed code differs from a catalog code. It is only used to ask, never to fix.</summary>
public static class CodeDifference
{
    /// <summary>Digits for the letters that look like them.</summary>
    private static readonly Dictionary<char, char> LookAlike = new()
    {
        ['O'] = '0', ['Q'] = '0', ['D'] = '0', ['I'] = '1', ['L'] = '1', ['Z'] = '2', ['E'] = '9', ['A'] = '4',
        ['S'] = '5', ['G'] = '6', ['T'] = '7', ['B'] = '8',
    };

    public static bool LooksLikeDigit(char c) => char.IsAsciiDigit(c) || LookAlike.ContainsKey(char.ToUpperInvariant(c));

    public static string LikelyDigits(string text) =>
        string.Concat(text.Select(c => LookAlike.GetValueOrDefault(char.ToUpperInvariant(c), c)));

    /// <summary>
    /// Letters in place of digits together with at most one other mistake: a wrong digit, two swapped ones,
    /// a lost one or an added one. Null when more than that differs.
    /// </summary>
    public static string? Describe(string printed, string code)
    {
        if (printed == code) return null;
        if (printed.Length == code.Length) return Letters(printed, code) ?? OneDigit(printed, code);

        for (var i = 0; i < Math.Max(printed.Length, code.Length); i++)
        {
            if (printed.Length == code.Length - 1 && Rest(printed, code.Remove(i, 1)) is { } less)
                return Join(less, $"ناقصه الرقم {code[i]}");
            if (printed.Length == code.Length + 1 && Rest(printed.Remove(i, 1), code) is { } more)
                return Join(more, $"فيه خانة زائدة ({printed[i]})");
        }
        return null;
    }

    private static string? OneDigit(string printed, string code)
    {
        var wrong = Enumerable.Range(0, code.Length).Where(i => printed[i] != code[i] && !IsLetterForDigit(printed[i], code[i])).ToList();
        string Fixed() => string.Concat(printed.Select((c, i) => wrong.Contains(i) ? code[i] : c));
        if (wrong.Count == 1) return Join(Rest(Fixed(), code)!, $"فيه {printed[wrong[0]]} مكان {code[wrong[0]]}");
        var areSwapped = wrong.Count == 2 && wrong[1] == wrong[0] + 1
            && printed[wrong[0]] == code[wrong[1]] && printed[wrong[1]] == code[wrong[0]];
        return areSwapped ? Join(Rest(Fixed(), code)!, $"فيه الرقمان {printed[wrong[0]]} و{printed[wrong[1]]} بترتيب معكوس") : null;
    }

    /// <summary>Empty when nothing else differs.</summary>
    private static string? Rest(string printed, string code) => printed == code ? "" : Letters(printed, code);

    private static string? Letters(string printed, string code)
    {
        var different = printed.Zip(code).Where(p => p.First != p.Second).Distinct().ToList();
        return different.All(p => IsLetterForDigit(p.First, p.Second))
            ? "مكتوب فيه " + string.Join("، و", different.Select(p => $"الحرف {p.First} مكان الرقم {p.Second}")) : null;
    }

    private static bool IsLetterForDigit(char printed, char code) => char.IsLetter(printed) && char.IsDigit(code);

    private static string Join(string first, string second) => first == "" ? second : $"{first}، و{second}";
}
