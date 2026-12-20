using System;
using System.Collections.Generic;
using WallRally.Sim;

namespace WallRally.Game
{
    /// <summary>
    /// Builds a C# MatchState from the server's JSON MatchState (src/sim/types.ts). TS enum strings map to the C#
    /// enum of the same name without underscores ("swing_fore" → SwingFore); null variant and serveKind map to None.
    /// Events are not decoded: the client takes its events from its own prediction.
    /// </summary>
    public static class StateJson
    {
        static readonly Dictionary<Type, Dictionary<string, object>> EnumCache = new Dictionary<Type, Dictionary<string, object>>();

        public static T En<T>(object v) where T : struct
        {
            if (!EnumCache.TryGetValue(typeof(T), out var map))
            {
                map = new Dictionary<string, object>();
                foreach (T e in Enum.GetValues(typeof(T))) map[e.ToString().ToLowerInvariant()] = e;
                EnumCache[typeof(T)] = map;
            }
            var key = ((string)v).Replace("_", "").ToLowerInvariant();
            if (!map.TryGetValue(key, out var r)) throw new FormatException("Unknown " + typeof(T).Name + " '" + v + "'");
            return (T)r;
        }

        static Dictionary<string, object> O(object v) => (Dictionary<string, object>)v;
        static List<object> A(object v) => (List<object>)v;
        static double D(Dictionary<string, object> o, string k) => (double)o[k];
        static int I(Dictionary<string, object> o, string k) => (int)(double)o[k];
        static bool B(Dictionary<string, object> o, string k) => (bool)o[k];
        static object N(Dictionary<string, object> o, string k) => o.TryGetValue(k, out var v) ? v : null;

        static Vec3 V(object v)
        {
            var o = O(v);
            return new Vec3(D(o, "x"), D(o, "y"), D(o, "z"));
        }

        public static MatchState State(Dictionary<string, object> o)
        {
            var players = A(o["players"]);
            var lastRally = N(o, "lastRally");
            var decision = N(o, "decision");
            return new MatchState
            {
                tick = I(o, "tick"),
                mode = En<Mode>(o["mode"]),
                phase = En<Phase>(o["phase"]),
                phaseT = I(o, "phaseT"),
                rng = (uint)D(o, "rng"),
                ball = Ball(O(o["ball"])),
                players = new[] { Player(O(players[0])), Player(O(players[1])) },
                score = Score(O(o["score"])),
                shotsThisRally = I(o, "shotsThisRally"),
                lastRally = lastRally == null ? null : Rally(O(lastRally)),
                decision = decision == null ? null : Decision(O(decision)),
                judgedShot = I(o, "judgedShot"),
                lets = I(o, "lets"),
            };
        }

        static Ball Ball(Dictionary<string, object> o)
        {
            var spin = O(o["spin"]);
            var shot = N(o, "shot");
            var variant = N(o, "variant");
            var serveKind = N(o, "serveKind");
            var strike = N(o, "strike");
            return new Ball
            {
                p = V(o["p"]),
                v = V(o["v"]),
                lastHitter = I(o, "lastHitter"),
                needFront = B(o, "needFront"),
                floorBounces = I(o, "floorBounces"),
                serve = B(o, "serve"),
                sideBeforeFront = B(o, "sideBeforeFront"),
                shot = shot == null ? (ShotType?)null : En<ShotType>(shot),
                spin = new Spin(D(spin, "top"), D(spin, "side")),
                heat = D(o, "heat"),
                variant = variant == null ? Variant.None : En<Variant>(variant),
                loose = B(o, "loose"),
                serveKind = serveKind == null ? ServeKind.None : En<ServeKind>(serveKind),
                strike = strike == null ? null : Strike(O(strike)),
            };
        }

        static Strike Strike(Dictionary<string, object> o)
        {
            var sc = O(o["scatter"]);
            return new Strike
            {
                contact = V(o["contact"]),
                offset = D(o, "offset"),
                quality = En<Quality>(o["quality"]),
                bits = I(o, "bits"),
                spread = D(o, "spread"),
                scatter = new Scatter(D(sc, "dx"), D(sc, "dz")),
            };
        }

        static Player Player(Dictionary<string, object> o) => new Player
        {
            x = D(o, "x"), z = D(o, "z"), vx = D(o, "vx"), vz = D(o, "vz"),
            swingT = I(o, "swingT"),
            cooldown = I(o, "cooldown"),
            swingHit = B(o, "swingHit"),
            prevBits = I(o, "prevBits"),
            active = B(o, "active"),
            facing = D(o, "facing"),
            skid = I(o, "skid"),
            reach = En<Reach>(o["reach"]),
            recover = I(o, "recover"),
            fore = B(o, "fore"),
            serving = B(o, "serving"),
            anim = En<AnimState>(o["anim"]),
            animT = I(o, "animT"),
            key = En<ShotKey>(o["key"]),
            variantHeld = B(o, "variantHeld"),
            stamina = D(o, "stamina"),
            style = En<PlayStyle>(o["style"]),
            momentum = D(o, "momentum"),
            lungeArm = I(o, "lungeArm"),
            diveArm = I(o, "diveArm"),
            clearT = I(o, "clearT"),
            settle = I(o, "settle"),
            split = I(o, "split"),
            splitBoost = D(o, "splitBoost"),
            autoOff = B(o, "autoOff"),
            autoWait = I(o, "autoWait"),
        };

        static Score Score(Dictionary<string, object> o)
        {
            var pts = A(o["points"]);
            var games = A(o["games"]);
            return new Score
            {
                points = new[] { (int)(double)pts[0], (int)(double)pts[1] },
                games = new[] { (int)(double)games[0], (int)(double)games[1] },
                server = I(o, "server"),
                box = En<BoxSide>(o["box"]),
                bestOf = I(o, "bestOf"),
                winner = I(o, "winner"),
            };
        }

        static RallyResult Rally(Dictionary<string, object> o) => new RallyResult
        {
            winner = I(o, "winner"),
            reason = En<RallyEndReason>(o["reason"]),
            shots = I(o, "shots"),
        };

        static Decision Decision(Dictionary<string, object> o) => new Decision
        {
            call = En<Call>(o["call"]),
            striker = I(o, "striker"),
            reason = En<DecisionReason>(o["reason"]),
        };
    }
}
