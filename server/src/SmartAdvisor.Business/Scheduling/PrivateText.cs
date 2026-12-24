using System.Text.RegularExpressions;
using SmartAdvisor.Business.Matching;
using SmartAdvisor.Business.Models;

namespace SmartAdvisor.Business.Scheduling;

/// <summary>
/// Hides a name or a university number before the text goes to the AI model. It hides too much rather than too little:
/// any long number that is not a course code, and any words after "my name is" or "I am" that are not request words.
/// </summary>
public static partial class PrivateText
{
    private const string Hidden = "[-]";

    public static string Hide(string text, TermData term)
    {
        text = LongNumber().Replace(CourseText.LatinDigits(text), m => term.FindCourse(m.Value) is null ? Hidden : m.Value);
        text = Email().Replace(text, Hidden);
        return Introduction().Replace(text, m =>
        {
            var words = m.Groups["words"].Value.Split(' ', StringSplitOptions.RemoveEmptyEntries);
            var name = words.TakeWhile(w => !RequestReader.IsRequestWord(CourseText.Normalize(w))).Count();
            return name == 0 ? m.Value : $"{m.Groups["start"].Value} {Hidden} {string.Join(' ', words[name..])}";
        });
    }

    // Spaces, dashes and dots inside a number do not save it from being hidden.
    [GeneratedRegex(@"\d(?:[ \-./]?\d){4,}")]
    private static partial Regex LongNumber();

    [GeneratedRegex(@"\S+@\S+")]
    private static partial Regex Email();

    [GeneratedRegex(@"(?<start>(?<!\w)(?:و?[اإأ]سمي|و?[أا]نا|(?:[اإأ]سم )?الطالبه?ة?|الاسم|معك|معكم|my name is|name is|i am|i'm|this is))[ :]+(?<words>[^\s،,.؛;!؟?\n]+(?: +[^\s،,.؛;!؟?\n]+){0,4})", RegexOptions.IgnoreCase)]
    private static partial Regex Introduction();
}
