using System.Collections.Concurrent;
using System.Diagnostics;
using System.Runtime.InteropServices;

namespace WallControl.Helper;

/// <param name="Show">The id the app gave this show.</param>
/// <param name="Closed">The show is gone, for example because PowerPoint was closed.</param>
/// <param name="NextImage">Path of a picture of the next slide, or null on the last one.</param>
internal sealed record SlideStatus(string Show, bool Closed, int Slide = 0, int Count = 0, string Notes = "", string? NextImage = null);

/// <summary>
/// Runs PowerPoint slide shows for the app. Each audience window is kept off every screen,
/// at the size of the wall, where it can be mirrored but never appears by itself.
/// All PowerPoint calls happen on one thread, as Office requires.
/// </summary>
internal sealed class SlideShows : IDisposable
{
    private const string AudienceClass = "screenClass";
    private const int MsoTrue = -1;
    private const int MsoFalse = 0;
    private const int DisableMacros = 3;
    private const int NoAlerts = 1;
    private const int ShowTypeSpeaker = 1;
    private const int StateRunning = 1;
    private const int StatePaused = 2;
    private const int BodyPlaceholder = 2;
    /// <summary>"Object does not exist"</summary>
    private const uint ObjectGone = 0x80048010;
    private static readonly TimeSpan PollInterval = TimeSpan.FromMilliseconds(400);
    private static readonly TimeSpan BusyLimit = TimeSpan.FromSeconds(8);

    private sealed class Show(string id, dynamic deck, dynamic window, nint hwnd, string folder)
    {
        public readonly string Id = id;
        public readonly dynamic Deck = deck;
        public readonly dynamic Window = window;
        public readonly nint Hwnd = hwnd;
        public readonly string Folder = folder;
        public SlideStatus? Last;
        /// <summary>Slides may advance by themselves only while the show is live.</summary>
        public bool Live;
    }

    private readonly BlockingCollection<Action> work = [];
    private readonly Dictionary<string, Show> shows = [];
    private readonly ConcurrentDictionary<nint, bool> owned = new();
    private readonly Action<SlideStatus> report;
    private readonly Thread thread;
    private readonly string temp = Path.Combine(Path.GetTempPath(), $"WallControl-{Environment.ProcessId}");
    private dynamic? app;

    public SlideShows(Action<SlideStatus> report)
    {
        this.report = report;
        thread = new Thread(Run) { Name = "PowerPoint" };
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
    }

    /// <summary>Whether this is an audience window the app is already looking after.</summary>
    public bool Owns(nint hwnd) => owned.ContainsKey(hwnd);

    public void Post(Request request, Action<string?, long> reply) => work.Add(() =>
    {
        try { reply(null, Do(request)); }
        catch (HelperException e) { reply(e.Message, 0); }
        catch (Exception e) when (e is COMException or Microsoft.CSharp.RuntimeBinder.RuntimeBinderException or InvalidComObjectException or IOException)
        {
            Console.Error.WriteLine($"{request.Cmd}: {e.GetType().Name} {e.HResult:X8} {e.Message}");
            reply(IsBusy(e) ? "PowerPoint is busy. Check whether it is showing a message." : "PowerPoint could not do that.", 0);
        }
    });

    /// <summary>
    /// Closes every show, and PowerPoint too unless someone is using it. Waits for a deck that is
    /// still opening, or an invisible PowerPoint would be left running.
    /// </summary>
    public void Dispose()
    {
        work.CompleteAdding();
        thread.Join(TimeSpan.FromSeconds(90));
        work.Dispose();
    }

    private void Run()
    {
        while (!work.IsCompleted)
        {
            if (work.TryTake(out var action, PollInterval)) action();
            foreach (var show in shows.Values.ToArray()) Poll(show);
        }
        foreach (var id in shows.Keys.ToArray()) Close(id);
        DeleteFolder(temp);
    }

    private long Do(Request request)
    {
        switch (request.Cmd)
        {
            case "show-open": return Open(request.Show, request.Path, request.Width, request.Height);
            case "show-close": Close(request.Show); return 0;
        }
        if (!shows.TryGetValue(request.Show, out var show)) throw new HelperException("This presentation is no longer open.");
        if (request.Cmd == "show-resize") Park(show.Hwnd, request.Width, request.Height);
        else if (request.Cmd == "show-control") Control(show, request.Action);
        return 0;
    }

    private long Open(string id, string path, int width, int height)
    {
        if (!File.Exists(path)) throw new HelperException("The presentation file can’t be found.");
        // Show a copy. PowerPoint treats the same file as the same presentation, so using the
        // original would clash with a second show of it, or with someone editing it.
        var folder = Path.Combine(temp, Guid.NewGuid().ToString("N"));
        dynamic? deck = null;
        try
        {
            var copy = Copy(path, folder);
            var powerPoint = Connect();
            deck = OpenDeck(powerPoint, copy);
            if (deck.Slides.Count == 0) throw new HelperException("This presentation has no slides.");
            var settings = deck.SlideShowSettings;
            settings.ShowType = ShowTypeSpeaker;
            // The app has its own controls. PowerPoint's would cover the laptop screen.
            settings.ShowPresenterView = MsoFalse;
            StayOnLastSlide(deck);
            // It is only a copy, so there must never be anything to ask about saving.
            deck.Saved = MsoTrue;

            var before = AudienceWindows().ToHashSet();
            var front = Native.GetForegroundWindow();
            using var done = new CancellationTokenSource();
            // PowerPoint creates the window already covering a screen, maybe the wall, so move it
            // within the same frame. Sleeping even once here would let it be seen.
            var catching = new Thread(() =>
            {
                while (!done.IsCancellationRequested)
                {
                    foreach (var h in AudienceWindows())
                        if (!before.Contains(h) && owned.TryAdd(h, true)) Park(h, width, height);
                    Thread.Yield();
                }
            }) { Priority = ThreadPriority.Highest };
            catching.Start();
            dynamic window;
            try { window = settings.Run(); }
            finally { done.Cancel(); catching.Join(); }

            var hwnd = AudienceWindows().FirstOrDefault(h => !before.Contains(h));
            if (hwnd == 0) throw new HelperException("PowerPoint did not start the slide show.");
            owned[hwnd] = true;
            Park(hwnd, width, height);
            // Nobody can see this window, so it must not hold the keyboard focus.
            if (Native.GetForegroundWindow() == hwnd) Native.SetForegroundWindow(front);

            var show = new Show(id, deck, window, hwnd, folder);
            shows[id] = show;
            HoldTimedSlide(show);
            return hwnd;
        }
        catch
        {
            if (deck is not null) CloseDeck(deck);
            DeleteFolder(folder);
            QuitIfUnused();
            throw;
        }
    }

    private static string Copy(string path, string folder)
    {
        Directory.CreateDirectory(folder);
        var copy = Path.Combine(folder, Path.GetFileName(path));
        try
        {
            // Allows for the file being open in PowerPoint, unlike File.Copy.
            using var source = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            using var target = File.Create(copy);
            source.CopyTo(target);
            return copy;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            throw new HelperException("The presentation file could not be read.");
        }
    }

    private static void DeleteFolder(string folder)
    {
        try { if (Directory.Exists(folder)) Directory.Delete(folder, true); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }

    private dynamic Connect()
    {
        if (app is not null)
        {
            try { _ = app.Presentations.Count; return app; }
            catch (Exception e) when (e is COMException or InvalidComObjectException) { app = null; }
        }
        var type = Type.GetTypeFromProgID("PowerPoint.Application")
            ?? throw new HelperException("PowerPoint is not installed on this computer.");
        app = Activator.CreateInstance(type) ?? throw new HelperException("PowerPoint could not be started.");
        return app;
    }

    private static dynamic OpenDeck(dynamic powerPoint, string path)
    {
        int security = powerPoint.AutomationSecurity, alerts = powerPoint.DisplayAlerts;
        powerPoint.AutomationSecurity = DisableMacros;
        powerPoint.DisplayAlerts = NoAlerts;
        try
        {
            // The made-up password is ignored by normal files. It makes a protected one fail
            // instead of waiting forever behind a password prompt nobody can see.
            return WhenFree(() => powerPoint.Presentations.Open($"{path}::WallControl::", MsoTrue, MsoFalse, MsoFalse));
        }
        catch (COMException e) when (!IsBusy(e))
        {
            Console.Error.WriteLine($"open: {e.HResult:X8} {e.Message}");
            throw new HelperException("PowerPoint could not open this file. It may be damaged or password protected.");
        }
        finally
        {
            powerPoint.AutomationSecurity = security;
            powerPoint.DisplayAlerts = alerts;
        }
    }

    private static void Control(Show show, string action)
    {
        var view = show.Window.View;
        switch (action)
        {
            case "next":
                // Stop at the last step of the last slide, before PowerPoint's black end screen.
                if (!IsAtEnd(show)) view.Next();
                break;
            case "previous": view.Previous(); break;
            case "first": view.First(); break;
            case "run": show.Live = true; break;
            case "pause": show.Live = false; break;
            default: throw new HelperException("Unknown command.");
        }
        HoldTimedSlide(show);
    }

    /// <summary>
    /// Pauses a slide that would advance by itself, unless the show is live. Others are left
    /// running, since pausing also interrupts animations, and the next click only finishes them.
    /// </summary>
    private static void HoldTimedSlide(Show show)
    {
        var view = show.Window.View;
        var hold = !show.Live && (int)view.Slide.SlideShowTransition.AdvanceOnTime != MsoFalse;
        var wanted = hold ? StatePaused : StateRunning;
        if ((int)view.State is StateRunning or StatePaused && (int)view.State != wanted) view.State = wanted;
    }

    /// <summary>Keeps a timed deck from running into PowerPoint's black end screen. Changes only the copy.</summary>
    private static void StayOnLastSlide(dynamic deck)
    {
        if ((int)deck.SlideShowSettings.LoopUntilStopped != MsoFalse) return;
        for (int i = deck.Slides.Count; i > 0; i--)
        {
            var transition = deck.Slides[i].SlideShowTransition;
            if ((int)transition.Hidden != MsoFalse) continue;
            transition.AdvanceOnTime = MsoFalse;
            return;
        }
    }

    private static bool IsAtEnd(Show show)
    {
        if ((int)show.Deck.SlideShowSettings.LoopUntilStopped != MsoFalse) return false;
        var view = show.Window.View;
        return NextSlide(show, (int)view.Slide.SlideIndex) == 0 && (int)view.GetClickIndex() >= (int)view.GetClickCount();
    }

    /// <summary>The next slide that isn't hidden, or 0.</summary>
    private static int NextSlide(Show show, int from)
    {
        int count = show.Deck.Slides.Count;
        for (var i = from + 1; i <= count; i++)
            if ((int)show.Deck.Slides[i].SlideShowTransition.Hidden == MsoFalse) return i;
        return 0;
    }

    private void Poll(Show show)
    {
        if (!Native.IsWindow(show.Hwnd))
        {
            Close(show.Id);
            report(new SlideStatus(show.Id, true));
            return;
        }
        try
        {
            var view = show.Window.View;
            int count = show.Deck.Slides.Count;
            int slide = view.Slide.SlideIndex;
            if (show.Last?.Slide == slide) return;
            show.Last = new SlideStatus(show.Id, false, slide, count, ReadNotes(show.Deck.Slides[slide]), Picture(show, NextSlide(show, slide)));
            report(show.Last);
        }
        catch (Exception e) when (e is COMException or Microsoft.CSharp.RuntimeBinder.RuntimeBinderException)
        {
            // Busy, or closing. The next poll tells which.
        }
    }

    private static string ReadNotes(dynamic slide)
    {
        foreach (var shape in slide.NotesPage.Shapes.Placeholders)
            if ((int)shape.PlaceholderFormat.Type == BodyPlaceholder) return ((string)shape.TextFrame.TextRange.Text).Replace('\r', '\n').Replace('\v', '\n');
        return "";
    }

    private static string? Picture(Show show, int slide)
    {
        if (slide == 0) return null;
        var path = Path.Combine(show.Folder, $"{slide}.png");
        if (File.Exists(path)) return path;
        double width = show.Deck.PageSetup.SlideWidth, height = show.Deck.PageSetup.SlideHeight;
        show.Deck.Slides[slide].Export(path, "PNG", 480, (int)Math.Round(480 * height / width));
        return path;
    }

    private void Close(string id)
    {
        if (!shows.Remove(id, out var show)) return;
        CloseDeck(show.Deck, show);
        owned.TryRemove(show.Hwnd, out _);
        DeleteFolder(show.Folder);
        QuitIfUnused();
    }

    /// <summary>
    /// Marks the copy as saved first: PowerPoint closes it by itself when its show ends, and would
    /// otherwise ask whether to save changes, then do nothing else until someone answers.
    /// </summary>
    private static void CloseDeck(dynamic deck, Show? show = null)
    {
        try
        {
            WhenFree(() =>
            {
                deck.Saved = MsoTrue;
                if (show is not null && Native.IsWindow(show.Hwnd)) show.Window.View.Exit();
                deck.Close();
                return true;
            });
        }
        catch (COMException e) when ((uint)e.HResult == ObjectGone) { }
        catch (Exception e) when (e is COMException or Microsoft.CSharp.RuntimeBinder.RuntimeBinderException)
        {
            Console.Error.WriteLine($"Could not close a presentation: {e.HResult:X8} {e.Message}");
        }
    }

    private void QuitIfUnused()
    {
        if (app is null || shows.Count > 0) return;
        // It is visible if a person opened it, even with no presentation.
        try { if ((int)app.Visible == MsoFalse && (int)app.Presentations.Count == 0) app.Quit(); }
        catch (Exception e) when (e is COMException or Microsoft.CSharp.RuntimeBinder.RuntimeBinderException) { }
        app = null;
        // PowerPoint stays running until every reference to it is gone.
        GC.Collect();
        GC.WaitForPendingFinalizers();
    }

    private static T WhenFree<T>(Func<T> call)
    {
        var since = Stopwatch.StartNew();
        while (true)
        {
            try { return call(); }
            catch (COMException e) when (IsBusy(e) && since.Elapsed < BusyLimit) { Thread.Sleep(200); }
        }
    }

    /// <summary>RPC_E_CALL_REJECTED and RPC_E_SERVERCALL_RETRYLATER</summary>
    private static bool IsBusy(Exception e) => (uint)e.HResult is 0x80010001 or 0x8001010A;

    private static void Park(nint hwnd, int width, int height)
    {
        var x = Native.GetSystemMetrics(Native.SM_XVIRTUALSCREEN) - width - 200;
        var y = Native.GetSystemMetrics(Native.SM_YVIRTUALSCREEN);
        Native.SetWindowPos(hwnd, 0, x, y, width, height, Native.SWP_NOZORDER | Native.SWP_NOACTIVATE | Native.SWP_NOSENDCHANGING);
    }

    private static List<nint> AudienceWindows()
    {
        var found = new List<nint>();
        for (nint h = 0; (h = Native.FindWindowEx(0, h, AudienceClass, null)) != 0;) found.Add(h);
        return found;
    }
}
