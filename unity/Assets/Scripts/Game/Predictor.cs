using System.Collections.Generic;
using WallRally.Sim;

namespace WallRally.Game
{
    /// <summary>
    /// Client-side prediction; port of src/net/prediction.ts. Keeps the inputs the server has not applied yet and
    /// replays them on top of each authoritative snapshot, assuming the opponent keeps holding the input the server
    /// last saw from them.
    /// </summary>
    public sealed class Predictor
    {
        /// <summary>Prediction stops running ahead once this many inputs wait for the server.</summary>
        public const int MaxUnacked = 2 * 60;

        struct Pending { public int seq, bits; }

        readonly int seat;
        readonly List<Pending> pending = new List<Pending>();
        int nextSeq, oppBits;
        public MatchState State { get; private set; }
        public int Unacked => pending.Count;

        public Predictor(int seat) { this.seat = seat; }

        /// <summary>Applies a local input and returns its sequence number; -1 before the first snapshot, after the match, or when MaxUnacked inputs wait.</summary>
        public int Local(int bits)
        {
            if (State == null || Match.IsOver(State) || pending.Count >= MaxUnacked) return -1;
            int seq = nextSeq++;
            pending.Add(new Pending { seq = seq, bits = bits });
            State = Step(State, bits);
            return seq;
        }

        /// <summary>The first snapshot after Reset() also sets where input numbering continues.</summary>
        public void Snapshot(MatchState state, int ack, int oppLast)
        {
            if (State == null) ResumeFrom(ack);
            oppBits = oppLast;
            if (Match.IsOver(state)) pending.Clear();
            else pending.RemoveAll(p => p.seq <= ack);
            var s = state;
            foreach (var p in pending) s = Step(s, p.bits);
            State = s;
        }

        public void Reset()
        {
            pending.Clear();
            State = null;
        }

        void ResumeFrom(int ack)
        {
            pending.Clear();
            nextSeq = ack + 1;
        }

        MatchState Step(MatchState s, int mine) => seat == 0 ? Match.Step(s, mine, oppBits) : Match.Step(s, oppBits, mine);
    }
}
