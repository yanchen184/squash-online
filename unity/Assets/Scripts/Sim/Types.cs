using System.Collections.Generic;

namespace WallRally.Sim
{
    public enum PlayStyle { Allround, Power, Speed, Control }
    public enum ShotType { Serve, Drive, Cross, Drop, Lob, Kill, Boast, Rboast, Bwboast, Retrieve }
    public enum ShotKey { Drive, Drop, Lob, Kill, Boast, Rboast }
    public enum Variant { None, Slice, Disguise, Smash, Deception }
    public enum Quality { Perfect, Good, Loose }
    public enum ServeKind { None, Lob, Hard, Slice, Body, Angle }
    public enum BoxSide { L, R }
    public enum Phase { Serve, Rally, Point, GameOver, MatchOver, Feed }
    public enum Mode { Match, Practice }
    public enum RallyEndReason { Tin, Out, Double, NotFront, ServeFault, Forfeit, Stroke }
    public enum Call { Let, Stroke, NoLet }
    public enum DecisionReason { BlockedPath, SwingSpace, OnShotLine, Cleared, Unreachable }
    public enum AnimState { Idle, Run, Shuffle, SwingFore, SwingBack, Lunge, Dive, Serve, Celebrate, Dejected }
    public enum Reach { Normal, Lunge, Dive }
    public enum Wall { Front, Left, Right, Back, Ceiling, Floor }
    public enum EventType { Hit, Clear, Collide, Wall, Floor, Tin, Out, RallyEnd, Decision, Game, Match }

    public struct Vec3
    {
        public double x, y, z;
        public Vec3(double x, double y, double z) { this.x = x; this.y = y; this.z = z; }
    }

    public struct Spin
    {
        public double top, side;
        public Spin(double top, double side) { this.top = top; this.side = side; }
    }

    public struct Scatter
    {
        public double dx, dz;
        public Scatter(double dx, double dz) { this.dx = dx; this.dz = dz; }
    }

    public sealed class Decision
    {
        public Call call;
        public int striker;
        public DecisionReason reason;
    }

    public sealed class Strike
    {
        public Vec3 contact;
        public double offset;
        public Quality quality;
        public int bits;
        public double spread;
        public Scatter scatter;
    }

    public sealed class Ball
    {
        public Vec3 p, v;
        public int lastHitter = -1;
        public bool needFront;
        public int floorBounces;
        public bool serve;
        public bool sideBeforeFront;
        public ShotType? shot;
        public Spin spin;
        public double heat;
        public Variant variant;
        public bool loose;
        public ServeKind serveKind;
        public Strike strike;

        public Ball Clone() => (Ball)MemberwiseClone();
    }

    public sealed class Player
    {
        public double x, z, vx, vz;
        public int swingT = -1;
        public int cooldown;
        public bool swingHit;
        public int prevBits;
        public bool active;
        public double facing;
        public int skid;
        public Reach reach = Reach.Normal;
        public int recover;
        public bool fore;
        public bool serving;
        public AnimState anim = AnimState.Idle;
        public int animT;
        public ShotKey key = ShotKey.Drive;
        public bool variantHeld;
        public double stamina;
        public PlayStyle style;
        public double momentum;
        public int lungeArm, diveArm, clearT;
        public int settle, split;
        public double splitBoost = 1;
        public bool autoOff;
        public int autoWait;

        public Player Clone() => (Player)MemberwiseClone();
    }

    public sealed class Score
    {
        public int[] points = { 0, 0 };
        public int[] games = { 0, 0 };
        public int server;
        public BoxSide box = BoxSide.R;
        public int bestOf = 1;
        public int winner = -1;

        public Score Clone()
        {
            var s = (Score)MemberwiseClone();
            s.points = (int[])points.Clone();
            s.games = (int[])games.Clone();
            return s;
        }
    }

    public sealed class SimEvent
    {
        public EventType type;
        public int side;
        public ShotType shot;
        public double offset;
        public Reach reach;
        public Quality quality;
        public double window;
        public Variant variant;
        public bool denied, volley, overhead;
        public ServeKind serveKind;
        public double spread;
        public Scatter scatter;
        public bool hard;
        public Wall wall;
        public double speed, x, y, z;
        public int winner;
        public RallyEndReason reason;
        public Call call;
        public int striker;
        public DecisionReason decisionReason;
    }

    public sealed class RallyResult
    {
        public int winner;
        public RallyEndReason reason;
        public int shots;
    }

    public sealed class MatchState
    {
        public int tick;
        public Mode mode;
        public Phase phase;
        public int phaseT;
        public uint rng;
        public Ball ball;
        public Player[] players;
        public Score score;
        public int shotsThisRally;
        public RallyResult lastRally;
        public Decision decision;
        public int judgedShot;
        public int lets;
        public List<SimEvent> events = new List<SimEvent>();

        public MatchState Clone()
        {
            var s = (MatchState)MemberwiseClone();
            s.ball = ball.Clone();
            s.players = new[] { players[0].Clone(), players[1].Clone() };
            s.score = score.Clone();
            s.events = new List<SimEvent>(events);
            return s;
        }
    }
}
