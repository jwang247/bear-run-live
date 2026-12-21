#requires -Version 5.1
# Compile the actual queue with a deterministic console test. No stage, audio or network.
$ErrorActionPreference = 'Stop'
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$queue = Join-Path $PSScriptRoot 'BearFrameQueue.cs'
foreach ($item in @($compiler, $queue)) {
    if (-not (Test-Path -LiteralPath $item -PathType Leaf)) { throw "Missing file $item" }
}
$temp = Join-Path ([IO.Path]::GetTempPath()) ('BearQueue-' + [Guid]::NewGuid().ToString('N'))
$source = Join-Path $temp 'QueueChecks.cs'
$exe = Join-Path $temp 'QueueChecks.exe'
$test = @'
using System;

internal static class QueueChecks
{
    const int Bytes = 16;
    static void Check(bool pass, string message)
    {
        if (!pass) throw new InvalidOperationException(message);
    }

    static void Push(BearFrameQueue queue, int id, byte[] held = null)
    {
        byte[] frame = queue.Rent();
        Check(frame != null && frame.Length == Bytes, "invalid rented buffer");
        Check(!Object.ReferenceEquals(frame, held), "a displayed frame was rented again");
        Buffer.BlockCopy(BitConverter.GetBytes(id), 0, frame, 0, 4);
        queue.Push(frame);
    }

    static void Read(BearFrameQueue queue, int expected)
    {
        var frame = queue.Take();
        Check(frame != null, "no frame at " + expected);
        int actual = BitConverter.ToInt32(frame, 0);
        Check(actual == expected, "expected frame " + expected + ", received " + actual);
        queue.Return(frame);
    }

    static void Bursts()
    {
        // Exact 1/90 s ticks. Every nine ticks, deliver four or five frames.
        // Every two ticks, consume one. At ties the decoder completes first.
        var queue = new BearFrameQueue(Bytes);
        int written = 0, shown = 0, peak = 0;
        for (int tick = 1; tick <= 60 * 90; tick++)
        {
            if (tick % 9 == 0)
                while (written < tick / 2) Push(queue, ++written);
            peak = Math.Max(peak, queue.Count);
            if (tick % 2 != 0) continue;
            if (written < 6) Check(queue.Take() == null, "started before six frames");
            else Read(queue, ++shown);
        }
        Check(written == 2700 && shown == 2692, "unexpected 60-second cadence");
        Check(queue.Count == written - shown && peak <= 9 && queue.Dropped == 0, "burst backlog");
        int tail = queue.Count;
        while (shown < written) Read(queue, ++shown);
        Check(queue.Take() == null && queue.Count == 0, "stale frame after drain");
        Console.WriteLine("PASS 60s at 45 fps: 600 batches, 2700 frames, peak {0}, tail {1}, no drops", peak, tail);
    }

    static void OverflowAndReconnect()
    {
        var queue = new BearFrameQueue(Bytes);
        for (int i = 1; i <= 5; i++) Push(queue, i);
        Check(queue.Take() == null && queue.Count == 5, "short startup buffer");
        Push(queue, 6);
        var held = queue.Take();
        Check(held != null && BitConverter.ToInt32(held, 0) == 1, "sixth frame did not start FIFO");
        for (int i = 7; i <= 40; i++)
        {
            Push(queue, i, held);
            Check(queue.Count <= 9, "queue exceeded its cap");
        }
        Check(queue.Count == 9 && queue.Dropped == 30, "overflow accounting");
        for (int i = 32; i <= 34; i++) Read(queue, i);
        queue.Clear();
        Check(queue.Count == 0 && queue.Take() == null, "stale frames after reconnect");
        for (int i = 101; i <= 105; i++) Push(queue, i, held);
        Check(queue.Take() == null, "reconnect skipped prebuffer");
        Push(queue, 106, held);
        for (int i = 101; i <= 106; i++) Read(queue, i);
        Check(BitConverter.ToInt32(held, 0) == 1, "display buffer overwritten");
        queue.Return(held);
        Console.WriteLine("PASS six-frame startup, nine-frame cap, oldest eviction, reconnect and buffer ownership");
    }

    static int Main()
    {
        try { Bursts(); OverflowAndReconnect(); return 0; }
        catch (Exception error) { Console.Error.WriteLine(error.Message); return 1; }
    }
}
'@
New-Item -ItemType Directory -Path $temp | Out-Null
try {
    [IO.File]::WriteAllText($source, $test, [Text.Encoding]::UTF8)
    & $compiler /nologo /target:exe /langversion:5 /codepage:65001 /optimize+ "/out:$exe" $queue $source
    if ($LASTEXITCODE -ne 0) { throw 'Frame queue check failed to compile.' }
    & $exe
    if ($LASTEXITCODE -ne 0) { throw 'Frame queue check failed.' }
} finally {
    foreach ($file in @($source, $exe)) {
        if (Test-Path -LiteralPath $file -PathType Leaf) { Remove-Item -LiteralPath $file }
    }
    Remove-Item -LiteralPath $temp
}
