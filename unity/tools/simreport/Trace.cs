using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using WallRally.Sim;

/// <summary>Same per-tick trace as tools/parity/trace.test.ts, for line-by-line comparison with the web sim.</summary>
static class Trace
{
    public static void Run(string seedsArg, string outPath)
    {
        var lines = new List<string>();
        var ci = CultureInfo.InvariantCulture;
        foreach (var part in seedsArg.Split(','))
        {
            uint seed = uint.Parse(part);
            var s = Match.Create(1, seed);
            var m0 = Ai.Create(seed + 1, Ai.ProfileOf(Difficulty.Hard));
            var m1 = Ai.Create(seed + 2, Ai.ProfileOf(Difficulty.Normal));
            for (int t = 0; t < 60 * 60 * 20 && !Match.IsOver(s); t++)
            {
                int a = Ai.Input(Ai.ViewFor(s, 0), 0, m0);
                int b = Ai.Input(Ai.ViewFor(s, 1), 1, m1);
                s = Match.Step(s, a, b);
                Func<double, string> f = n => n.ToString("F6", ci);
                lines.Add($"{seed} {s.tick} {a} {b} {Phase(s.phase)} {f(s.ball.p.x)} {f(s.ball.p.y)} {f(s.ball.p.z)} {f(s.players[0].x)} {f(s.players[0].z)} {f(s.players[1].x)} {f(s.players[1].z)} {s.score.points[0]}-{s.score.points[1]}");
            }
        }
        File.WriteAllText(outPath, string.Join("\n", lines) + "\n");
    }

    static string Phase(Phase p) => p == WallRally.Sim.Phase.GameOver ? "gameover" : p == WallRally.Sim.Phase.MatchOver ? "matchover" : p.ToString().ToLowerInvariant();
}
