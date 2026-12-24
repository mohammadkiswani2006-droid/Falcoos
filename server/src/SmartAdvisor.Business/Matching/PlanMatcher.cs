using SmartAdvisor.Business.Models;

namespace SmartAdvisor.Business.Matching;

/// <summary>One line as it was read from a study plan, before anything is trusted.</summary>
/// <param name="Name">Empty when the plan was a picture, because Arabic names are not read from it.</param>
/// <param name="Grade">Null when a grade is printed but cannot be read: the student is asked, never guessed.</param>
/// <param name="EquivalentCode">The code printed after "مك", when the university made two codes equivalent.</param>
public record PlanLine(string Code, string Name, int CreditHours, Grade? Grade, string Term, string? EquivalentCode = null)
{
    /// <summary>Stands for hours that could not be read from a picture.</summary>
    public const int UnreadHours = -1;
}

public record QuestionOption(string Value, string Label);

/// <param name="Id">Stable for the same plan, so an answer can be sent back with it.</param>
public record PlanQuestion(string Id, string Message, IReadOnlyList<QuestionOption> Options);

/// <param name="Attempts">Empty until every question is answered, so nothing doubtful is used.</param>
/// <param name="Notes">What was joined together, in words the student can check.</param>
public record PlanMatch(
    IReadOnlyList<CourseAttempt> Attempts, IReadOnlyList<PlanQuestion> Questions, IReadOnlyList<string> Notes)
{
    public bool IsReady => Questions.Count == 0;
}

/// <summary>
/// Connects plan lines to catalog courses. It joins two codes by itself only when the plan prints them
/// as equivalent. Anything else that is not exact becomes a question.
/// </summary>
public static class PlanMatcher
{
    private const int MaxSuggestions = 4;

    /// <param name="lines">Oldest first.</param>
    /// <param name="answers">Question id to the chosen option value.</param>
    public static PlanMatch Match(
        IReadOnlyList<PlanLine> lines, TermData term, IReadOnlyDictionary<string, string>? answers = null)
    {
        answers ??= new Dictionary<string, string>();
        var questions = new List<PlanQuestion>();
        var notes = new List<string>();

        string? Ask(PlanQuestion question)
        {
            if (answers.TryGetValue(question.Id, out var answer) && question.Options.Any(o => o.Value == answer))
                return answer;
            questions.Add(question);
            return null;
        }

        var kept = new List<Entry>();
        for (var i = 0; i < lines.Count; i++)
        {
            var line = lines[i];
            if (line.Grade is null)
            {
                var grade = Ask(new($"grade-{i}", $"علامة {line.Name} {line.Code} في {line.Term} غير واضحة. ما هي؟", GradeOptions));
                if (grade is null) continue;
                line = line with { Grade = Enum.Parse<Grade>(grade) };
            }

            if (line.CreditHours == PlanLine.UnreadHours || line.Name == "")
            {
                // Without a name, different hours are the sign of a code that was misread as another real one.
                var course = term.FindCourse(CourseText.CleanCode(line.Code));
                if (line.CreditHours == PlanLine.UnreadHours || course is not null && course.CreditHours != line.CreditHours)
                {
                    var hours = Ask(new($"hours-{i}", $"ساعات المادة {course?.Name} {line.Code} غير واضحة. كم ساعة مكتوب في خطتك؟",
                        Enumerable.Range(0, 7).Select(h => new QuestionOption($"{h}", $"{h}")).ToList()));
                    if (hours is null) continue;
                    line = line with { CreditHours = int.Parse(hours) };
                }
            }

            var entry = Entry.From(i, line, term);
            var twin = kept.FindIndex(k => k.IsSameStudyAs(entry));
            if (twin < 0)
            {
                kept.Add(entry);
                continue;
            }

            var first = kept[twin];
            // The catalog's own code and name are the ones to keep.
            var best = first.PrintedCode == first.Code || entry.PrintedCode != entry.Code ? first : entry;
            if (first.Line.Grade != entry.Line.Grade || first.Line.CreditHours != entry.Line.CreditHours)
            {
                var answer = Ask(new($"pair-{first.Index}-{i}",
                    $"المادة {first.PrintedCode} ومعادلتها {entry.PrintedCode} مكتوبتان بعلامة أو ساعات مختلفة. أيهما الصحيح؟",
                    [Option(first), Option(entry)]));
                if (answer is not null) best = answer == $"{first.Index}" ? first : entry;
            }
            kept[twin] = best;
            notes.Add($"{first.PrintedCode} و{entry.PrintedCode} نفس المادة (معادلة)، فتحسب مرة واحدة.");
        }

        var found = new List<(string Code, Entry Entry)>();
        foreach (var entry in kept)
        {
            // The equivalence was printed by the university, so the other name is expected to differ.
            var question = entry.PrintedCode != entry.Code ? null : QuestionAbout(entry, term);
            var code = question is null ? entry.Code : Ask(question);
            if (code is null) continue;

            // Two codes for one course in one term is not a repeat: only one of the two lines is right.
            var twin = found.FindIndex(f => f.Code == code && f.Entry.PrintedCode != entry.PrintedCode
                && CourseText.NameKey(f.Entry.Line.Term) == CourseText.NameKey(entry.Line.Term));
            if (twin < 0)
            {
                found.Add((code, entry));
                continue;
            }

            var first = found[twin].Entry;
            var name = term.FindCourse(code)?.Name ?? entry.Line.Name;
            if (first.Line.Grade != entry.Line.Grade || first.Line.CreditHours != entry.Line.CreditHours)
            {
                var answer = Ask(new($"pair-{first.Index}-{entry.Index}",
                    $"المادة \"{name}\" مكتوبة برمزين في نفس الفصل، وبعلامة أو ساعات مختلفة. أي سطر هو الصحيح؟",
                    [Option(first), Option(entry)]));
                if (answer == $"{entry.Index}") found[twin] = (code, entry);
            }
            notes.Add($"{first.PrintedCode} و{entry.PrintedCode} نفس المادة ({name})، فتحسب مرة واحدة.");
        }

        var attempts = found.Select(f => new CourseAttempt(f.Code, f.Entry.Line.CreditHours, f.Entry.Line.Grade!.Value)).ToList();
        return new(questions.Count == 0 ? attempts : [], questions, notes);
    }

    private static readonly QuestionOption[] GradeOptions = Enum.GetValues<Grade>().Reverse()
        .Select(g => new QuestionOption($"{g}", GradeLabel(g))).ToArray();

    private static string GradeLabel(Grade? grade) => grade switch
    {
        Grade.Passed => "ناجح أو معفى",
        Grade.InProgress => "أدرسها الآن",
        Grade.Withdrawn => "منسحب",
        Grade.Incomplete => "غير مكتمل",
        _ => $"{grade}".Replace("Plus", "+").Replace("Minus", "-"),
    };

    private static QuestionOption Option(Entry e) =>
        new($"{e.Index}", $"{e.PrintedCode}: علامة {GradeLabel(e.Line.Grade)}، {e.Line.CreditHours} ساعات");

    private static PlanQuestion? QuestionAbout(Entry entry, TermData term)
    {
        var (code, name) = (entry.Code, entry.Line.Name);
        var key = CourseText.NameKey(name);
        var sameName = key == "" ? [] : term.Courses.Where(c => CourseText.NameKey(c.Name) == key).ToList();
        var exact = term.FindCourse(code);

        // Codes can be one digit apart, so a misread code may be a real one that belongs to another course.
        if (exact is not null && (key == "" || sameName.Contains(exact)
                || sameName.Count == 0 && CourseText.NamesAreSimilar(name, exact.Name)))
            return null;

        // With no name to go by, look a little further.
        var reach = sameName.Count > 0 ? 1 : 2;
        var suggestions = (exact is null ? [] : new[] { exact })
            .Concat(sameName.OrderBy(c => c.Code, StringComparer.Ordinal))
            .Concat(term.Courses
                .Select(c => (Course: c, Distance: CourseText.CodeDistance(code, c.Code)))
                .Where(x => x.Distance <= reach)
                .OrderBy(x => x.Distance).ThenBy(x => x.Course.Code, StringComparer.Ordinal)
                .Select(x => x.Course))
            .Distinct().Take(MaxSuggestions)
            .Select(c => new QuestionOption(c.Code, $"{c.Name} ({c.Code})")).ToList();

        // A letter standing where every close catalog code has a digit is the usual mistake: O for 0, e for 9.
        var letters = string.Join("، ", code.Where(char.IsLetter).Distinct());
        var hasLetterForDigit = letters != "" && suggestions.Count > 0 && suggestions.All(s => s.Value.All(char.IsDigit));
        var printed = name == "" ? code : $"{code} (\"{name}\")";
        var message =
            exact is not null ? $"الرمز {code} في الكتالوج هو \"{exact.Name}\"، ولكن المكتوب في خطتك \"{name}\". أي مادة هي؟"
            : hasLetterForDigit ? $"الرمز {printed} فيه حرف ({letters}) مكان رقم. أي مادة تقصد؟"
            : suggestions.Count > 0 ? $"الرمز {printed} غير موجود في الكتالوج. هل تقصد إحدى هذه المواد؟"
            : $"المادة {printed} غير موجودة في الكتالوج. هل هي مكتوبة هكذا في خطتك؟";
        if (exact is null)
            suggestions.Add(new(code, "مادة من خارج الكتالوج، احسبها كما هي"));

        return new($"line-{entry.Index}", message, suggestions);
    }

    /// <param name="PrintedCode">The code on the line itself.</param>
    /// <param name="Code">The code it counts as, which is the catalog's one of an equivalent pair.</param>
    private record Entry(int Index, PlanLine Line, string PrintedCode, string Code)
    {
        public static Entry From(int index, PlanLine line, TermData term)
        {
            var printed = CourseText.CleanCode(line.Code);
            var other = CourseText.CleanCode(line.EquivalentCode);
            var usesOther = other != "" && term.FindCourse(printed) is null && term.FindCourse(other) is not null;
            return new(index, line, printed, usesOther ? other : printed);
        }

        /// <summary>
        /// The same study printed twice under two equivalent codes. In different terms it would be a
        /// real repeat, and the same code twice is always a repeat.
        /// </summary>
        public bool IsSameStudyAs(Entry other) =>
            PrintedCode != other.PrintedCode
            && (CourseText.CleanCode(Line.EquivalentCode) == other.PrintedCode
                || CourseText.CleanCode(other.Line.EquivalentCode) == PrintedCode)
            && CourseText.NameKey(Line.Term) == CourseText.NameKey(other.Line.Term);
    }
}
