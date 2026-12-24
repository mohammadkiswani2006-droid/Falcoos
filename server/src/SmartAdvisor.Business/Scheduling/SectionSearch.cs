using SmartAdvisor.Business.Models;

namespace SmartAdvisor.Business.Scheduling;

/// <param name="TakeWith">Courses that must be in the same schedule.</param>
internal record Candidate(Course Course, IReadOnlyList<Section> Sections, bool IsConditional, IReadOnlyList<string> TakeWith);

/// <summary>
/// Finds sets of courses with an exact number of hours, and sections for them that do not clash.
/// It stops after a fixed number of steps, not after a time, so the same request always gives the same answer.
/// </summary>
/// <param name="candidates">Most useful first: sets are tried in this order.</param>
internal class SectionSearch(IReadOnlyList<Candidate> candidates, int hardDifficulty, int maxHard)
{
    private const int MaxSteps = 200_000, MaxStepsPerSet = 5_000, MaxSets = 12, MaxPerSet = 3;

    /// <summary>False when a search stopped early, so "impossible" must not be claimed.</summary>
    public bool IsComplete { get; private set; } = true;

    /// <returns>For each set of courses, its best timings, best first.</returns>
    public List<List<Section[]>> Find(IReadOnlyCollection<Wish> wishes, int hours)
    {
        var pool = Pool(wishes);
        var index = pool.Select((c, i) => (c.Course.Code, i)).ToDictionary(x => x.Code, x => x.i, StringComparer.OrdinalIgnoreCase);
        var include = wishes.Where(w => w.Kind == WishKind.Include).Select(w => w.CourseCode!).ToList();
        if (!include.All(index.ContainsKey)) return [];

        var mustTake = include.Select(c => index[c]).ToHashSet();
        var needs = pool.Select((c, i) => c.TakeWith.Select(code => index[code]).Append(i).Distinct().ToArray()).ToArray();
        var hoursAfter = new int[pool.Count + 1];
        for (var i = pool.Count - 1; i >= 0; i--) hoursAfter[i] = hoursAfter[i + 1] + pool[i].Course.CreditHours;

        var found = new List<List<Section[]>>();
        var state = new bool?[pool.Count]; // null: not decided yet
        var steps = 0;

        void Visit(int i, int taken)
        {
            if (found.Count >= MaxSets) return;
            if (++steps > MaxSteps) { IsComplete = false; return; }
            if (taken == hours && mustTake.All(m => state[m] == true))
            {
                var timings = BestTimings(pool.Where((_, k) => state[k] == true).ToList());
                if (timings.Count > 0) found.Add(timings);
                return;
            }
            if (i == pool.Count || taken > hours || taken + hoursAfter[i] < hours) return;
            if (state[i] is not null) { Visit(i + 1, taken); return; }

            if (needs[i].All(n => state[n] != false))
            {
                var added = needs[i].Where(n => state[n] is null).ToArray();
                foreach (var n in added) state[n] = true;
                var hard = pool.Where((c, k) => state[k] == true && c.Course.Difficulty >= hardDifficulty).Count();
                if (hard <= maxHard) Visit(i + 1, taken + added.Sum(n => pool[n].Course.CreditHours));
                foreach (var n in added) state[n] = null;
            }
            if (!mustTake.Contains(i))
            {
                state[i] = false;
                Visit(i + 1, taken);
                state[i] = null;
            }
        }

        Visit(0, 0);
        return found;
    }

    /// <summary>All the hours that have a suitable section, before clashes are looked at.</summary>
    public int HoursAvailable(IReadOnlyCollection<Wish> wishes) => Pool(wishes).Sum(c => c.Course.CreditHours);

    /// <summary>Courses that still have a suitable section, together with everything they need.</summary>
    private List<Candidate> Pool(IReadOnlyCollection<Wish> wishes)
    {
        var excluded = wishes.Where(w => w.Kind == WishKind.Exclude).Select(w => w.CourseCode!).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var easyOnly = wishes.Any(w => w.Kind == WishKind.NoHardCourses);
        var pool = candidates.Where(c => !excluded.Contains(c.Course.Code) && (!easyOnly || c.Course.Difficulty < hardDifficulty))
            .Select(c => c with { Sections = c.Sections.Where(s => wishes.All(w => Suits(s, w))).ToList() })
            .Where(c => c.Sections.Count > 0).ToList();
        while (pool.RemoveAll(c => c.TakeWith.Any(code =>
                   !pool.Any(p => string.Equals(p.Course.Code, code, StringComparison.OrdinalIgnoreCase)))) > 0) { }
        return pool;
    }

    public static bool Suits(Section section, Wish wish) => section.Meetings.All(m => wish.Kind switch
    {
        WishKind.NotBefore => m.Start >= wish.Time,
        WishKind.NotAfter => m.End <= wish.Time,
        WishKind.NotAt => m.End <= wish.Time || m.Start >= wish.Time!.Value.AddHours(1),
        WishKind.FreeDay => m.Day != wish.Day,
        _ => true,
    });

    /// <summary>Fewest days first, then the least waiting between lectures.</summary>
    private List<Section[]> BestTimings(List<Candidate> courses)
    {
        var order = courses.OrderBy(c => c.Sections.Count).ToList(); // the tightest course first
        var best = new List<(int Days, int Waiting, Section[] Sections)>();
        var chosen = new Section[order.Count];
        var steps = 0;

        void Visit(int i)
        {
            if (++steps > MaxStepsPerSet) { IsComplete &= best.Count > 0; return; }
            if (i == order.Count)
            {
                var (days, waiting) = Cost(chosen);
                var at = best.FindIndex(b => (days, waiting).CompareTo((b.Days, b.Waiting)) < 0);
                best.Insert(at < 0 ? best.Count : at, (days, waiting, chosen.ToArray()));
                if (best.Count > MaxPerSet) best.RemoveAt(MaxPerSet);
                return;
            }
            foreach (var section in order[i].Sections)
            {
                if (chosen.Take(i).Any(c => c.Meetings.Any(m => section.Meetings.Any(m.Overlaps)))) continue;
                chosen[i] = section;
                Visit(i + 1);
            }
        }

        Visit(0);
        return best.Select(b => b.Sections).ToList();
    }

    private static (int Days, int Waiting) Cost(Section[] sections)
    {
        var days = sections.SelectMany(s => s.Meetings).GroupBy(m => m.Day).ToList();
        var waiting = days.Sum(d =>
            (int)(d.Max(m => m.End) - d.Min(m => m.Start)).TotalMinutes - d.Sum(m => (int)(m.End - m.Start).TotalMinutes));
        return (days.Count, waiting);
    }
}
