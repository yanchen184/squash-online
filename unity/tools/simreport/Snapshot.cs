using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using WallRally.Game;
using WallRally.Sim;

/// <summary>Decodes the JSON snapshots written by tools/parity/snapshot.test.ts, replays the recorded inputs and compares every tick.</summary>
static class Snapshot
{
    public static int Run(string path)
    {
        int cases = 0, bad = 0;
        foreach (var raw in File.ReadAllLines(path))
        {
            if (raw.Trim().Length == 0) continue;
            cases++;
            var o = (Dictionary<string, object>)Json.Parse(raw);
            var s = StateJson.State((Dictionary<string, object>)o["state"]);
            var inputs = (List<object>)o["inputs"];
            var expect = (List<object>)o["expect"];
            for (int i = 0; i < inputs.Count; i++)
            {
                var pair = (List<object>)inputs[i];
                s = Match.Step(s, (int)(double)pair[0], (int)(double)pair[1]);
                string want = Norm((string)expect[i]), got = Norm(Line(s));
                if (want == got) continue;
                bad++;
                Console.WriteLine($"MISMATCH seed {o["seed"]} tick {s.tick}\n  ts: {want}\n  cs: {got}");
                break;
            }
        }
        Console.WriteLine($"snapshot: {cases} cases, {bad} mismatched");
        return cases > 0 && bad == 0 ? 0 : 1;
    }

    static string Norm(string l) => l.Replace("_", "").ToLowerInvariant();

    static string Line(MatchState s)
    {
        var ci = CultureInfo.InvariantCulture;
        Func<double, string> f = n => n.ToString("F9", ci);
        var b = s.ball;
        var p = s.players;
        return string.Join(" ", new[] {
            s.tick.ToString(ci), s.phase.ToString(), s.phaseT.ToString(ci), s.rng.ToString(ci),
            f(b.p.x), f(b.p.y), f(b.p.z), f(b.v.x), f(b.v.y), f(b.v.z), b.lastHitter.ToString(ci), b.shot.HasValue ? b.shot.Value.ToString() : "-",
            f(p[0].x), f(p[0].z), p[0].swingT.ToString(ci), f(p[1].x), f(p[1].z), p[1].swingT.ToString(ci),
            s.score.points[0] + "-" + s.score.points[1], s.score.server.ToString(ci), s.shotsThisRally.ToString(ci), s.lets.ToString(ci) });
    }
}
