using System.Text.Json;
using Microsoft.Extensions.Logging.Abstractions;
using SmartAdvisor.Business.Models;
using SmartAdvisor.Business.Scheduling;

namespace SmartAdvisor.Tests;

public class SmartRequestReaderTests
{
    private static readonly TermData Term = RealFiles.MainTerm();

    private class FakeModel(string? answer) : IRequestModel
    {
        public bool IsReady => true;

        public List<string> Sent { get; } = [];

        public Task<string?> AskAsync(string instructions, string text, JsonElement shape, CancellationToken stop)
        {
            Sent.Add(text);
            return answer == "offline" ? throw new HttpRequestException("offline") : Task.FromResult(answer);
        }
    }

    private static SmartRequestReader With(IRequestModel model) => new(model, NullLogger<SmartRequestReader>.Instance);

    [Fact]
    public void The_request_from_the_screenshot_is_read_without_the_model()
    {
        var read = RequestReader.Read("بدي جدول 16 ساعة وبديش اي محاضرة لحد ال9 حلو ؟  وبديش ايام اربعا وخميس", Term);
        Assert.Empty(read.NotUnderstood);
        Assert.Equal(16, read.Request.Hours);
        Assert.Equal(["16 ساعة", "لا محاضرات قبل 09:00", "يوم الأربعاء فارغ", "يوم الخميس فارغ"], read.Items.Select(i => i.Text));
    }

    [Theory]
    [InlineData("بدي اخلص عال 2", "لا محاضرات بعد 14:00")]
    [InlineData("مرحبا فاهمني ؟ بدي 15 ساعة جدول سهل وببلش عالساعة 9", "15 ساعة|لا محاضرات قبل 09:00|بدون مواد صعبة (صعوبتها 4 أو 5)")]
    [InlineData("بخلص عالساعة 3 وببدا من 10", "لا محاضرات بعد 15:00|لا محاضرات قبل 10:00")]
    [InlineData("كيفك؟ بدي اياه يبلش ع 9 ويخلص ع 2", "لا محاضرات قبل 09:00|لا محاضرات بعد 14:00")]
    [InlineData("صباح الخير، ما بدي ابلش قبل ال9", "لا محاضرات قبل 09:00")]
    [InlineData("بدي ابلش عال10", "لا محاضرات قبل 10:00")]
    [InlineData("بدي محاضرات من 9 ل 2", "لا محاضرات قبل 09:00|لا محاضرات بعد 14:00")]
    [InlineData("ما بدي محاضرات من 8 ل 10", "لا محاضرات بين 08:00 و09:00|لا محاضرات بين 09:00 و10:00")]
    [InlineData("بديش محاضرات ال ٨ ونص", "لا محاضرات بين 08:30 و09:30")]
    [InlineData("ما بقدر اجي يوم الثلاثاء", "يوم الثلاثاء فارغ")]
    [InlineData("عندي شغل يوم الاثنين", "يوم الاثنين فارغ")]
    [InlineData("بدي اداوم بس احد وثلاثاء وخميس", "يوم الاثنين فارغ|يوم الأربعاء فارغ")]
    [InlineData("بدي 12-15 ساعة", "15 ساعة")]
    [InlineData("بدي ستاشر ساعة", "16 ساعة")]
    [InlineData("I can't come on Monday", "يوم الاثنين فارغ")]
    public void Everyday_wording_is_read_without_the_model(string text, string expected)
    {
        var read = RequestReader.Read(text, Term);
        Assert.Empty(read.NotUnderstood);
        Assert.Equal(expected.Split('|'), read.Items.Select(i => i.Text));
    }

    [Theory]
    [InlineData("ما بدي الخميس بعد 2")]
    [InlineData("ما بدي دوام الصبح")]
    [InlineData("بدي ابدا قبل 10")]
    [InlineData("بدي دوام يومين بس")]
    public void An_unclear_wish_is_shown_with_a_hint_and_not_guessed(string text)
    {
        var read = RequestReader.Read(text, Term);
        Assert.Empty(read.Items);
        Assert.Contains("(", Assert.Single(read.NotUnderstood));
    }

    [Fact]
    public async Task The_model_is_asked_only_when_needed_and_once_for_the_same_text()
    {
        var model = new FakeModel("""{"hours":15,"hoursAreCondition":true,"wishes":[{"kind":"NotAfter","isCondition":true,"time":"14:00","day":null,"course":null}],"notUnderstood":[]}""");
        var reader = With(model);
        Assert.False((await reader.ReadAsync("بدي 15 ساعة", Term)).ByModel);
        Assert.Empty(model.Sent);

        var first = await reader.ReadAsync("بدي 15 ساعة وبروح عالشغل الظهر", Term);
        var second = await reader.ReadAsync("بدي 15 ساعة وبروح عالشغل الظهر", Term);
        Assert.True(first.ByModel);
        Assert.Same(first.Request, second.Request);
        Assert.Single(model.Sent);
        Assert.Contains(first.Request.Items, i => i.Text == "لا محاضرات بعد 14:00");
    }

    [Fact]
    public async Task Invented_values_from_the_model_are_not_used()
    {
        var model = new FakeModel("""{"hours":900,"hoursAreCondition":true,"wishes":[{"kind":"Include","isCondition":true,"time":null,"day":null,"course":"999999999"},{"kind":"NotAt","isCondition":true,"time":"99:00","day":null,"course":null}],"notUnderstood":["جملة من عند النموذج"]}""");
        var (request, _) = await With(model).ReadAsync("شي غريب جدا هون", Term);
        Assert.False(request.CanBuild);
        Assert.Equal(["شي غريب جدا هون"], request.NotUnderstood);
    }

    [Theory]
    [InlineData("offline")]
    [InlineData(null)]
    [InlineData("not json")]
    public async Task Without_an_answer_the_plain_reading_is_used(string? answer)
    {
        var (request, byModel) = await With(new FakeModel(answer)).ReadAsync("بدي 15 ساعة وبروح عالشغل الظهر", Term);
        Assert.False(byModel);
        Assert.Equal(15, request.Request.Hours);
        Assert.NotEmpty(request.NotUnderstood);
    }

    [Theory]
    [InlineData("انا محمد خالد النجار رقمي 202310457 بدي 15 ساعة", "محمد", "خالد", "النجار", "202310457")]
    [InlineData("اسمي سارة أحمد وبدي 15 ساعة", "سارة", "أحمد")]
    [InlineData("مرحبا أنا ليلى، رقمي ٢٠٢٣١٠٤٥٧", "ليلى", "٢٠٢٣١٠٤٥٧", "202310457")]
    [InlineData("My name is Sara Ahmad, id 2023-104-57, I want 15 hours", "Sara", "Ahmad", "2023")]
    public async Task A_name_and_a_university_number_never_reach_the_model(string text, params string[] secrets)
    {
        var model = new FakeModel(null);
        await With(model).ReadAsync(text + " وشي غريب", Term);
        var sent = Assert.Single(model.Sent);
        Assert.All(secrets, s => Assert.DoesNotContain(s, sent));
    }

    [Fact]
    public void Request_words_and_course_codes_are_not_hidden()
    {
        Assert.Equal("انا بدي 151002240 و15 ساعة", PrivateText.Hide("انا بدي 151002240 و15 ساعة", Term));
        Assert.Equal("انا بحب الخميس فاضي", PrivateText.Hide("انا بحب الخميس فاضي", Term));
    }
}
