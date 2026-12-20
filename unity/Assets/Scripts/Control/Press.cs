using System;
using WallRally.Sim;

namespace WallRally.Control
{
    /// <summary>Port of src/game/steer.ts.</summary>
    public static class Steer
    {
        public const double ARRIVE_RADIUS = 0.22;
        const double AXIS_DEAD = 0.1, STOP_LOOKAHEAD = 0.13;

        public static Spot Clamp(Spot s) => new Spot(
            Math.Max(C.PLAYER_RADIUS, Math.Min(C.COURT_W - C.PLAYER_RADIUS, s.x)),
            Math.Max(0.6, Math.Min(C.COURT_L - C.PLAYER_RADIUS, s.z)));

        static int AxisBit(double delta, double v, int plus, int minus)
        {
            if (Math.Abs(delta) < AXIS_DEAD) return 0;
            if (v * delta > 0 && Math.Abs(delta) <= Math.Abs(v) * STOP_LOOKAHEAD) return 0;
            return delta > 0 ? plus : minus;
        }

        public static int Bits(Player pl, Spot t)
        {
            int dirs = AxisBit(t.x - pl.x, pl.vx, In.RIGHT, In.LEFT) | AxisBit(t.z - pl.z, pl.vz, In.BACK, In.FORWARD);
            return dirs == 0 ? 0 : dirs | In.GLIDE;
        }

        public static bool Arrived(Player pl, Spot t) =>
            Math.Sqrt((t.x - pl.x) * (t.x - pl.x) + (t.z - pl.z) * (t.z - pl.z)) <= ARRIVE_RADIUS && Math.Sqrt(pl.vx * pl.vx + pl.vz * pl.vz) < 0.6;
    }

    public sealed class PressPlan
    {
        public int key, bits, ticks, buffer;
        public bool waiting;
        public PressPlan With(bool waiting, int ticks, int buffer) => new PressPlan { key = key, bits = bits, waiting = waiting, ticks = ticks, buffer = buffer };
    }

    public enum PressEvent { Buffered, Fired, Waiting, Dropped, Holding }

    public struct PressTick
    {
        public int bits;
        public PressPlan press;
        public PressEvent ev;
        public PressTick(int bits, PressPlan press, PressEvent ev) { this.bits = bits; this.press = press; this.ev = ev; }
    }

    /// <summary>Port of src/game/press.ts: a released pull waits, buffers until the sweet spot, then holds the swing.</summary>
    public static class Press
    {
        public const int PRESS_WAIT_TICKS = 12;
        public const int HOLD_TICKS = (int)C.SWING_TICKS + 2;

        public static PressPlan New(int key, int bits, int bufferTicks) =>
            new PressPlan { key = key, bits = bits, waiting = true, ticks = PRESS_WAIT_TICKS, buffer = bufferTicks };

        public static bool MyTurn(MatchState s, int me) => s.phase != Phase.Rally || s.mode == Mode.Practice || s.ball.lastHitter != me;

        public static bool SwingEarly(MatchState s, int me)
        {
            if (s.phase != Phase.Rally || !MyTurn(s, me)) return false;
            int k = Aim.TicksToContact(s, me);
            return k < 0 || k > C.SWING_SWEET;
        }

        public static int SteerTo(MatchState s, int me, Spot? target)
        {
            var pl = s.players[me];
            return target == null || Steer.Arrived(pl, target.Value) ? 0 : Steer.Bits(pl, target.Value);
        }

        public static PressTick Tick(MatchState s, int me, PressPlan p, Spot? target)
        {
            var pl = s.players[me];
            bool ready = pl.swingT < 0 && pl.cooldown == 0;
            int reach = MyTurn(s, me) ? Aim.ReachBits(s, me) : 0;
            if (p.waiting)
            {
                if (ready && p.buffer > 0 && SwingEarly(s, me))
                    return new PressTick(SteerTo(s, me, target), p.With(true, p.ticks, p.buffer - 1), PressEvent.Buffered);
                if (ready)
                {
                    int variant = pl.momentum >= C.MOMENTUM_MAX ? In.VARIANT : 0;
                    return new PressTick((p.key | p.bits | reach | variant) & In.MASK, p.With(false, HOLD_TICKS, p.buffer), PressEvent.Fired);
                }
                int t = p.ticks - 1;
                return new PressTick(0, t <= 0 ? null : p.With(true, t, p.buffer), t <= 0 ? PressEvent.Dropped : PressEvent.Waiting);
            }
            int h = p.ticks - 1;
            return new PressTick((p.bits | reach) & In.MASK, h <= 0 ? null : p.With(false, h, p.buffer), PressEvent.Holding);
        }
    }
}
