using System;
using System.Globalization;
using WallRally.Sim;

namespace WallRally.Game
{
    /// <summary>Per-frame motion of the drawn ball and opponent during online rallies, reported to the page as "netstats".</summary>
    public sealed class NetStats
    {
        /// <summary>A drawn opponent step longer than this in one frame (metres) counts as a teleport.</summary>
        public const double OppStepLimit = 0.35;
        /// <summary>A drawn ball step longer than its own speed allows by more than this (metres) counts as a teleport.</summary>
        public const double BallExcessLimit = 0.5;

        public int frames, teleports, snaps;
        public double oppMaxStep, ballMaxExcess;

        public void Reset() { frames = teleports = snaps = 0; oppMaxStep = ballMaxExcess = 0; }

        public void Frame(MatchState prev, MatchState cur, int them, float dt)
        {
            frames++;
            if (prev == null || prev.phase != Phase.Rally || cur.phase != Phase.Rally) return;
            var a = prev.players[them];
            var b = cur.players[them];
            double opp = Math.Sqrt((b.x - a.x) * (b.x - a.x) + (b.z - a.z) * (b.z - a.z));
            var d = new Vec3(cur.ball.p.x - prev.ball.p.x, cur.ball.p.y - prev.ball.p.y, cur.ball.p.z - prev.ball.p.z);
            double speed = Math.Max(Len(prev.ball.v), Len(cur.ball.v));
            double excess = Len(d) - speed * dt * 1.25;
            oppMaxStep = Math.Max(oppMaxStep, opp);
            ballMaxExcess = Math.Max(ballMaxExcess, excess);
            if (opp > OppStepLimit || excess > BallExcessLimit) teleports++;
        }

        public string Json()
        {
            var ci = CultureInfo.InvariantCulture;
            return "{\"type\":\"netstats\",\"frames\":" + frames + ",\"teleports\":" + teleports + ",\"snaps\":" + snaps
                + ",\"oppMaxStep\":" + oppMaxStep.ToString("F3", ci) + ",\"ballMaxExcess\":" + ballMaxExcess.ToString("F3", ci) + "}";
        }

        static double Len(Vec3 v) => Math.Sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
    }
}
