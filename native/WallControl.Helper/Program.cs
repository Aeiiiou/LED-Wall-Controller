using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace WallControl.Helper;

internal sealed record Request(int Id, string Cmd, long Hwnd, int X, int Y, int Width, int Height);
internal sealed record Reply(int Id, string? Error, bool Closed = false);
internal sealed record WindowsEvent(List<WindowInfo> Windows);

[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase)]
[JsonSerializable(typeof(Request))]
[JsonSerializable(typeof(Reply))]
[JsonSerializable(typeof(WindowsEvent))]
internal sealed partial class Json : JsonSerializerContext;

/// <summary>
/// Reads one JSON request per line on stdin. Writes one JSON object per line on stdout:
/// a reply to each request, and the window list whenever it changes.
/// The only argument is the process id of the app, whose own windows are left out.
/// </summary>
internal static class Program
{
    private static readonly TimeSpan PollInterval = TimeSpan.FromSeconds(1);
    private static readonly Json Context = new(new JsonSerializerOptions
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping
    });
    private static readonly Lock WriteLock = new();
    private static StreamWriter output = null!;

    private static async Task<int> Main(string[] args)
    {
        if (args.Length != 1 || !uint.TryParse(args[0], out var appProcessId)) return 2;
        output = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)) { AutoFlush = true };
        using var input = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false));
        using var stopping = new CancellationTokenSource();
        var watching = WatchWindows(new WindowList(appProcessId), stopping.Token);
        var mover = new WindowMover();
        try
        {
            while (await input.ReadLineAsync() is { } line) Handle(line, mover);
        }
        catch (IOException) { }
        finally
        {
            // The app closed or crashed. Leave nobody's window stranded on the wall.
            mover.ReturnAll();
            stopping.Cancel();
        }
        await watching;
        return 0;
    }

    private static void Handle(string line, WindowMover mover)
    {
        Request? request;
        try { request = JsonSerializer.Deserialize(line, Context.Request); }
        catch (JsonException) { return; }
        if (request is null) return;

        string? error = null;
        var closed = false;
        var hwnd = (nint)request.Hwnd;
        try
        {
            switch (request.Cmd)
            {
                case "move":
                    mover.Move(hwnd, new Native.Rect
                    {
                        Left = request.X, Top = request.Y, Right = request.X + request.Width, Bottom = request.Y + request.Height
                    });
                    break;
                case "return": mover.Return(hwnd); break;
                case "reveal": WindowMover.Reveal(hwnd); break;
                case "check": closed = !Native.IsWindow(hwnd); break;
                default: error = "Unknown command."; break;
            }
        }
        catch (HelperException e) { error = e.Message; }
        Write(JsonSerializer.Serialize(new Reply(request.Id, error, closed), Context.Reply));
    }

    private static async Task WatchWindows(WindowList list, CancellationToken stopping)
    {
        List<WindowInfo>? last = null;
        try
        {
            while (true)
            {
                // Sorted, so bringing a window to the front is not a change.
                var windows = list.Read().OrderBy(w => w.App, StringComparer.OrdinalIgnoreCase).ThenBy(w => w.Hwnd).ToList();
                if (last is null || !windows.SequenceEqual(last))
                {
                    last = windows;
                    Write(JsonSerializer.Serialize(new WindowsEvent(windows), Context.WindowsEvent));
                }
                await Task.Delay(PollInterval, stopping);
            }
        }
        catch (OperationCanceledException) { }
    }

    private static void Write(string line)
    {
        try { lock (WriteLock) output.WriteLine(line); }
        catch (IOException) { }
    }
}
