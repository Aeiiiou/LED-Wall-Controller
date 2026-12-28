using System.Diagnostics;
using System.Runtime.InteropServices;

namespace WallControl.Helper;

/// <param name="Covered">For browsers and similar apps, which stop drawing while other windows fully cover them.</param>
/// <param name="Page">For browsers, where the web page is, without tabs and address bar.</param>
internal sealed record WindowInfo(long Hwnd, string Title, string App, string Exe, bool Minimized, bool Covered, PageArea? Page);

/// <summary>Part of a window, as fractions of its width and height.</summary>
internal sealed record PageArea(double X, double Y, double Width, double Height);

/// <summary>Finds the windows a person would recognise as open apps, as Alt+Tab does.</summary>
internal sealed class WindowList(uint ignoredProcessId, Func<nint, bool> isManaged)
{
    private readonly Dictionary<string, string> appNames = new(StringComparer.OrdinalIgnoreCase);

    public List<WindowInfo> Read()
    {
        var handles = Handles();
        return [.. handles.Where(h => !isManaged(h) && IsApp(h)).Select(h => Describe(h, handles)).OfType<WindowInfo>()];
    }

    /// <summary>Every top-level window, visible or not, from front to back.</summary>
    public static unsafe List<nint> Handles()
    {
        var handles = new List<nint>();
        var pin = GCHandle.Alloc(handles);
        try { Native.EnumWindows(&Collect, GCHandle.ToIntPtr(pin)); }
        finally { pin.Free(); }
        return handles;
    }

    [UnmanagedCallersOnly]
    private static int Collect(nint hwnd, nint param)
    {
        ((List<nint>)GCHandle.FromIntPtr(param).Target!).Add(hwnd);
        return 1;
    }

    private static bool IsApp(nint hwnd)
    {
        if (!Native.IsWindowVisible(hwnd)) return false;
        var style = (long)Native.GetWindowLongPtr(hwnd, Native.GWL_EXSTYLE);
        if ((style & Native.WS_EX_TOOLWINDOW) != 0) return false;
        if (Native.GetWindow(hwnd, Native.GW_OWNER) != 0 && (style & Native.WS_EX_APPWINDOW) == 0) return false;
        return !IsCloaked(hwnd);
    }

    /// <summary>Suspended Store apps, and windows on other virtual desktops.</summary>
    private static bool IsCloaked(nint hwnd) =>
        Native.DwmGetWindowAttribute(hwnd, Native.DWMWA_CLOAKED, out int cloaked, sizeof(int)) == 0 && cloaked != 0;

    private WindowInfo? Describe(nint hwnd, List<nint> frontToBack)
    {
        var title = ReadTitle(hwnd);
        Native.GetWindowThreadProcessId(hwnd, out var processId);
        if (title.Length == 0 || processId == ignoredProcessId) return null;
        var exe = ReadExePath(processId);
        // The desktop itself is a window of Explorer.
        if (title == "Program Manager" && exe.EndsWith(@"\explorer.exe", StringComparison.OrdinalIgnoreCase)) return null;
        var minimized = Native.IsIconic(hwnd);
        var chromium = !minimized && IsChromium(hwnd);
        return new WindowInfo(
            hwnd, title, AppName(exe), exe, minimized, chromium && IsCovered(hwnd, frontToBack), chromium ? FindPage(hwnd) : null);
    }

    private static Native.Rect? Frame(nint hwnd) =>
        Native.DwmGetWindowAttribute(hwnd, Native.DWMWA_EXTENDED_FRAME_BOUNDS, out Native.Rect frame, 16) == 0
            && frame.Width > 0 && frame.Height > 0 ? frame : null;

    /// <summary>Chrome, Edge, and apps built on Chromium.</summary>
    private static unsafe bool IsChromium(nint hwnd)
    {
        var buffer = stackalloc char[32];
        return new string(buffer, 0, Native.GetClassName(hwnd, buffer, 32)).StartsWith("Chrome_WidgetWin", StringComparison.Ordinal);
    }

    /// <summary>Chromium marks the page with a child window, which it takes away while the window is covered.</summary>
    private static PageArea? FindPage(nint hwnd)
    {
        if (Frame(hwnd) is not { } frame) return null;
        Native.Rect? largest = null;
        for (nint child = 0; (child = Native.FindWindowEx(hwnd, child, "Chrome_RenderWidgetHostHWND", null)) != 0;)
        {
            if (!Native.IsWindowVisible(child) || !Native.GetWindowRect(child, out var r) || r.Width <= 0 || r.Height <= 0) continue;
            if (largest is not { } l || (long)r.Width * r.Height > (long)l.Width * l.Height) largest = r;
        }
        if (largest is not { } page) return null;
        double left = Math.Max(page.Left, frame.Left), top = Math.Max(page.Top, frame.Top);
        double right = Math.Min(page.Right, frame.Right), bottom = Math.Min(page.Bottom, frame.Bottom);
        if (right <= left || bottom <= top) return null;
        return new PageArea(
            Math.Round((left - frame.Left) / frame.Width, 5), Math.Round((top - frame.Top) / frame.Height, 5),
            Math.Round((right - left) / frame.Width, 5), Math.Round((bottom - top) / frame.Height, 5));
    }

    /// <summary>Follows Chromium's own rule: only solid windows in front count.</summary>
    private static bool IsCovered(nint hwnd, List<nint> frontToBack)
    {
        if (Frame(hwnd) is not { } frame) return false;
        var visible = Native.CreateRectRgn(frame.Left, frame.Top, frame.Right, frame.Bottom);
        try
        {
            foreach (var other in frontToBack)
            {
                if (other == hwnd) return false;
                const long SeeThrough = Native.WS_EX_LAYERED | Native.WS_EX_TRANSPARENT | Native.WS_EX_TOOLWINDOW;
                if (!Native.IsWindowVisible(other) || Native.IsIconic(other) || IsCloaked(other)) continue;
                if (((long)Native.GetWindowLongPtr(other, Native.GWL_EXSTYLE) & SeeThrough) != 0 || Frame(other) is not { } r) continue;
                var region = Native.CreateRectRgn(r.Left, r.Top, r.Right, r.Bottom);
                var left = Native.CombineRgn(visible, visible, region, Native.RGN_DIFF);
                Native.DeleteObject(region);
                if (left == Native.NULLREGION) return true;
            }
            return false;
        }
        finally { Native.DeleteObject(visible); }
    }

    private static unsafe string ReadTitle(nint hwnd)
    {
        var buffer = stackalloc char[512];
        return new string(buffer, 0, Native.GetWindowText(hwnd, buffer, 512)).Trim();
    }

    private static unsafe string ReadExePath(uint processId)
    {
        var process = Native.OpenProcess(Native.PROCESS_QUERY_LIMITED_INFORMATION, false, processId);
        if (process == 0) return "";
        try
        {
            var buffer = stackalloc char[1024];
            var size = 1024;
            return Native.QueryFullProcessImageName(process, 0, buffer, ref size) ? new string(buffer, 0, size) : "";
        }
        finally { Native.CloseHandle(process); }
    }

    private string AppName(string exe)
    {
        if (exe.Length == 0) return "";
        if (appNames.TryGetValue(exe, out var known)) return known;
        var name = "";
        // Store apps all run inside this host, so its name says nothing.
        if (!exe.EndsWith(@"\ApplicationFrameHost.exe", StringComparison.OrdinalIgnoreCase))
        {
            try { name = FileVersionInfo.GetVersionInfo(exe).FileDescription?.Trim() ?? ""; }
            catch (IOException) { }
            if (name.Length == 0) name = Path.GetFileNameWithoutExtension(exe);
        }
        return appNames[exe] = name;
    }
}
