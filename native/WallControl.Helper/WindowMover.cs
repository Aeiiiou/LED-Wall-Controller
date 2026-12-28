using System.Runtime.InteropServices;

namespace WallControl.Helper;

/// <summary>An error whose message is written for the person using the app.</summary>
internal sealed class HelperException(string message) : Exception(message);

/// <summary>Moves windows to the wall and remembers how to put each one back.</summary>
internal sealed class WindowMover
{
    private readonly record struct Original(Native.Placement Placement, Native.Rect Rect);

    private readonly Dictionary<nint, Original> moved = [];

    /// <summary>Fills the display that contains the given area, in real pixels.</summary>
    public void Move(nint hwnd, Native.Rect wall)
    {
        RequireUsable(hwnd);
        var monitor = Native.MonitorFromRect(wall, Native.MONITOR_DEFAULTTONULL);
        if (monitor == 0) throw new HelperException("The LED wall display is not connected.");

        if (!moved.ContainsKey(hwnd)) moved[hwnd] = Read(hwnd);
        try
        {
            // Leave the minimized or maximized state first, since either one pins it to its old display.
            var placement = moved[hwnd].Placement;
            placement.ShowCmd = Native.SW_SHOWNOACTIVATE;
            Check(Native.SetWindowPlacement(hwnd, placement));

            var style = (long)Native.GetWindowLongPtr(hwnd, Native.GWL_STYLE);
            var resizable = (style & Native.WS_THICKFRAME) != 0;
            Check(Native.GetWindowRect(hwnd, out var now));
            var width = resizable ? wall.Width : now.Width;
            var height = resizable ? wall.Height : now.Height;
            var x = wall.Left + (wall.Width - width) / 2;
            var y = wall.Top + (wall.Height - height) / 2;
            const uint flags = Native.SWP_NOZORDER | Native.SWP_NOACTIVATE;
            Check(Native.SetWindowPos(hwnd, 0, x, y, width, height, flags));
            // Arriving on a display with other scaling can make the app resize itself.
            Check(Native.SetWindowPos(hwnd, 0, x, y, width, height, flags));
            if (resizable && (style & Native.WS_MAXIMIZEBOX) != 0) Native.ShowWindow(hwnd, Native.SW_MAXIMIZE);

            if (Native.MonitorFromWindow(hwnd, Native.MONITOR_DEFAULTTONEAREST) != monitor)
                throw new HelperException("This app would not move to the LED wall. Mirror it instead.");
        }
        catch (HelperException)
        {
            TryReturn(hwnd);
            throw;
        }
    }

    /// <summary>Puts a window back exactly where it was. Does nothing if it was never moved or has closed.</summary>
    public void Return(nint hwnd)
    {
        if (!moved.Remove(hwnd, out var original) || !Native.IsWindow(hwnd)) return;
        var placement = original.Placement;
        if (placement.ShowCmd == Native.SW_SHOWMINIMIZED)
        {
            // Minimizing straight from maximized would make it reopen maximized.
            Check(Native.SetWindowPlacement(hwnd, placement with { ShowCmd = Native.SW_SHOWNOACTIVATE }));
            placement.ShowCmd = Native.SW_SHOWMINNOACTIVE;
        }
        else if (placement.ShowCmd != Native.SW_MAXIMIZE) placement.ShowCmd = Native.SW_SHOWNOACTIVATE;
        Check(Native.SetWindowPlacement(hwnd, placement));
        if (placement.ShowCmd != Native.SW_SHOWNOACTIVATE) return;
        // A snapped window's real position differs from its saved normal position.
        var rect = original.Rect;
        for (var i = 0; i < 2; i++)
            Check(Native.SetWindowPos(hwnd, 0, rect.Left, rect.Top, rect.Width, rect.Height, Native.SWP_NOZORDER | Native.SWP_NOACTIVATE));
    }

    public void ReturnAll()
    {
        foreach (var hwnd in moved.Keys.ToArray()) TryReturn(hwnd);
    }

    /// <summary>Un-minimizes a window without taking focus, since a minimized one has no picture to mirror.</summary>
    public static void Reveal(nint hwnd)
    {
        RequireUsable(hwnd);
        if (Native.IsIconic(hwnd)) Native.ShowWindow(hwnd, Native.SW_SHOWNOACTIVATE);
    }

    private void TryReturn(nint hwnd)
    {
        try { Return(hwnd); }
        catch (HelperException) { }
    }

    private static Original Read(nint hwnd)
    {
        var placement = new Native.Placement { Length = Marshal.SizeOf<Native.Placement>() };
        Check(Native.GetWindowPlacement(hwnd, ref placement));
        Check(Native.GetWindowRect(hwnd, out var rect));
        return new Original(placement, rect);
    }

    private static void RequireUsable(nint hwnd)
    {
        if (!Native.IsWindow(hwnd)) throw new HelperException("This app is no longer open.");
        // Moving a frozen window would freeze the helper too.
        if (Native.IsHungAppWindow(hwnd)) throw new HelperException("This app is not responding.");
    }

    private static void Check(bool succeeded)
    {
        if (succeeded) return;
        throw new HelperException(Marshal.GetLastPInvokeError() == Native.ERROR_ACCESS_DENIED
            ? "Windows won’t let WallControl move this app, probably because it runs as administrator. Mirror it instead."
            : "This app could not be moved. Mirror it instead.");
    }
}
