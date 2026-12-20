using System;
using System.Globalization;
using WallRally.Sim;

namespace WallRally.Game
{
    /// <summary>Per-frame motion of the drawn ball and opponent during online rallies, reported to the page as "netstats".</summary>
    public sealed class NetStats
    {
        /// <summary>A drawn ball or opponent step longer than its own speed allows by more than this (metres) counts as a teleport.</summary>
        public const double ExcessLimit = 0.4;

        public int frames, teleports, snaps;
        public double oppMaxExcess, ballMaxExcess;

        public void Reset() { frames = teleports = snaps = 0; oppMaxExcess = ballMaxExcess = 0; }

        public void Frame(MatchState prev, MatchState cur, int them, float dt)
        {
            frames++;
            if (prev == null || prev.phase != Phase.Rally || cur.phase != Phase.Rally) return;
            var a = prev.players[them];
            var b = cur.players[them];
            double oppSpeed = Math.Max(Math.Sqrt(a.vx * a.vx + a.vz * a.vz), Math.Sqrt(b.vx * b.vx + b.vz * b.vz));
            double opp = Math.Sqrt((b.x - a.x) * (b.x - a.x) + (b.z - a.z) * (b.z - a.z)) - oppSpeed * dt * 1.25;
            var d = new Vec3(cur.ball.p.x - prev.ball.p.x, cur.ball.p.y - prev.ball.p.y, cur.ball.p.z - prev.ball.p.z);
            double speed = Math.Max(Len(prev.ball.v), Len(cur.ball.v));
            double excess = Len(d) - speed * dt * 1.25;
            oppMaxExcess = Math.Max(oppMaxExcess, opp);
            ballMaxExcess = Math.Max(ballMaxExcess, excess);
            if (opp > ExcessLimit || excess > ExcessLimit) teleports++;
        }

        public string Json()
        {
            var ci = CultureInfo.InvariantCulture;
            return "{\"type\":\"netstats\",\"frames\":" + frames + ",\"teleports\":" + teleports + ",\"snaps\":" + snaps
                + ",\"oppMaxExcess\":" + oppMaxExcess.ToString("F3", ci) + ",\"ballMaxExcess\":" + ballMaxExcess.ToString("F3", ci) + "}";
        }

        static double Len(Vec3 v) => Math.Sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
    }
}
