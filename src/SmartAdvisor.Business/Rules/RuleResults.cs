namespace SmartAdvisor.Business.Rules;

public record RuleInfo(string Code, string Title, IReadOnlyList<int> GuideArticles);

/// <param name="Courses">The courses that caused it, or empty when it is about the whole schedule.</param>
public record RuleFinding(RuleInfo Rule, string Message, IReadOnlyList<string> Courses);

/// <param name="Violations">Any entry here means the schedule must not be shown.</param>
/// <param name="Conditions">Allowed, but the student must be told, such as a prerequisite in progress.</param>
public record ScheduleCheck(
    IReadOnlyList<RuleFinding> Violations,
    IReadOnlyList<RuleFinding> Conditions,
    int TotalHours)
{
    public bool IsValid => Violations.Count == 0;
}

public static class RuleBook
{
    public static readonly RuleInfo R1 = new("R1", "المتطلب السابق ناجح بعلامة D أو أعلى", [6]);
    public static readonly RuleInfo R2 = new("R2", "المتطلب المرافق ناجح أو موجود بنفس الجدول", [7]);
    public static readonly RuleInfo R3 = new("R3", "لا يوجد تعارض بين المحاضرات", [9]);
    public static readonly RuleInfo R4 = new("R4", "عدد الساعات ضمن الحد المسموح", [3, 4, 5]);
    public static readonly RuleInfo R5 = new("R5", "يوجد مقعد فارغ في الشعبة", [10]);
    public static readonly RuleInfo R6 = new("R6", "المادة مطروحة هذا الفصل", [8]);
    public static readonly RuleInfo R7 = new("R7", "لا تعاد مادة ناجحة إلا إذا كانت علامتها أقل من C", [12]);
    public static readonly RuleInfo R8 = new("R8", "شعبة واحدة لكل مادة", [10]);
    public static readonly RuleInfo R9 = new("R9", "عدد المواد الصعبة ضمن الحد المسموح", [11]);

    public static readonly IReadOnlyList<RuleInfo> All = [R1, R2, R3, R4, R5, R6, R7, R8, R9];
}
