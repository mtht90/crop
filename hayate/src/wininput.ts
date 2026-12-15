// Windows のマウス・キーボードを動かす。
// PowerShell を1つ起動しっぱなしにして、C# で書いた小さな部品(SendInput)を呼ぶ。
// ネイティブモジュールを使わないので、どの Windows でもそのまま動く。
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';

const CSHARP = String.raw`
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Threading;

public static class HayateInput {
  [StructLayout(LayoutKind.Sequential)] struct MOUSEINPUT { public int dx; public int dy; public uint mouseData; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
  [StructLayout(LayoutKind.Sequential)] struct KEYBDINPUT { public ushort wVk; public ushort wScan; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
  [StructLayout(LayoutKind.Explicit)] struct UNION { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
  [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint type; public UNION u; }
  [StructLayout(LayoutKind.Sequential)] struct POINT { public int X; public int Y; }

  [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint n, INPUT[] inputs, int size);
  [DllImport("user32.dll")] static extern bool GetCursorPos(out POINT p);
  [DllImport("user32.dll")] static extern int GetSystemMetrics(int i);
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] static extern short VkKeyScanW(char c);

  const uint MOVE = 0x0001, LDOWN = 0x0002, LUP = 0x0004, RDOWN = 0x0008, RUP = 0x0010, MDOWN = 0x0020, MUP = 0x0040;
  const uint WHEEL = 0x0800, HWHEEL = 0x1000, ABSOLUTE = 0x8000;
  const uint KEYUP = 0x0002, UNICODE = 0x0004, EXTENDED = 0x0001;

  public static void Init() { SetProcessDPIAware(); }
  public static int Width() { return GetSystemMetrics(0); }
  public static int Height() { return GetSystemMetrics(1); }
  public static string Cursor() { POINT p; GetCursorPos(out p); return p.X + "," + p.Y; }

  static void Send(List<INPUT> list) {
    if (list.Count == 0) return;
    SendInput((uint)list.Count, list.ToArray(), Marshal.SizeOf(typeof(INPUT)));
  }
  static INPUT M(uint flags, int dx, int dy, uint data) {
    INPUT i = new INPUT(); i.type = 0; i.u.mi.dx = dx; i.u.mi.dy = dy; i.u.mi.dwFlags = flags; i.u.mi.mouseData = data; return i;
  }
  static INPUT K(ushort vk, ushort scan, uint flags) {
    INPUT i = new INPUT(); i.type = 1; i.u.ki.wVk = vk; i.u.ki.wScan = scan; i.u.ki.dwFlags = flags; return i;
  }

  // 物理ピクセル (x, y) へマウスを動かす
  public static void Move(int x, int y) {
    int w = Width(), h = Height();
    int nx = (int)Math.Round(x * 65535.0 / Math.Max(1, w - 1));
    int ny = (int)Math.Round(y * 65535.0 / Math.Max(1, h - 1));
    Send(new List<INPUT> { M(MOVE | ABSOLUTE, nx, ny, 0) });
  }

  public static void Button(string button, bool down) {
    uint f = button == "right" ? (down ? RDOWN : RUP) : button == "middle" ? (down ? MDOWN : MUP) : (down ? LDOWN : LUP);
    Send(new List<INPUT> { M(f, 0, 0, 0) });
  }

  public static void Click(string button, int count, string mods) {
    List<ushort> held = Keys(mods);
    Press(held, true);
    for (int i = 0; i < count; i++) {
      Button(button, true); Button(button, false);
      if (i < count - 1) Thread.Sleep(40);
    }
    Press(held, false);
  }

  public static void Scroll(string dir, int amount, string mods) {
    List<ushort> held = Keys(mods);
    Press(held, true);
    for (int i = 0; i < amount; i++) {
      if (dir == "up") Send(new List<INPUT> { M(WHEEL, 0, 0, 120) });
      else if (dir == "down") Send(new List<INPUT> { M(WHEEL, 0, 0, unchecked((uint)-120)) });
      else if (dir == "right") Send(new List<INPUT> { M(HWHEEL, 0, 0, 120) });
      else Send(new List<INPUT> { M(HWHEEL, 0, 0, unchecked((uint)-120)) });
      Thread.Sleep(15);
    }
    Press(held, false);
  }

  // 文字をそのまま打つ(日本語も可)
  public static void TypeB64(string b64) {
    string s = System.Text.Encoding.UTF8.GetString(Convert.FromBase64String(b64)).Replace("\r\n", "\n");
    foreach (char c in s) {
      if (c == '\n') { Tap(0x0D); continue; }
      if (c == '\t') { Tap(0x09); continue; }
      Send(new List<INPUT> { K(0, c, UNICODE), K(0, c, UNICODE | KEYUP) });
      Thread.Sleep(4);
    }
  }

  static void Tap(ushort vk) { Press(new List<ushort> { vk }, true); Press(new List<ushort> { vk }, false); }

  static bool IsExtended(ushort vk) {
    return (vk >= 0x21 && vk <= 0x28) || vk == 0x2D || vk == 0x2E || vk == 0x5B || vk == 0x5C || vk == 0x5D || vk == 0x6F || vk == 0x90 || vk == 0xA3 || vk == 0xA5;
  }

  static void Press(List<ushort> vks, bool down) {
    List<INPUT> l = new List<INPUT>();
    if (down) { foreach (ushort v in vks) l.Add(K(v, 0, IsExtended(v) ? EXTENDED : 0)); }
    else { for (int i = vks.Count - 1; i >= 0; i--) l.Add(K(vks[i], 0, (IsExtended(vks[i]) ? EXTENDED : 0) | KEYUP)); }
    Send(l);
  }

  // "ctrl+shift+s" のような組み合わせを押す
  public static void KeyB64(string b64, int repeat) {
    List<ushort> vks = Keys(System.Text.Encoding.UTF8.GetString(Convert.FromBase64String(b64)));
    for (int i = 0; i < Math.Max(1, repeat); i++) { Press(vks, true); Press(vks, false); if (repeat > 1) Thread.Sleep(20); }
  }

  public static void HoldB64(string b64, int ms) {
    List<ushort> vks = Keys(System.Text.Encoding.UTF8.GetString(Convert.FromBase64String(b64)));
    Press(vks, true); Thread.Sleep(ms); Press(vks, false);
  }

  public static List<ushort> Keys(string combo) {
    List<ushort> r = new List<ushort>();
    if (string.IsNullOrEmpty(combo)) return r;
    foreach (string raw in combo.Split('+')) {
      string k = raw.Trim();
      if (k.Length == 0) continue;
      ushort vk = Vk(k);
      if (vk == 0) throw new Exception("unknown key: " + k);
      r.Add(vk);
    }
    return r;
  }

  static ushort Vk(string k) {
    string l = k.ToLowerInvariant();
    switch (l) {
      case "ctrl": case "control": case "control_l": case "ctrl_l": return 0x11;
      case "control_r": case "ctrl_r": return 0xA3;
      case "shift": case "shift_l": return 0x10;
      case "shift_r": return 0xA1;
      case "alt": case "alt_l": case "option": return 0x12;
      case "alt_r": return 0xA5;
      case "super": case "super_l": case "win": case "windows": case "meta": case "cmd": case "command": return 0x5B;
      case "return": case "enter": case "kp_enter": return 0x0D;
      case "tab": return 0x09;
      case "escape": case "esc": return 0x1B;
      case "backspace": case "back_space": return 0x08;
      case "delete": case "del": return 0x2E;
      case "insert": return 0x2D;
      case "space": return 0x20;
      case "up": return 0x26; case "down": return 0x28; case "left": return 0x25; case "right": return 0x27;
      case "home": return 0x24; case "end": return 0x23;
      case "page_up": case "pageup": case "prior": return 0x21;
      case "page_down": case "pagedown": case "next": return 0x22;
      case "print": case "printscreen": case "print_screen": return 0x2C;
      case "caps_lock": case "capslock": return 0x14;
      case "menu": case "apps": return 0x5D;
      case "pause": return 0x13;
      case "num_lock": return 0x90;
      case "scroll_lock": return 0x91;
      case "minus": return 0xBD; case "equal": case "plus": return 0xBB;
      case "comma": return 0xBC; case "period": return 0xBE; case "slash": return 0xBF;
      case "semicolon": return 0xBA; case "apostrophe": return 0xDE; case "grave": return 0xC0;
      case "bracketleft": return 0xDB; case "bracketright": return 0xDD; case "backslash": return 0xDC;
      case "audiovolumeup": case "xf86audioraisevolume": return 0xAF;
      case "audiovolumedown": case "xf86audiolowervolume": return 0xAE;
      case "audiomute": case "xf86audiomute": return 0xAD;
      case "kanji": case "hankaku": case "zenkaku_hankaku": return 0x19;
    }
    if (l.Length >= 2 && l[0] == 'f') {
      int n; if (int.TryParse(l.Substring(1), out n) && n >= 1 && n <= 24) return (ushort)(0x70 + n - 1);
    }
    if (k.Length == 1) {
      char c = k[0];
      if (c >= 'a' && c <= 'z') return (ushort)(c - 'a' + 0x41);
      if (c >= 'A' && c <= 'Z') return (ushort)(c - 'A' + 0x41);
      if (c >= '0' && c <= '9') return (ushort)c;
      short s = VkKeyScanW(c);
      if (s != -1) return (ushort)(s & 0xff);
    }
    return 0;
  }
}
`;

const PS_LOOP = `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -TypeDefinition @'
${CSHARP}
'@
[HayateInput]::Init()
[Console]::Out.WriteLine("READY")
[Console]::Out.Flush()
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($line -eq $null) { break }
  try {
    $r = Invoke-Expression $line
    [Console]::Out.WriteLine("OK " + $r)
  } catch {
    [Console]::Out.WriteLine("ERR " + ($_.Exception.Message -replace "\\r?\\n", " "))
  }
  [Console]::Out.Flush()
}
`;

type Pending = { resolve: (v: string) => void; reject: (e: Error) => void };

export class WinInput {
  private ps: ChildProcessWithoutNullStreams | null = null;
  private queue: Pending[] = [];
  private buf = '';
  private ready: Promise<void> | null = null;

  /** テスト用: HAYATE_FAKE_INPUT=1 なら実際には動かさず、呼ばれた内容を記録するだけ */
  readonly fake = !!process.env.HAYATE_FAKE_INPUT;
  readonly calls: string[] = [];

  start(): Promise<void> {
    if (this.fake) return Promise.resolve();
    if (this.ready) return this.ready;
    if (process.platform !== 'win32') {
      this.ready = Promise.reject(new Error('マウス・キーボードの操作は Windows でだけ動きます'));
      this.ready.catch(() => {});
      return this.ready;
    }
    const encoded = Buffer.from(PS_LOOP, 'utf16le').toString('base64');
    this.ps = spawn('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded], {
      windowsHide: true,
    });
    this.ready = new Promise((resolve, reject) => {
      let ok = false;
      const onData = (d: Buffer) => {
        this.buf += d.toString('utf8');
        let i: number;
        while ((i = this.buf.indexOf('\n')) >= 0) {
          const line = this.buf.slice(0, i).replace(/\r$/, '');
          this.buf = this.buf.slice(i + 1);
          if (!ok) {
            if (line.trim() === 'READY') {
              ok = true;
              resolve();
            }
            continue;
          }
          const p = this.queue.shift();
          if (!p) continue;
          if (line.startsWith('OK')) p.resolve(line.slice(3));
          else p.reject(new Error(line.slice(4) || line));
        }
      };
      this.ps!.stdout.on('data', onData);
      let errText = '';
      this.ps!.stderr.on('data', (d: Buffer) => (errText += d.toString()));
      this.ps!.on('exit', (code) => {
        const e = new Error(`入力用の PowerShell が終了しました (${code}) ${errText.slice(0, 300)}`);
        if (!ok) reject(e);
        for (const p of this.queue.splice(0)) p.reject(e);
        this.ps = null;
        this.ready = null;
      });
    });
    return this.ready;
  }

  private async call(expr: string): Promise<string> {
    if (this.fake) {
      this.calls.push(expr);
      console.log('[input]', expr);
      return expr.includes('Cursor') ? '10,20' : expr.includes('Width') ? '1920' : expr.includes('Height') ? '1080' : '';
    }
    await this.start();
    return new Promise((resolve, reject) => {
      this.queue.push({ resolve, reject });
      this.ps!.stdin.write(expr + '\n');
    });
  }

  stop() {
    this.ps?.kill();
  }

  async screenSize(): Promise<{ w: number; h: number }> {
    const w = Number(await this.call('[HayateInput]::Width()'));
    const h = Number(await this.call('[HayateInput]::Height()'));
    return { w, h };
  }
  async cursor(): Promise<{ x: number; y: number }> {
    const [x, y] = (await this.call('[HayateInput]::Cursor()')).split(',').map(Number);
    return { x, y };
  }
  move(x: number, y: number) {
    return this.call(`[HayateInput]::Move(${int(x)}, ${int(y)})`);
  }
  button(button: 'left' | 'right' | 'middle', down: boolean) {
    return this.call(`[HayateInput]::Button('${button}', $${down})`);
  }
  click(button: 'left' | 'right' | 'middle', count: number, mods: string) {
    return this.call(`[HayateInput]::Click('${button}', ${int(count)}, '${safeMods(mods)}')`);
  }
  scroll(dir: string, amount: number, mods: string) {
    const d = ['up', 'down', 'left', 'right'].includes(dir) ? dir : 'down';
    return this.call(`[HayateInput]::Scroll('${d}', ${int(amount)}, '${safeMods(mods)}')`);
  }
  type(text: string) {
    return this.call(`[HayateInput]::TypeB64('${b64(text)}')`);
  }
  key(combo: string, repeat = 1) {
    return this.call(`[HayateInput]::KeyB64('${b64(combo)}', ${int(repeat)})`);
  }
  hold(combo: string, ms: number) {
    return this.call(`[HayateInput]::HoldB64('${b64(combo)}', ${int(ms)})`);
  }
}

const int = (v: number) => {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) throw new Error('数値ではありません: ' + v);
  return n;
};
const b64 = (s: string) => Buffer.from(String(s), 'utf8').toString('base64');
// 修飾キーは英字と + だけを通す(PowerShell の文字列に埋め込むため)
const safeMods = (s: string | undefined) => String(s ?? '').replace(/[^a-zA-Z_+]/g, '');
