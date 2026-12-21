using System;
using System.Collections.Generic;

// The encoder sends 4–5 frames together. Exchange only buffer references
// under the lock. Neither pipe reads nor GDI drawing should block the other.
internal sealed class BearFrameQueue
{
    const int PreRoll = 6, Capacity = 9;
    readonly Queue<byte[]> ready = new Queue<byte[]>(Capacity);
    readonly Stack<byte[]> free = new Stack<byte[]>(Capacity + 2);
    bool primed;
    long dropped;

    public BearFrameQueue(int frameBytes)
    {
        // At most one frame is being filled and one is being presented.
        for (int i = 0; i < Capacity + 2; i++) free.Push(new byte[frameBytes]);
    }

    public int Count { get { lock (ready) return ready.Count; } }
    public long Dropped { get { lock (ready) return dropped; } }
    public byte[] Rent() { lock (ready) return free.Pop(); }
    public void Return(byte[] frame) { lock (ready) free.Push(frame); }

    public void Push(byte[] frame)
    {
        lock (ready) {
            if (ready.Count == Capacity) {
                free.Push(ready.Dequeue());
                dropped++;
            }
            ready.Enqueue(frame);
            if (ready.Count >= PreRoll) primed = true;
        }
    }

    public byte[] Take()
    {
        lock (ready) return primed && ready.Count != 0 ? ready.Dequeue() : null;
    }

    public void Clear()
    {
        lock (ready) {
            while (ready.Count != 0) free.Push(ready.Dequeue());
            primed = false;
        }
    }
}
