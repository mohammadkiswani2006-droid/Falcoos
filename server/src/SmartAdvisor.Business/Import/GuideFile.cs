using System.Text;
using System.Text.RegularExpressions;

namespace SmartAdvisor.Business.Import;

/// <param name="Sentences">Word for word from the guide, so any of them can be quoted.</param>
public record GuideArticle(int Number, string Title, int Page, IReadOnlyList<string> Sentences);

/// <summary>Reads the registration guide into its articles, keeping the page of each one.</summary>
public static partial class GuideFile
{
    public static IReadOnlyDictionary<int, GuideArticle> Read(byte[] content)
    {
        var articles = new Dictionary<int, GuideArticle>();
        var page = 1;
        List<string>? sentences = null;
        foreach (var raw in Encoding.UTF8.GetString(content).Split('\n'))
        {
            var line = raw.Trim();
            if (PageMark().Match(line) is { Success: true } mark)
            {
                page = int.Parse(mark.Groups[1].Value);
            }
            else if (ArticleTitle().Match(line) is { Success: true } title)
            {
                var number = int.Parse(title.Groups[1].Value);
                sentences = [];
                articles[number] = new(number, title.Groups[2].Value, page, sentences);
            }
            else if (line.StartsWith('#')) sentences = null; // a chapter title ends the article
            else if (line != "") sentences?.Add(line);
        }
        return articles;
    }

    [GeneratedRegex(@"^<!--\s*page:\s*(\d+)\s*-->$")]
    private static partial Regex PageMark();

    [GeneratedRegex(@"^###\s*المادة\s+(\d+)\s*:\s*(.+)$")]
    private static partial Regex ArticleTitle();
}
