using System;
using System.Collections.Generic;
using WallRally.Sim;

namespace WallRally.Control
{
    /// <summary>
    /// Port of the input-independent part of src/game/simple.ts: tap-to-run target, pull release to a buffered press,
    /// auto-clear after hitting, and the landing preview while a pull is held. Pointer handling lives in the view.
    /// </summary>
    public sealed class SimpleControls
    {
        const double AUTO_CLEAR_DIST = 1.6;

        public readonly int me;
        public readonly PullTune tune;
        public double radiusPx = 120;
        public double snap = 0.6;

        public Spot? Target { get; private set; }
        public PullShot AimShot { get; private set; }
        public AimPreview Preview { get; private set; }
        public PullShot LastShot { get; private set; }
        public int Shots { get; private set; }
        PressPlan press;
        int clearedShot = -1;
        MatchState previewState;
        ShotKey previewKey;
        int previewBits;
        Spot? previewTarget;

        public SimpleControls(int me, PullTune tune) { this.me = me; this.tune = tune ?? PullTune.Default; }

        public bool Pressing => press != null;

        public void MoveTo(Spot spot) => Target = Steer.Clamp(spot);
        public void ClearTarget() => Target = null;
        public void Reset() { press = null; Target = null; AimShot = null; Preview = null; clearedShot = -1; previewState = null; }

        public PullShot ShotOf(Pull pull, double ballX) => PullModel.ShotFromPull(pull, ballX, radiusPx, tune, snap);

        /// <summary>Updates the held-pull preview; returns the shot it would play.</summary>
        public PullShot Hold(MatchState s, Pull pull)
        {
            var shot = ShotOf(pull, s.ball.p.x);
            AimShot = shot;
            Preview = PreviewOf(s, shot);
            return shot;
        }

        public void CancelAim() { AimShot = null; Preview = null; }

        public PullShot Release(MatchState s, Pull pull)
        {
            var shot = ShotOf(pull, s.ball.p.x);
            Fire(shot);
            return shot;
        }

        public void Fire(PullShot shot)
        {
            press = Press.New(In.KeyBit(shot.key), shot.bits, tune.BufferTicks);
            LastShot = shot;
            Shots += 1;
            AimShot = null;
            Preview = null;
        }

        AimPreview PreviewOf(MatchState s, PullShot shot)
        {
            if (previewState == s && previewKey == shot.key && previewBits == shot.bits && Nullable.Equals(previewTarget, Target)) return Preview;
            previewState = s; previewKey = shot.key; previewBits = shot.bits; previewTarget = Target;
            return Aim.PredictLanding(s, me, shot, tune.BufferTicks, Target);
        }

        /// <summary>Input bits for this tick.</summary>
        public int Read(MatchState s)
        {
            if (AimShot != null) Preview = PreviewOf(s, AimShot);
            var pl = s.players[me];
            if (press != null)
            {
                var tick = Press.Tick(s, me, press, Target);
                press = tick.press;
                return tick.bits;
            }
            if (ShouldClear(s))
            {
                clearedShot = s.shotsThisRally;
                return In.LUNGE;
            }
            if (Target == null) return 0;
            if (Steer.Arrived(pl, Target.Value)) { Target = null; return 0; }
            return Steer.Bits(pl, Target.Value);
        }

        bool ShouldClear(MatchState s)
        {
            if (Target != null || s.phase != Phase.Rally || Press.MyTurn(s, me) || clearedShot == s.shotsThisRally) return false;
            var a = s.players[me];
            var b = s.players[1 - me];
            return a.clearT == 0 && Math.Sqrt((a.x - b.x) * (a.x - b.x) + (a.z - b.z) * (a.z - b.z)) <= AUTO_CLEAR_DIST;
        }
    }
}
