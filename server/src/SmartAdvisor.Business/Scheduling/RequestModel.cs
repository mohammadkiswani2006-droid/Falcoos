using System.Net.Http.Json;
using System.Text.Json;

namespace SmartAdvisor.Business.Scheduling;

/// <summary>The only place that calls an AI model.</summary>
public interface IRequestModel
{
    /// <summary>False when no key is set, so nothing is sent.</summary>
    bool IsReady { get; }

    /// <summary>The answer as JSON in the given shape, or null when the model gave none.</summary>
    Task<string?> AskAsync(string instructions, string text, JsonElement shape, CancellationToken stop);
}

public record ModelSettings(string? ApiKey, string Model);

/// <summary>Google Gemini, through its Interactions API.</summary>
internal class GeminiModel(ModelSettings settings) : IRequestModel
{
    private static readonly HttpClient Http = new();

    public bool IsReady => !string.IsNullOrWhiteSpace(settings.ApiKey);

    public async Task<string?> AskAsync(string instructions, string text, JsonElement shape, CancellationToken stop)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "https://generativelanguage.googleapis.com/v1beta/interactions");
        request.Headers.Add("x-goog-api-key", settings.ApiKey!.Trim());
        request.Headers.Add("Api-Revision", "2026-05-20");
        request.Content = JsonContent.Create(new
        {
            model = settings.Model,
            store = false, // Google does not keep the request as a conversation.
            system_instruction = instructions,
            input = text,
            generation_config = new { thinking_level = "low" },
            response_format = new { type = "text", mime_type = "application/json", schema = shape },
        });
        using var response = await Http.SendAsync(request, stop);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>(stop);
        if (!response.IsSuccessStatusCode)
            throw new HttpRequestException($"{(int)response.StatusCode} {Error(body)}");
        if (body.GetProperty("status").GetString() != "completed") return null;
        return body.GetProperty("steps").EnumerateArray()
            .Where(s => s.GetProperty("type").GetString() == "model_output")
            .SelectMany(s => s.GetProperty("content").EnumerateArray())
            .Where(c => c.GetProperty("type").GetString() == "text")
            .Select(c => c.GetProperty("text").GetString()).LastOrDefault();
    }

    /// <summary>Google sends the error as an object, or as a list with one object.</summary>
    private static string? Error(JsonElement body)
    {
        if (body.ValueKind == JsonValueKind.Array && body.GetArrayLength() > 0) body = body[0];
        return body.ValueKind == JsonValueKind.Object && body.TryGetProperty("error", out var error)
            && error.ValueKind == JsonValueKind.Object && error.TryGetProperty("message", out var message) ? message.GetString() : "";
    }
}
