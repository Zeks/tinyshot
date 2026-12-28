// Top-level windows, topmost-first, as virtual-screen DIP rects.
// Compiled once at build time by scripts/make-topwindows.mjs (csc.exe):
// PowerShell Add-Type trips Kaspersky PDM:Exploit.Win32.Generic, so the
// runtime must not compile C# (Q78). Usage: TopWindows.exe <ownPid>
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public static class TopWindows
{
    public delegate bool EnumWindowsProc(IntPtr h, IntPtr l);

    [StructLayout(LayoutKind.Sequential)]
    public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }

    [DllImport("user32.dll")] static extern bool EnumWindows(EnumWindowsProc cb, IntPtr l);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, ref RECT r);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder sb, int max);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder sb, int max);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, ref uint pid);
    [DllImport("user32.dll")] static extern ushort GetDpiForWindow(IntPtr h);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int attr, ref RECT r, int size);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int attr, ref int v, int size);

    static readonly string[] Exclude = { "Progman", "Shell_TrayWnd", "Shell_SecondaryTrayWnd", "DV2ControlHost", "Windows.UI.Core.CoreWindow", "WorkerW" };
    static readonly List<string> Json = new List<string>();
    static int OwnPid;

    static string JsonEscape(string s)
    {
        var sb = new StringBuilder();
        foreach (char c in s)
        {
            if (c == '"' || c == '\\') sb.Append('\\').Append(c);
            else if (c < 0x20) sb.Append("\\u").Append(((int)c).ToString("x4"));
            else sb.Append(c);
        }
        return sb.ToString();
    }

    static bool Callback(IntPtr h, IntPtr l)
    {
        if (!IsWindowVisible(h) || IsIconic(h)) return true;
        uint pid = 0;
        GetWindowThreadProcessId(h, ref pid);
        if ((int)pid == OwnPid) return true;
        var titleSb = new StringBuilder(256);
        GetWindowText(h, titleSb, 256);
        string title = titleSb.ToString();
        if (title.Length == 0) return true;
        var classSb = new StringBuilder(256);
        GetClassName(h, classSb, 256);
        foreach (string ex in Exclude) if (classSb.ToString() == ex) return true;
        int cloaked = 0;
        DwmGetWindowAttribute(h, 14, ref cloaked, 4); // DWMWA_CLOAKED
        if (cloaked != 0) return true;
        var r = new RECT();
        bool ok = DwmGetWindowAttribute(h, 9, ref r, Marshal.SizeOf(typeof(RECT))) == 0; // DWMWA_EXTENDED_FRAME_BOUNDS
        if (!ok && !GetWindowRect(h, ref r)) return true;
        int w = r.Right - r.Left, ht = r.Bottom - r.Top;
        if (w < 10 || ht < 10) return true;
        ushort dpi = 0;
        try { dpi = GetDpiForWindow(h); } catch { }
        double f = dpi > 0 ? 96.0 / dpi : 1.0; // physical px -> virtual-screen DIP
        Json.Add(string.Format("{{\"x\":{0},\"y\":{1},\"width\":{2},\"height\":{3},\"title\":\"{4}\"}}",
            (int)Math.Round(r.Left * f), (int)Math.Round(r.Top * f),
            (int)Math.Round(w * f), (int)Math.Round(ht * f), JsonEscape(title)));
        return true;
    }

    public static int Main(string[] args)
    {
        int.TryParse(args.Length > 0 ? args[0] : "", out OwnPid);
        EnumWindows(Callback, IntPtr.Zero);
        Console.WriteLine("[" + string.Join(",", Json.ToArray()) + "]");
        return 0;
    }
}
