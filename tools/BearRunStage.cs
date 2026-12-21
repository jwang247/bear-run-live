using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.IO.Pipes;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

// One fixed 9:16 render surface. No browser controls, account data or desktop capture.
internal sealed class BearRunStage : Form
{
    const int W = 720, H = 1280;
    readonly string ffmpeg;
    readonly Bitmap frame = new Bitmap(W, H, PixelFormat.Format32bppRgb);
    readonly Stopwatch clock = Stopwatch.StartNew();
    readonly object pixels = new object(), processLock = new object();
    readonly System.Windows.Forms.Timer timer = new System.Windows.Forms.Timer { Interval = 1000 };
    readonly ManualResetEvent stop = new ManualResetEvent(false);
    Process decoder;
    BearWindowAudio audio;
    readonly string deviceName;
    long lastFrame = -10000, lastReport;
    int redraw, frames;
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();

    [STAThread]
    static void Main(string[] args)
    {
        bool first;
        using (var instance = new Mutex(true, @"Local\BearRunStage_8810", out first))
        {
            if (!first || args.Length != 1 || !File.Exists(args[0])) return;
            SetProcessDPIAware();
            Application.EnableVisualStyles();
            Application.Run(new BearRunStage(Path.GetFullPath(args[0])));
        }
    }

    BearRunStage(string path)
    {
        ffmpeg = path;
        string deviceFile = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "audio-device.local.txt");
        deviceName = File.Exists(deviceFile) ? File.ReadAllText(deviceFile).Trim() : "";
        Text = "跑操团竖屏 · 实时游戏";
        AutoScaleMode = AutoScaleMode.None;
        FormBorderStyle = FormBorderStyle.None;
        DoubleBuffered = true;
        StartPosition = FormStartPosition.Manual;
        var area = Screen.PrimaryScreen.WorkingArea;
        int n = Math.Min(W / 9, Math.Min((area.Width - 16) / 9, (area.Height - 16) / 16));
        Bounds = new Rectangle(area.Left + 8, area.Top + 8, n * 9, n * 16);
        BackColor = Color.FromArgb(17, 44, 41);
        Shown += delegate {
            timer.Tick += Report;
            timer.Start();
            new Thread(Decode) { IsBackground = true, Name = "Game video" }.Start();
        };
        FormClosing += delegate {
            timer.Stop();
            stop.Set();
            lock (processLock) { if (decoder != null) EndDecoder(decoder); }
        };
        FormClosed += delegate { timer.Dispose(); };
    }

    static void EndDecoder(Process p)
    {
        try { if (!p.HasExited) p.Kill(); } catch (InvalidOperationException) {}
        catch (System.ComponentModel.Win32Exception) {}
    }

    void Report(object sender, EventArgs e)
    {
        long now = clock.ElapsedMilliseconds, age = now - Interlocked.Read(ref lastFrame);
        int count = Interlocked.Exchange(ref frames, 0);
        if (age > 1800) Invalidate();
        var track = audio;
        string status = string.Format("fps={0} ageMs={1} monitor={2}",
            Math.Round(count * 1000.0 / Math.Max(1, now - lastReport)), age, track == null ? "offline" : track.MonitorState);
        lastReport = now;
        try { File.WriteAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "window-health.log"), status); }
        catch (IOException) {} catch (UnauthorizedAccessException) {}
    }

    void Decode()
    {
        do {
            try { Play(); }
            catch (Exception e) { Trace.TraceWarning("Game decoder: " + e.GetType().Name); }
        } while (!stop.WaitOne(1000));
    }

    void Play()
    {
        string name = "BearRunPcm-" + Guid.NewGuid().ToString("N");
        using (var pipe = new NamedPipeServerStream(name, PipeDirection.In, 1,
            PipeTransmissionMode.Byte, PipeOptions.Asynchronous, 16384, 16384))
        using (var sound = new BearWindowAudio(deviceName))
        using (var p = new Process())
        {
            // Both tracks come from one read of the running local game. Never queue old frames.
            p.StartInfo = new ProcessStartInfo(ffmpeg,
                "-nostdin -hide_banner -loglevel error -y -rw_timeout 4000000 -analyzeduration 180000 -probesize 96000 " +
                "-threads 3 -i http://127.0.0.1:8810/stage.flv " +
                "-map 0:v:0 -an -vf scale=720:1280:flags=bicubic -pix_fmt bgr0 -threads 2 -fps_mode passthrough -f rawvideo pipe:1 " +
                "-map 0:a:0 -vn -ar 48000 -ac 2 -c:a pcm_s16le -flush_packets 1 -f s16le " + @"\\.\pipe\" + name) {
                    UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true
                };
            var ready = pipe.BeginWaitForConnection(null, null);
            lock (processLock) {
                if (stop.WaitOne(0)) return;
                p.Start();
                decoder = p;
                audio = sound;
            }
            Thread pump = null;
            try {
                if (!ready.AsyncWaitHandle.WaitOne(5500)) return;
                pipe.EndWaitForConnection(ready);
                pump = new Thread(delegate() {
                    try { sound.Pump(pipe); }
                    catch (Exception e) { Trace.TraceWarning("Game audio: " + e.GetType().Name); EndDecoder(p); }
                }) { IsBackground = true, Name = "Game audio" };
                pump.Start();
                ReadFrames(p.StandardOutput.BaseStream);
            } finally {
                lock (processLock) { decoder = null; audio = null; EndDecoder(p); }
                if (pump != null && !pump.Join(800)) { pipe.Close(); pump.Join(800); }
                ready.AsyncWaitHandle.Dispose();
            }
        }
    }

    void ReadFrames(Stream stream)
    {
        byte[] buffer = new byte[W * H * 4];
        Rectangle rect = new Rectangle(0, 0, W, H);
        while (!stop.WaitOne(0)) {
            for (int offset = 0; offset < buffer.Length; ) {
                int n = stream.Read(buffer, offset, buffer.Length - offset);
                if (n <= 0) return;
                offset += n;
            }
            if (!Monitor.TryEnter(pixels)) continue;
            try {
                var bits = frame.LockBits(rect, ImageLockMode.WriteOnly, frame.PixelFormat);
                try { Marshal.Copy(buffer, 0, bits.Scan0, buffer.Length); }
                finally { frame.UnlockBits(bits); }
            } finally { Monitor.Exit(pixels); }
            Interlocked.Exchange(ref lastFrame, clock.ElapsedMilliseconds);
            Interlocked.Increment(ref frames);
            if (Interlocked.Exchange(ref redraw, 1) == 0)
                BeginInvoke((MethodInvoker)delegate { Interlocked.Exchange(ref redraw, 0); Invalidate(); });
        }
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        if (clock.ElapsedMilliseconds - Interlocked.Read(ref lastFrame) > 1800) {
            TextRenderer.DrawText(e.Graphics, "正在连接本机游戏画面", Font, ClientRectangle, Color.White,
                TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
            return;
        }
        lock (pixels) {
            if (ClientSize.Width == W && ClientSize.Height == H) e.Graphics.DrawImageUnscaled(frame, 0, 0);
            else e.Graphics.DrawImage(frame, ClientRectangle);
        }
    }
}
