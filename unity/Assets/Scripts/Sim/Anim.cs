using static WallRally.Sim.C;

namespace WallRally.Sim
{
    /// <summary>Port of src/sim/anim.ts.</summary>
    public static class Anim
    {
        static int PauseWinner(MatchState s)
        {
            int rallyWinner = s.lastRally != null ? s.lastRally.winner : -1;
            if (s.phase == Phase.MatchOver) return s.score.winner == -1 ? rallyWinner : s.score.winner;
            if (s.phase == Phase.Point || s.phase == Phase.GameOver) return rallyWinner;
            return -1;
        }

        public static AnimState Derive(MatchState s, int side)
        {
            var pl = s.players[side];
            int winner = PauseWinner(s);
            if (winner != -1 && s.mode == Mode.Match) return winner == side ? AnimState.Celebrate : AnimState.Dejected;
            if (pl.recover > 0 && pl.reach == Reach.Dive) return AnimState.Dive;
            if (pl.recover > 0 && pl.reach == Reach.Lunge) return AnimState.Lunge;
            if (pl.swingT >= 0 && pl.serving) return AnimState.Serve;
            if (pl.swingT >= 0) return pl.fore ? AnimState.SwingFore : AnimState.SwingBack;
            double v = PlayerSim.SpeedOf(pl);
            if (v >= RUN_SPEED) return AnimState.Run;
            if (pl.anim == AnimState.Run && (pl.prevBits & In.GLIDE) != 0 && v > SHUFFLE_SPEED) return AnimState.Run;
            if (v > SHUFFLE_SPEED) return AnimState.Shuffle;
            return AnimState.Idle;
        }

        /// <summary>Writes the current animation state into both players. Mutates `s`.</summary>
        public static void Update(MatchState s)
        {
            for (int side = 0; side < 2; side++)
            {
                var pl = s.players[side];
                var next = Derive(s, side);
                pl.animT = next == pl.anim ? pl.animT + 1 : 0;
                pl.anim = next;
            }
        }
    }
}
