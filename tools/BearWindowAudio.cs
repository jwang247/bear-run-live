using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;

// One playback worker per window. The caller owns the pipe and closes it
// (or stops the decoder) on shutdown to unblock a pending Stream.Read.
internal sealed class BearWindowAudio : IDisposable
{
    const int BlockBytes = 3840; // 20 ms at 48 kHz, stereo signed 16-bit PCM
    const int HeaderCount = 5;
    const int InQueue = 0x10;
    const uint CallbackEvent = 0x50000;
    static readonly int HeaderSize = Marshal.SizeOf(typeof(Header));
    static readonly int FlagsOffset = Marshal.OffsetOf(typeof(Header), "Flags").ToInt32();
    volatile bool stopping;
    readonly uint output;
    readonly string route;
    public volatile string MonitorState = "pending";
    int busy;

    // Select only this program's render endpoint. Leave system audio and other apps alone.
    public BearWindowAudio(string deviceName)
    {
        output = uint.MaxValue;
        route = "default";
        if (string.IsNullOrEmpty(deviceName)) return;
        for (uint i = 0; i < waveOutGetNumDevs(); i++) {
            WaveCaps caps;
            if (waveOutGetDevCapsW(new UIntPtr(i), out caps, Marshal.SizeOf(typeof(WaveCaps))) == 0 &&
                caps.Name.IndexOf(deviceName, StringComparison.OrdinalIgnoreCase) >= 0) {
                output = i;
                route = deviceName;
                return;
            }
        }
        throw new IOException("Selected audio device unavailable");
    }
    public void Dispose() { stopping = true; }

    public void Pump(Stream pcm)
    {
        if (pcm == null) throw new ArgumentNullException("pcm");
        if (Interlocked.CompareExchange(ref busy, 1, 0) != 0)
            throw new InvalidOperationException("Audio playback already running.");
        try
        {
            if (stopping) return;
            using (var done = new AutoResetEvent(false))
            {
                var format = new WaveFormat { Tag = 1, Channels = 2, Rate = 48000,
                    BytesPerSecond = 192000, Alignment = 4, Bits = 16 };
                IntPtr device;
                Check(waveOutOpen(out device, output, ref format,
                    done.SafeWaitHandle.DangerousGetHandle(), IntPtr.Zero, CallbackEvent));
                try { Play(pcm, device, done); }
                finally { waveOutClose(device); }
            }
        }
        finally { Interlocked.Exchange(ref busy, 0); }
    }

    void Play(Stream pcm, IntPtr device, AutoResetEvent done)
    {
        var blocks = new IntPtr[HeaderCount];
        int prepared = 0;
        // FFmpeg writes both tracks in one process. Drain PCM independently
        // of the device clock so a slow waveOut buffer cannot stall video.
        var pending = new Queue<byte[]>(8);
        bool ended = false;
        Exception readError = null;
        var reader = new Thread(delegate()
        {
            try
            {
                while (!stopping)
                {
                    var data = new byte[BlockBytes];
                    int filled = 0;
                    while (!stopping && filled < BlockBytes)
                    {
                        int n = pcm.Read(data, filled, BlockBytes - filled);
                        if (n == 0) break;
                        filled += n;
                    }
                    if (filled < 4 || stopping) break;
                    if (filled < BlockBytes) Array.Clear(data, filled & ~3, BlockBytes - (filled & ~3));
                    lock (pending)
                    {
                        if (ended) return;
                        if (pending.Count == 8) pending.Dequeue(); // discard only complete old blocks
                        pending.Enqueue(data);
                        Monitor.Pulse(pending);
                    }
                    if (filled < BlockBytes) break;
                }
            }
            catch (Exception error) { readError = error; }
            finally { lock (pending) { ended = true; Monitor.Pulse(pending); } }
        }) { IsBackground = true, Name = "Game PCM reader" };
        ISimpleAudioVolume volume = null;
        bool? initial = null, applied = null;
        reader.Start();
        try
        {
            for (int i = 0; i < blocks.Length; i++)
            {
                IntPtr p = blocks[i] = Marshal.AllocHGlobal(HeaderSize + BlockBytes);
                var h = new Header { Data = IntPtr.Add(p, HeaderSize), Length = BlockBytes };
                Marshal.StructureToPtr(h, p, false);
                Check(waveOutPrepareHeader(device, p, HeaderSize));
                prepared++;
            }
            // Keep COM calls on the playback thread. Never scale, mute or
            // replace the samples sent to the process capture endpoint.
            try
            {
                volume = PrivateVolume(device);
                bool previous;
                volume.GetMute(out previous);
                initial = previous;
            }
            catch (COMException) { }
            catch (InvalidCastException) { }
            int index = 0;
            while (!stopping)
            {
                IntPtr p = blocks[index];
                while (!stopping && Queued(p)) done.WaitOne(25);
                byte[] data;
                lock (pending)
                {
                    while (!stopping && !ended && pending.Count == 0) Monitor.Wait(pending, 25);
                    if (stopping) break;
                    if (ended && readError != null) throw new IOException("PCM pipe failed.", readError);
                    if (pending.Count == 0) break;
                    data = pending.Dequeue();
                }
                bool mute = false;
                if (initial.HasValue && applied != mute)
                {
                    try {
                        volume.SetMute(mute, IntPtr.Zero);
                        bool actual;
                        volume.GetMute(out actual);
                        applied = actual;
                        MonitorState = actual ? "muted" : route;
                    }
                    catch (COMException) { initial = null; }
                }
                if (!initial.HasValue) MonitorState = "unavailable";
                Marshal.Copy(data, 0, IntPtr.Add(p, HeaderSize), BlockBytes);
                Check(waveOutWrite(device, p, HeaderSize));
                index = (index + 1) % blocks.Length;
            }
            foreach (IntPtr p in blocks)
                while (!stopping && Queued(p)) done.WaitOne(25);
        }
        finally
        {
            lock (pending) { ended = true; }
            waveOutReset(device);
            for (int i = 0; i < blocks.Length; i++)
            {
                if (blocks[i] == IntPtr.Zero) continue;
                // Never free memory still owned by a failing device driver.
                if (i >= prepared || waveOutUnprepareHeader(device, blocks[i], HeaderSize) == 0)
                    Marshal.FreeHGlobal(blocks[i]);
            }
            if (volume != null)
            {
                try
                {
                    bool current;
                    volume.GetMute(out current);
                    if (initial.HasValue && current == applied && current != initial.Value)
                        volume.SetMute(initial.Value, IntPtr.Zero);
                }
                catch (COMException) { }
                finally { Marshal.ReleaseComObject(volume); }
            }
        }
    }

    static bool Queued(IntPtr p) { return (Marshal.ReadInt32(p, FlagsOffset) & InQueue) != 0; }
    static void Check(uint result)
    {
        if (result != 0) throw new IOException("waveOut error " + result);
    }

    // Ask WinMM which endpoint actually received the WAVE_MAPPER stream.
    // DRV_QUERYFUNCTIONINSTANCEIDSIZE / DRV_QUERYFUNCTIONINSTANCEID use
    // a numeric wave device ID, not the open playback handle.
    static string EndpointId(IntPtr device)
    {
        uint id;
        if (waveOutGetID(device, out id) != 0) return null;
        var target = new IntPtr((long)id);
        IntPtr p = Marshal.AllocHGlobal(4);
        try
        {
            if (waveOutMessage(target, 0x812, p, IntPtr.Zero) != 0) return null;
            int count = Marshal.ReadInt32(p);
            if (count < 4 || count > 65536 || count % 2 != 0) return null;
            p = Marshal.ReAllocHGlobal(p, new IntPtr(count));
            if (waveOutMessage(target, 0x811, p, new IntPtr(count)) != 0) return null;
            return Marshal.PtrToStringUni(p, count / 2).TrimEnd('\0');
        }
        finally { Marshal.FreeHGlobal(p); }
    }

    static ISimpleAudioVolume PrivateVolume(IntPtr device)
    {
        var devices = (IDevices)new DeviceEnumerator();
        IDevice endpoint = null;
        object manager = null;
        try
        {
            string id = EndpointId(device);
            if (String.IsNullOrEmpty(id)) devices.GetDefaultAudioEndpoint(0, 0, out endpoint);
            else devices.GetDevice(id, out endpoint);
            Guid iid = typeof(ISessionManager).GUID;
            endpoint.Activate(ref iid, 23, IntPtr.Zero, out manager);
            ISimpleAudioVolume volume;
            // GUID_NULL + crossProcess=false selects only this process's
            // default waveOut session. No endpoint or master volume fallback.
            ((ISessionManager)manager).GetSimpleAudioVolume(IntPtr.Zero, 0, out volume);
            return volume;
        }
        finally
        {
            if (manager != null) Marshal.ReleaseComObject(manager);
            if (endpoint != null) Marshal.ReleaseComObject(endpoint);
            Marshal.ReleaseComObject(devices);
        }
    }

    [StructLayout(LayoutKind.Sequential, Pack = 2)]
    struct WaveFormat
    {
        public ushort Tag, Channels;
        public uint Rate, BytesPerSecond;
        public ushort Alignment, Bits, Extra;
    }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct WaveCaps
    {
        public ushort Manufacturer, Product;
        public uint Version;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string Name;
        public uint Formats;
        public ushort Channels, Reserved;
        public uint Support;
    }
    [DllImport("winmm.dll")] static extern uint waveOutGetNumDevs();
    [DllImport("winmm.dll", ExactSpelling = true)] static extern uint waveOutGetDevCapsW(UIntPtr id, out WaveCaps caps, int size);
    [StructLayout(LayoutKind.Sequential)]
    struct Header
    {
        public IntPtr Data;
        public uint Length, Recorded;
        public IntPtr User;
        public uint Flags, Loops;
        public IntPtr Next, Reserved;
    }
    [DllImport("winmm.dll")] static extern uint waveOutOpen(out IntPtr device, uint id,
        ref WaveFormat format, IntPtr callback, IntPtr instance, uint flags);
    [DllImport("winmm.dll")] static extern uint waveOutPrepareHeader(IntPtr device, IntPtr header, int size);
    [DllImport("winmm.dll")] static extern uint waveOutUnprepareHeader(IntPtr device, IntPtr header, int size);
    [DllImport("winmm.dll")] static extern uint waveOutWrite(IntPtr device, IntPtr header, int size);
    [DllImport("winmm.dll")] static extern uint waveOutReset(IntPtr device);
    [DllImport("winmm.dll")] static extern uint waveOutClose(IntPtr device);
    [DllImport("winmm.dll")] static extern uint waveOutGetID(IntPtr device, out uint id);
    [DllImport("winmm.dll")] static extern uint waveOutMessage(IntPtr device, uint msg, IntPtr a, IntPtr b);

    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
    class DeviceEnumerator { }
    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IDevices
    {
        void EnumAudioEndpoints(int flow, uint mask, out IntPtr collection);
        void GetDefaultAudioEndpoint(int flow, int role, out IDevice endpoint);
        void GetDevice([MarshalAs(UnmanagedType.LPWStr)] string id, out IDevice endpoint);
    }
    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IDevice
    {
        void Activate(ref Guid iid, uint context, IntPtr parameters,
            [MarshalAs(UnmanagedType.IUnknown)] out object instance);
    }
    [ComImport, Guid("BFA971F1-4D5E-40BB-935E-967039BFBEE4"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface ISessionManager
    {
        void GetAudioSessionControl(IntPtr guid, uint flags, out IntPtr control);
        void GetSimpleAudioVolume(IntPtr guid, uint flags, out ISimpleAudioVolume volume);
    }
    [ComImport, Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface ISimpleAudioVolume
    {
        void SetMasterVolume(float value, IntPtr context);
        void GetMasterVolume(out float value);
        void SetMute([MarshalAs(UnmanagedType.Bool)] bool value, IntPtr context);
        void GetMute([MarshalAs(UnmanagedType.Bool)] out bool value);
    }
}
