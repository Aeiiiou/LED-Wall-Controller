using System.Diagnostics;
using System.Runtime.InteropServices;

namespace WallControl.Helper;

internal sealed record WindowInfo(long Hwnd, string Title, string App, string Exe, bool Minimized);

/// <summary>Finds the windows a person would recognise as open apps, as Alt+Tab does.</summary>
internal sealed class WindowList(uint ignoredProcessId)
{
    private readonly Dictionary<string, string> appNames = new(StringComparer.OrdinalIgnoreCase);

    public unsafe List<WindowInfo> Read()
    {
        var handles = new List<nint>();
        var pin = GCHandle.Alloc(handles);
        try { Native.EnumWindows(&Collect, GCHandle.ToIntPtr(pin)); }
        finally { pin.Free(); }
        return [.. handles.Where(IsApp).Select(Describe).OfType<WindowInfo>()];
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
        // Cloaked: suspended Store apps and windows on other virtual desktops.
        return Native.DwmGetWindowAttribute(hwnd, Native.DWMWA_CLOAKED, out var cloaked, sizeof(int)) != 0 || cloaked == 0;
    }

    private WindowInfo? Describe(nint hwnd)
    {
        var title = ReadTitle(hwnd);
        Native.GetWindowThreadProcessId(hwnd, out var processId);
        if (title.Length == 0 || processId == ignoredProcessId) return null;
        var exe = ReadExePath(processId);
        // The desktop itself is a window of Explorer.
        if (title == "Program Manager" && exe.EndsWith(@"\explorer.exe", StringComparison.OrdinalIgnoreCase)) return null;
        return new WindowInfo(hwnd, title, AppName(exe), exe, Native.IsIconic(hwnd));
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
