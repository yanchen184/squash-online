using System;
using static WallRally.Sim.C;

namespace WallRally.Sim
{
    public enum LineCall { None, Tin, Out }

    /// <summary>Port of src/sim/court.ts.</summary>
    public static class Court
    {
        const double TOUCH_EPS = 1e-9;
        static readonly double SIDE_REACH = BALL_RADIUS * Hypot(1, (FRONT_OUT - BACK_OUT) / COURT_L);
        public static readonly double T_X = CENTER_X;
        public static readonly double T_Z = SHORT_LINE + 0.4;

        public static double Hypot(double a, double b) => Math.Sqrt(a * a + b * b);

        public static double SideOutHeight(double z)
        {
            double t = Math.Min(1, Math.Max(0, z / COURT_L));
            return FRONT_OUT + (BACK_OUT - FRONT_OUT) * t;
        }

        public static double OutHeight(Wall wall, double z = 0)
        {
            if (wall == Wall.Front) return FRONT_OUT;
            if (wall == Wall.Back) return BACK_OUT;
            return SideOutHeight(z);
        }

        public static LineCall WallCall(Wall wall, double y, double z = 0)
        {
            if (wall == Wall.Front && y - BALL_RADIUS <= TIN + TOUCH_EPS) return LineCall.Tin;
            double reach = wall == Wall.Left || wall == Wall.Right ? SIDE_REACH : BALL_RADIUS;
            return y + reach >= OutHeight(wall, z) - TOUCH_EPS ? LineCall.Out : LineCall.None;
        }

        public static bool AboveServiceLine(double y) => y - BALL_RADIUS > SERVICE_LINE + TOUCH_EPS;

        public static (double x, double z) BoxCenter(BoxSide box) =>
            (box == BoxSide.R ? COURT_W - BOX / 2 : BOX / 2, SHORT_LINE + BOX / 2);

        public static bool InServeQuarter(BoxSide box, double x, double z)
        {
            if (z < SHORT_LINE || z > COURT_L) return false;
            return box == BoxSide.R ? x <= CENTER_X : x >= CENTER_X;
        }

        public static (double x, double z) ReceiverSpot(BoxSide box) =>
            (box == BoxSide.R ? 1.5 : COURT_W - 1.5, SHORT_LINE + 2.3);

        public static int Other(int side) => side == 0 ? 1 : 0;
    }

    /// <summary>Port of src/sim/scoring.ts. Returns new Score objects.</summary>
    public static class Scoring
    {
        public static Score NewScore(int bestOf, int firstServer) =>
            new Score { points = new[] { 0, 0 }, games = new[] { 0, 0 }, server = firstServer, box = BoxSide.R, bestOf = bestOf, winner = -1 };

        public static int GamesToWin(int bestOf) => bestOf == 3 ? 2 : 1;

        public static bool IsGameWon(int[] points, int side)
        {
            int mine = points[side];
            int theirs = points[Court.Other(side)];
            return mine >= POINTS_TO_WIN && mine - theirs >= 2;
        }

        public struct PointOutcome
        {
            public Score score;
            public int gameWinner;
            public int matchWinner;
        }

        public static PointOutcome AwardPoint(Score score, int winner)
        {
            if (score.winner != -1) return new PointOutcome { score = score, gameWinner = -1, matchWinner = -1 };
            var points = new[] { score.points[0], score.points[1] };
            points[winner] += 1;
            bool keepsServe = score.server == winner;
            var box = keepsServe ? (score.box == BoxSide.R ? BoxSide.L : BoxSide.R) : BoxSide.R;
            if (!IsGameWon(points, winner))
            {
                var next = score.Clone();
                next.points = points;
                next.server = winner;
                next.box = box;
                return new PointOutcome { score = next, gameWinner = -1, matchWinner = -1 };
            }
            var games = new[] { score.games[0], score.games[1] };
            games[winner] += 1;
            bool matchOver = games[winner] >= GamesToWin(score.bestOf);
            var done = score.Clone();
            done.points = matchOver ? points : new[] { 0, 0 };
            done.games = games;
            done.server = winner;
            done.box = BoxSide.R;
            done.winner = matchOver ? winner : -1;
            return new PointOutcome { score = done, gameWinner = winner, matchWinner = matchOver ? winner : -1 };
        }
    }
}
