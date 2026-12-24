import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { screen } from 'electron';

/** The live cursor, frozen at hotkey time: position, shape type, and its real bitmap. */
export interface FrozenCursor {
  /** Virtual-screen DIP position (hotspot). */
  x: number;
  y: number;
  /** Shape name: 'arrow' | 'cross' | 'ibeam' | 'hand' | 'wait' | 'no' | 'size-all' | ... | 'custom'. */
  type: string;
  /** Actual cursor bitmap (device px of the display it was taken on), or null if the grab failed. */
  png: Buffer | null;
  hotspot: { x: number; y: number };
  width: number;
  height: number;
  /** scaleFactor of the display containing the cursor. */
  scaleFactor: number;
  /** Monochrome cursor (hbmColor=0): the bitmap is XOR against the background, not an opaque color. */
  mono: boolean;
}

// Win32 via PowerShell: GetCursorInfo -> CopyIcon -> GetIconInfo -> GetDIBits.
// Electron has no cursor-bitmap API, and a drawn polygon never matches the
// real glyph. The bitmap carries the shape (arrow/cross/I-beam/...) for free.
// GetDIBits needs a real DC (hdc=0 returns 0 rows); for 32bpp cursors the
// alpha is in hbmColor and hbmMask is the AND mask only. Monochrome cursors
// (I-beam, ...) have hbmColor=0: hbmMask is 2*h tall, XOR half then AND half
// (AND=1: opaque, use XOR; AND=0: transparent).
const BOOT = `
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public class CursorInfo {
  [StructLayout(LayoutKind.Sequential)] public struct CURSORINFO { public uint cbSize; public uint flags; public IntPtr hCursor; public POINT ptScreenPos; }
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int x; public int y; }
  [StructLayout(LayoutKind.Sequential)] public struct ICONINFO { public bool fIcon; public int xHotspot; public int yHotspot; public IntPtr hbmMask; public IntPtr hbmColor; }
  [StructLayout(LayoutKind.Sequential)] public struct BITMAPINFOHEADER { public uint biSize; public int biWidth; public int biHeight; public ushort biPlanes; public ushort biBitCount; public uint biCompression; public uint biSizeImage; public int biXPelsPerMeter; public int biYPelsPerMeter; public uint biClrUsed; public uint biClrImportant; }
  [StructLayout(LayoutKind.Sequential)] public struct BITMAP { public int bmType; public int bmWidth; public int bmHeight; public int bmWidthBytes; public ushort bmPlanes; public ushort bmBitsPixel; public IntPtr bmBits; }
  [DllImport("user32.dll")] public static extern bool GetCursorInfo(ref CURSORINFO pci);
  [DllImport("user32.dll")] public static extern IntPtr CopyIcon(IntPtr hIcon);
  [DllImport("user32.dll")] public static extern bool GetIconInfo(IntPtr hIcon, ref ICONINFO piconinfo);
  [DllImport("gdi32.dll", SetLastError = true)] public static extern int GetDIBits(IntPtr hdc, IntPtr hbmp, uint uStartIndex, uint cRows, byte[] lpvBits, ref BITMAPINFOHEADER lpbi, uint dcm);
  [DllImport("user32.dll")] public static extern IntPtr LoadCursor(IntPtr hInstance, IntPtr lpCursorName);
  [DllImport("user32.dll")] public static extern bool DestroyIcon(IntPtr hIcon);
  [DllImport("user32.dll")] public static extern IntPtr GetDC(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern int ReleaseDC(IntPtr hWnd, IntPtr hDC);
  [DllImport("gdi32.dll")] public static extern int GetObject(IntPtr h, int c, ref BITMAP pbm);
}
'@
Add-Type -AssemblyName System.Drawing
$types = @{ 32512='arrow'; 32513='ibeam'; 32514='wait'; 32515='cross'; 32516='up-arrow'; 32642='size-nwse'; 32643='size-nesw'; 32644='size-we'; 32645='size-ns'; 32646='size-all'; 32648='no'; 32649='hand'; 32650='app-starting'; 32651='help'; 32671='pin'; 32672='person' }
# $topDown: negative biHeight returns rows top-down.
function GetBits($hbm, $w, $h, $bits, $topDown = $false) {
  $hdr = New-Object CursorInfo+BITMAPINFOHEADER
  $hdr.biSize = 40; $hdr.biWidth = $w; $hdr.biHeight = $(if ($topDown) { -$h } else { $h }); $hdr.biPlanes = 1; $hdr.biBitCount = $bits
  $stride = [Math]::Ceiling($w * $bits / 32.0) * 4
  $buf = New-Object byte[] ($stride * $h)
  $dc = [CursorInfo]::GetDC([IntPtr]::Zero)
  [CursorInfo]::GetDIBits($dc, $hbm, 0, $h, $buf, [ref]$hdr, 0) | Out-Null
  [CursorInfo]::ReleaseDC([IntPtr]::Zero, $dc) | Out-Null
  return @{ buf = $buf; stride = $stride }
}
`;

const GRAB = `
$ci = New-Object CursorInfo+CURSORINFO
$ci.cbSize = [System.Runtime.InteropServices.Marshal]::SizeOf($ci)
[CursorInfo]::GetCursorInfo([ref]$ci) | Out-Null
$hCursor = [CursorInfo]::CopyIcon($ci.hCursor)
$ii = New-Object CursorInfo+ICONINFO
[CursorInfo]::GetIconInfo($hCursor, [ref]$ii) | Out-Null
$type = 'custom'
foreach ($id in $types.Keys) {
  if ([CursorInfo]::LoadCursor([IntPtr]::Zero, [IntPtr]$id) -eq $ci.hCursor) { $type = $types[$id]; break }
}
if ($ii.hbmColor -eq 0) {
  $mbm = New-Object CursorInfo+BITMAP
  [CursorInfo]::GetObject($ii.hbmMask, [System.Runtime.InteropServices.Marshal]::SizeOf($mbm), [ref]$mbm) | Out-Null
  $w = $mbm.bmWidth; $h = [int]($mbm.bmHeight / 2)
  $mask = GetBits $ii.hbmMask $w (2 * $h) 1 $true
  $bitmap = New-Object System.Drawing.Bitmap($w, $h, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  foreach ($y in 0..($h - 1)) {
    for ($x = 0; $x -lt $w; $x++) {
      $byte = $x -shr 3; $shift = 7 - ($x -band 7)
      $andBit = ($mask.buf[($y + $h) * $mask.stride + $byte] -shr $shift) -band 1
      $xorBit = ($mask.buf[$y * $mask.stride + $byte] -shr $shift) -band 1
      $c = if ($andBit -eq 0) { [System.Drawing.Color]::FromArgb(0, 0, 0, 0) }
           elseif ($xorBit -eq 1) { [System.Drawing.Color]::FromArgb(255, 255, 255, 255) }
           else { [System.Drawing.Color]::FromArgb(255, 0, 0, 0) }
      $bitmap.SetPixel($x, $y, $c)
    }
  }
} else {
  $bm = New-Object CursorInfo+BITMAP
  [CursorInfo]::GetObject($ii.hbmColor, [System.Runtime.InteropServices.Marshal]::SizeOf($bm), [ref]$bm) | Out-Null
  $w = $bm.bmWidth; $h = $bm.bmHeight
  $color = GetBits $ii.hbmColor $w $h 32
  $mask = GetBits $ii.hbmMask $w $h 1
  $bitmap = New-Object System.Drawing.Bitmap($w, $h, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $anyColorAlpha = $false
  foreach ($y in 0..($h - 1)) {
    $o = ($h - 1 - $y) * $color.stride
    for ($x = 0; $x -lt $w; $x++) { if ($color.buf[$o + $x * 4 + 3] -gt 0) { $anyColorAlpha = $true; break } }
    if ($anyColorAlpha) { break }
  }
  foreach ($y in 0..($h - 1)) {
    $srcRow = $h - 1 - $y
    for ($x = 0; $x -lt $w; $x++) {
      $o = $srcRow * $color.stride + $x * 4
      $mo = $srcRow * $mask.stride + ($x -shr 3)
      $maskBit = ($mask.buf[$mo] -shr (7 - ($x -band 7))) -band 1
      $a = if ($anyColorAlpha) { $color.buf[$o + 3] } else { 255 }
      if ($maskBit -eq 1) { $a = 0 }
      $bitmap.SetPixel($x, $y, [System.Drawing.Color]::FromArgb($a, $color.buf[$o + 2], $color.buf[$o + 1], $color.buf[$o]))
    }
  }
}
$ms = New-Object System.IO.MemoryStream
$bitmap.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
[CursorInfo]::DestroyIcon($hCursor) | Out-Null
@{ x = $ci.ptScreenPos.x; y = $ci.ptScreenPos.y; type = $type; hotspotX = $ii.xHotspot; hotspotY = $ii.yHotspot; width = $w; height = $h; mono = ($ii.hbmColor -eq 0); png = [Convert]::ToBase64String($ms.ToArray()) } | ConvertTo-Json -Compress
`;

// One-shot: compile + grab in a single process (~1s).
const SCRIPT = BOOT + GRAB;

// Daemon: compile once at startup, then answer 'grab' lines on stdin.
// A hotkey grab is then just the Win32 calls + PNG encode (~30-60ms).
const DAEMON = BOOT + `
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  if ($line -eq 'grab') { ${GRAB}; Write-Output '__TINYSHOT_DONE__' }
}
`;

let daemon: ChildProcess | null = null;
let daemonBuffer = '';
let daemonJson = '';
let daemonPending: { resolve: (json: string) => void; reject: (err: Error) => void; timer: NodeJS.Timeout } | null = null;
let daemonChain: Promise<void> = Promise.resolve();

function ensureDaemon(): ChildProcess {
  if (daemon && !daemon.killed) return daemon;
  daemonBuffer = '';
  daemonJson = '';
  const child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', DAEMON], { stdio: ['pipe', 'pipe', 'pipe'] });
  child.stdout.on('data', (chunk: Buffer) => {
    daemonBuffer += chunk.toString();
    let idx: number;
    while ((idx = daemonBuffer.indexOf('\n')) >= 0) {
      const line = daemonBuffer.slice(0, idx).trim();
      daemonBuffer = daemonBuffer.slice(idx + 1);
      if (line === '__TINYSHOT_DONE__') {
        const pending = daemonPending;
        daemonPending = null;
        if (pending) {
          clearTimeout(pending.timer);
          pending.resolve(daemonJson);
          daemonJson = '';
        }
      } else if (line.startsWith('{')) {
        daemonJson = line;
      }
    }
  });
  child.on('exit', () => {
    if (daemon === child) daemon = null;
    if (daemonPending) {
      const pending = daemonPending;
      daemonPending = null;
      clearTimeout(pending.timer);
      pending.reject(new Error('cursor grabber exited'));
    }
  });
  child.on('error', () => { if (daemon === child) daemon = null; });
  child.stderr.resume();
  daemon = child;
  return child;
}

/** Warm the PowerShell daemon (Add-Type compile) before the first hotkey. */
export function startCursorGrabber(): void {
  ensureDaemon();
}

export function stopCursorGrabber(): void {
  daemon?.kill();
  daemon = null;
}

function grabViaDaemon(): Promise<string> {
  const run = async (): Promise<string> => {
    const child = ensureDaemon();
    return new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => {
        daemonPending = null;
        child.kill();
        daemon = null;
        reject(new Error('cursor grabber timeout'));
      }, 10000);
      daemonPending = { resolve, reject, timer };
      child.stdin?.write('grab\n');
    });
  };
  // Serialize grabs: the daemon answers one at a time.
  const result = daemonChain.then(run, run);
  daemonChain = result.then(() => undefined, () => undefined);
  return result;
}

function grabViaOneShot(): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', SCRIPT], { timeout: 10000 }, (err, stdout) => {
      if (err) reject(err);
      else resolve(stdout.trim().split('\n').pop() ?? '');
    });
  });
}

export async function captureCursor(): Promise<FrozenCursor | null> {
  // Hotkey-time position, read synchronously before any PowerShell round-trip.
  const syncPoint = screen.getCursorScreenPoint();
  try {
    let out: string;
    try {
      out = await grabViaDaemon();
    } catch {
      out = await grabViaOneShot();
    }
    const j = JSON.parse(out) as { x: number; y: number; type: string; hotspotX: number; hotspotY: number; width: number; height: number; mono: boolean; png: string };
    if (!j.width || !j.height || !j.png) return null;
    const scaleFactor = screen.getDisplayNearestPoint(syncPoint).scaleFactor;
    return {
      x: syncPoint.x, y: syncPoint.y, type: j.type,
      png: j.png ? Buffer.from(j.png, 'base64') : null,
      hotspot: { x: j.hotspotX, y: j.hotspotY },
      width: j.width, height: j.height, scaleFactor, mono: Boolean(j.mono),
    };
  } catch {
    return null;
  }
}
