using System;
using WallRally.Control;
using WallRally.Sim;

/// <summary>Checks of the pull-to-shot model, the landing circle and scoring. Exit code = number of failures.</summary>
static class Tests
{
    static int failed, passed;

    static void Check(bool ok, string name)
    {
        if (ok) passed++; else failed++;
        Console.WriteLine((ok ? "PASS " : "FAIL ") + name);
    }

    static Pull PullAt(double angleDeg, double lengthPx, double speedPx)
    {
        double a = angleDeg * Math.PI / 180;
        return new Pull(Math.Sin(a) * lengthPx, -Math.Cos(a) * lengthPx, speedPx);
    }

    static double Speed(Vec3 v) => Math.Sqrt(v.x * v.x + v.y * v.y + v.z * v.z);

    static Launch LaunchOf(PullShot s, Vec3 ball) =>
        Shots.PlanShot(new ShotPlan { type = Shots.TypeOf(s.key), offset = 0, bits = s.bits }, ball);

    public static int Run()
    {
        var t = PullTune.Default;
        const double R = 120, leftBall = 2.0, mid = 3.2;
        Func<Pull, double, PullShot> shot = (p, x) => PullModel.ShotFromPull(p, x, R, t, 0);
        double slow = 0.5 * R, fast = 12 * R;

        // Direction
        var straight = shot(PullAt(0, 80, 3 * R), leftBall);
        Check(straight.key == ShotKey.Drive && (straight.bits & (In.LEFT | In.RIGHT)) == 0, "direction: straight pull = straight drive, no lateral bit");
        var cross = shot(PullAt(35, 80, 3 * R), leftBall);
        Check((cross.bits & In.RIGHT) != 0 && cross.cross, "direction: pull 35deg right from the left side = cross-court");
        var line = shot(PullAt(-35, 80, 3 * R), leftBall);
        Check((line.bits & In.LEFT) != 0 && !line.cross, "direction: pull 35deg toward the near wall = not cross");
        Check(shot(PullAt(-80, 80, 3 * R), leftBall).key == ShotKey.Boast, "direction: sideways toward the near wall = boast");
        Check(shot(PullAt(80, 80, 3 * R), leftBall).key == ShotKey.Rboast, "direction: sideways toward the far wall = reverse boast");
        var back = shot(PullAt(170, 80, 3 * R), leftBall);
        Check(back.back && (back.bits & In.BACK) != 0, "direction: pull backwards = back-glass boast");

        // Speed and length
        var kill = shot(PullAt(0, R, fast), mid);
        var lob = shot(PullAt(0, R, slow), mid);
        var drop = shot(PullAt(0, 22, slow), mid);
        var drive = shot(PullAt(0, 0.6 * R, 0.6 * fast), mid);
        Check(kill.key == ShotKey.Kill, "pull: fast + long = kill (" + PullModel.Label(kill) + ")");
        Check(lob.key == ShotKey.Lob, "pull: slow + long = lob (" + PullModel.Label(lob) + ")");
        Check(drop.key == ShotKey.Drop, "pull: slow + short = drop (" + PullModel.Label(drop) + ")");
        Check(drive.key == ShotKey.Drive, "pull: medium = drive (" + PullModel.Label(drive) + ")");
        Check(shot(PullAt(0, R, fast), mid).power > shot(PullAt(0, R, fast / 3), mid).power, "pull: faster drag = more power");
        Check(shot(PullAt(0, R, slow), mid).length > shot(PullAt(0, R / 2, slow), mid).length, "pull: longer drag = longer (higher) shot");

        var ball = new Vec3(3.2, 0.8, 6.8);
        var kv = LaunchOf(kill, ball).v; var lv = LaunchOf(lob, ball).v; var dv = LaunchOf(drop, ball).v; var drv = LaunchOf(drive, ball).v;
        Check(Speed(kv) > Speed(lv) && Math.Abs(kv.z) > Math.Abs(lv.z) && Speed(drv) > Speed(dv), $"launch: same length, faster drag = faster ball (lob {Speed(lv):F1} -> kill {Speed(kv):F1} m/s, forward pace {Math.Abs(lv.z):F1} -> {Math.Abs(kv.z):F1}; drop {Speed(dv):F1} < drive {Speed(drv):F1})");
        Check(lv.y > drv.y && lv.y > kv.y, $"launch: lob climbs steepest (vy lob {lv.y:F1}, drive {drv.y:F1}, kill {kv.y:F1})");
        var land = Aim.LandingOf(ball, lv, LaunchOf(lob, ball).spin, 0);
        var landDrop = Aim.LandingOf(ball, dv, LaunchOf(drop, ball).spin, 0);
        Check(land != null && landDrop != null && land.Value.z > landDrop.Value.z + 3, "landing: lob lands deep, drop lands short");

        // Landing circle
        double still = Accuracy.SpreadRadius(PlayStyle.Allround, 100, 0, C.REACH * 0.6, Reach.Normal, 0, 0);
        double running = Accuracy.SpreadRadius(PlayStyle.Allround, 100, 0, C.REACH * 0.6, Reach.Normal, 0, C.PLAYER_SPEED);
        double late = Accuracy.SpreadRadius(PlayStyle.Allround, 100, 0.8, C.REACH * 0.6, Reach.Normal, 0, 0);
        double early = Accuracy.SpreadRadius(PlayStyle.Allround, 100, -0.8, C.REACH * 0.6, Reach.Normal, 0, 0);
        Check(running > still * 1.1, $"circle: running grows it ({still:F2} -> {running:F2} m)");
        Check(late > still * 1.5 && Math.Abs(late - early) < 1e-9, $"circle: early/late timing grows it ({still:F2} -> {late:F2} m)");
        double control = Accuracy.SpreadRadius(PlayStyle.Control, 100, 0, C.REACH * 0.6, Reach.Normal, 0, 0);
        double power = Accuracy.SpreadRadius(PlayStyle.Power, 100, 0, C.REACH * 0.6, Reach.Normal, 0, 0);
        Check(control < power, $"circle: accurate player has a smaller circle (control {control:F2} < power {power:F2})");
        uint seed = 7; int inside = 0, inner = 0, n = 20000; const double rad = 1.0;
        for (int i = 0; i < n; i++)
        {
            var sc = Accuracy.ScatterIn(rad, Rng.Next(ref seed), Rng.Next(ref seed));
            double d = Math.Sqrt(sc.dx * sc.dx + sc.dz * sc.dz);
            if (d <= rad + 1e-9) inside++;
            if (d <= rad / Math.Sqrt(2)) inner++;
        }
        Check(inside == n && Math.Abs(inner / (double)n - 0.5) < 0.02, $"circle: scatter uniform in the disc (inside {inside}/{n}, inner-half share {inner / (double)n:F3})");

        // Scoring
        var sc0 = Scoring.NewScore(1, 0);
        Scoring.PointOutcome o = default;
        for (int i = 0; i < 11; i++) { o = Scoring.AwardPoint(sc0, 0); sc0 = o.score; }
        Check(o.gameWinner == 0 && o.matchWinner == 0 && sc0.winner == 0, "scoring: 11-0 wins a best-of-1 match");
        var tie = Scoring.NewScore(1, 0); tie.points = new[] { 10, 10 };
        var o1 = Scoring.AwardPoint(tie, 1);
        Check(o1.gameWinner == -1 && o1.score.points[1] == 11, "scoring: 11-10 is not a win (win by two)");
        var o2 = Scoring.AwardPoint(o1.score, 1);
        Check(o2.matchWinner == 1, "scoring: 12-10 wins");
        var sv = Scoring.NewScore(1, 0);
        var a1 = Scoring.AwardPoint(sv, 0);
        Check(a1.score.server == 0 && a1.score.box == BoxSide.L, "scoring: server keeps serve and changes box");
        var a2 = Scoring.AwardPoint(a1.score, 1);
        Check(a2.score.server == 1 && a2.score.box == BoxSide.R, "scoring: receiver wins = hand-out, serves from right");
        var b3 = Scoring.NewScore(3, 0); b3.points = new[] { 10, 0 };
        var g1 = Scoring.AwardPoint(b3, 0);
        Check(g1.gameWinner == 0 && g1.matchWinner == -1 && g1.score.points[0] == 0 && g1.score.games[0] == 1, "scoring: best-of-3 game 1 does not end the match");

        // Full AI match through the sim ends on a legal score
        var s = Match.Create(1, 99);
        var m0 = Ai.Create(100, Ai.ProfileOf(Difficulty.Hard)); var m1 = Ai.Create(101, Ai.ProfileOf(Difficulty.Normal));
        int guard = 0;
        while (!Match.IsOver(s) && guard++ < 200000) s = Match.Step(s, Ai.Input(Ai.ViewFor(s, 0), 0, m0), Ai.Input(Ai.ViewFor(s, 1), 1, m1));
        var p = s.score.points; int w = s.score.winner;
        Check(Match.IsOver(s) && p[w] >= C.POINTS_TO_WIN && p[w] - p[1 - w] >= 2, $"scoring: AI match ends {p[0]}-{p[1]}, winner side {w}");

        // Ratings match src/game/ratings.ts (values printed by tools/parity/ratings.test.ts)
        var web = new System.Collections.Generic.Dictionary<string, string>
        {
            ["baobo"] = "8,5,6,5", ["dada"] = "6,6,6,6", ["jimmy"] = "6,5,9,7", ["xiaobai"] = "4,9,5,7",
        };
        foreach (var c in WallRally.Game.Roster.All)
        {
            var got = string.Join(",", WallRally.Game.Roster.Ratings(c.style));
            Check(got == web[c.id], $"ratings: {c.id} = {got} (web {web[c.id]})");
        }

        Console.WriteLine($"{passed} passed, {failed} failed");
        return failed;
    }
}
