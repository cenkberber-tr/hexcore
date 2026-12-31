# Films the client's window while you play and keeps the frames where a part of it blinks: gone and
# back within a few frames. For the blinking parts of Hexcore in the client (HANDOFF.md, 0.3.4).
# A screenshot over the debugging port draws everything anew and never shows it; this reads what the
# window really presents (PrintWindow, flag 3). It never touches the game: it waits while the game is in front.
#
#   powershell -ExecutionPolicy Bypass -File scripts\film-blink.ps1
#
# Stop it with Ctrl+C. Pictures and blinks.txt go to a new folder on the desktop. They show your
# client as it was, names and chat included, and are sent nowhere.
param([int]$Minutes = 120, [int]$MaxBlinks = 25)
$ErrorActionPreference = "Stop"

Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Text;

/// Finds cells of a picture that change a lot and are back as they were within a few frames.
public class BlinkFinder {
    public const int Cell = 16, Keep = 8;
    const int Points = 8, Big = 60, Same = 12, MinCells = 6;
    readonly int w, h, cols, rows;
    readonly byte[][] past = new byte[Keep][];
    int n;
    public int Left, Top, Right, Bottom, Cells, Back;

    public BlinkFinder(int width, int height) {
        w = width; h = height; cols = w / Cell; rows = h / Cell;
        for (int i = 0; i < Keep; i++) past[i] = new byte[cols * rows * Points];
    }

    /// Eight points of each cell, spread over it, as brightness. "pixels": 32 bits each.
    void Read(int[] pixels, byte[] into) {
        int o = 0;
        for (int r = 0; r < rows; r++)
            for (int c = 0; c < cols; c++)
                for (int p = 0; p < Points; p++) {
                    int v = pixels[(r * Cell + p * 2) * w + c * Cell + (p * 6 + 1) % Cell];
                    into[o++] = (byte)((((v >> 16) & 255) * 3 + ((v >> 8) & 255) * 6 + (v & 255)) / 10);
                }
    }

    static int Apart(byte[] a, byte[] b, int at) {
        int sum = 0;
        for (int p = 0; p < Points; p++) sum += Math.Abs(a[at + p] - b[at + p]);
        return sum;
    }

    /// True when this frame brings back what was away: Back frames ago the picture was the same.
    public bool Add(int[] pixels) {
        byte[] now = past[n % Keep];
        Read(pixels, now);
        n++;
        Cells = 0; Back = 0; Left = w; Top = h; Right = 0; Bottom = 0;
        if (n < 3) return false;
        byte[] before = past[(n - 2) % Keep];
        for (int i = 0; i < cols * rows; i++) {
            int at = i * Points;
            if (Apart(now, before, at) < Big) continue;
            for (int k = 2; k < Keep && k < n; k++) {
                if (Apart(now, past[(n - 1 - k) % Keep], at) > Same) continue;
                Cells++;
                Back = Math.Max(Back, k);
                int x = i % cols * Cell, y = i / cols * Cell;
                Left = Math.Min(Left, x); Top = Math.Min(Top, y);
                Right = Math.Max(Right, x + Cell); Bottom = Math.Max(Bottom, y + Cell);
                break;
            }
        }
        return Cells >= MinCells;
    }
}

public static class BlinkFilm {
    delegate bool Each(IntPtr w, IntPtr p);
    [StructLayout(LayoutKind.Sequential)] struct Rect { public int L, T, R, B; }
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] static extern bool EnumWindows(Each f, IntPtr p);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr w);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr w);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr w, out Rect r);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr w, out uint pid);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr w, StringBuilder s, int n);
    [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr w, IntPtr dc, uint flags);

    public static void Start() { SetProcessDPIAware(); }

    /// The client's window (its class is RCLIENT), when it is on screen.
    public static IntPtr Find() {
        IntPtr found = IntPtr.Zero;
        EnumWindows(delegate(IntPtr w, IntPtr p) {
            StringBuilder name = new StringBuilder(64);
            GetClassName(w, name, 64);
            Rect r;
            if (name.ToString() != "RCLIENT" || !IsWindowVisible(w) || IsIconic(w) || !GetWindowRect(w, out r) || r.R - r.L < 800) return true;
            found = w;
            return false;
        }, IntPtr.Zero);
        return found;
    }

    /// The game itself is in front.
    public static bool InGame() {
        uint pid;
        GetWindowThreadProcessId(GetForegroundWindow(), out pid);
        try { using (Process p = Process.GetProcessById((int)pid)) return p.ProcessName == "League of Legends"; }
        catch { return false; }
    }

    /// Films for some seconds. Each blink is saved as three pictures: before, away and back. Returns a line for each.
    public static string[] Film(IntPtr window, double seconds, string folder, int first, int most) {
        List<string> lines = new List<string>();
        Rect r;
        if (!GetWindowRect(window, out r)) return lines.ToArray();
        int w = r.R - r.L, h = r.B - r.T;
        BlinkFinder finder = new BlinkFinder(w, h);
        int[] pixels = new int[w * h];
        Bitmap[] kept = new Bitmap[BlinkFinder.Keep];
        for (int i = 0; i < kept.Length; i++) kept[i] = new Bitmap(w, h, PixelFormat.Format32bppRgb);
        try {
            Stopwatch clock = Stopwatch.StartNew();
            double quiet = 0;
            for (int n = 0; clock.Elapsed.TotalSeconds < seconds && first + lines.Count <= most; n++) {
                double began = clock.Elapsed.TotalMilliseconds;
                Rect now;
                if (IsIconic(window) || !GetWindowRect(window, out now) || now.R - now.L != w || now.B - now.T != h) break;
                Bitmap frame = kept[n % kept.Length];
                using (Graphics g = Graphics.FromImage(frame)) {
                    IntPtr dc = g.GetHdc();
                    bool ok;
                    try { ok = PrintWindow(window, dc, 3); } finally { g.ReleaseHdc(dc); }
                    if (!ok) break;
                }
                BitmapData data = frame.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, PixelFormat.Format32bppRgb);
                try { Marshal.Copy(data.Scan0, pixels, 0, pixels.Length); } finally { frame.UnlockBits(data); }
                // One blink that goes on is saved every two seconds, not on every frame.
                if (finder.Add(pixels) && began >= quiet) {
                    string name = "blink-" + (first + lines.Count).ToString("00");
                    kept[(n - finder.Back) % kept.Length].Save(System.IO.Path.Combine(folder, name + "-1-before.png"), ImageFormat.Png);
                    kept[(n - 1) % kept.Length].Save(System.IO.Path.Combine(folder, name + "-2-away.png"), ImageFormat.Png);
                    frame.Save(System.IO.Path.Combine(folder, name + "-3-back.png"), ImageFormat.Png);
                    lines.Add(string.Format("{0}  {1:yyyy-MM-dd HH:mm:ss.fff} UTC  window {2}x{3}  x={4}..{5} y={6}..{7}  {8} cells, away for up to {9} frames",
                        name, DateTime.UtcNow, w, h, finder.Left, finder.Right, finder.Top, finder.Bottom, finder.Cells, finder.Back - 1));
                    quiet = clock.Elapsed.TotalMilliseconds + 2000;
                }
                // About 40 frames a second: enough to meet a blink, light on the computer.
                int rest = (int)(25 - (clock.Elapsed.TotalMilliseconds - began));
                if (rest > 0) System.Threading.Thread.Sleep(rest);
            }
        } finally {
            foreach (Bitmap b in kept) b.Dispose();
        }
        return lines.ToArray();
    }
}
'@

[BlinkFilm]::Start()
$folder = Join-Path ([Environment]::GetFolderPath("Desktop")) ("hexcore-blink-" + (Get-Date -Format "yyyyMMdd-HHmmss"))
New-Item -ItemType Directory -Path $folder | Out-Null
$report = Join-Path $folder "blinks.txt"
"Started $([DateTime]::UtcNow.ToString('yyyy-MM-dd HH:mm:ss')) UTC" | Out-File $report -Encoding UTF8
Write-Host "Filming the client. Play as usual; stop with Ctrl+C."
Write-Host "Folder: $folder"

$until = (Get-Date).AddMinutes($Minutes)
$count = 0
$filmed = 0.0
try {
    while ((Get-Date) -lt $until -and $count -lt $MaxBlinks) {
        $window = [BlinkFilm]::Find()
        if ($window -eq [IntPtr]::Zero -or [BlinkFilm]::InGame()) { Start-Sleep -Milliseconds 500; continue }
        $clock = [Diagnostics.Stopwatch]::StartNew()
        $lines = [BlinkFilm]::Film($window, 5, $folder, $count + 1, $MaxBlinks)
        $filmed += $clock.Elapsed.TotalSeconds
        foreach ($line in $lines) {
            $count++
            $line | Out-File $report -Append -Encoding UTF8
            Write-Host $line
        }
        # A window that can't be filmed right now ends at once.
        if ($clock.Elapsed.TotalSeconds -lt 0.5) { Start-Sleep -Milliseconds 500 }
    }
} finally {
    "Filmed for $([Math]::Round($filmed)) s, $count blinks" | Out-File $report -Append -Encoding UTF8
    Write-Host "Filmed for $([Math]::Round($filmed)) s, $count blinks. $report"
}
