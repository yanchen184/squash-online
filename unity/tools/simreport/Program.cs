using System;

static class Program
{
    static int Main(string[] args)
    {
        if (args.Length >= 1 && args[0] == "test") return Tests.Run();
        if (args.Length >= 2 && args[0] == "human") { HumanSim.Run(int.Parse(args[1])); return 0; }
        if (args.Length >= 2 && args[0] == "snapshot") return Snapshot.Run(args[1]);
        if (args.Length >= 3 && args[0] == "trace") { Trace.Run(args[1], args[2]); return 0; }
        Console.WriteLine("usage: run.sh trace <seeds> <out>");
        return 1;
    }
}
