using System;

static class Program
{
    static int Main(string[] args)
    {
        if (args.Length >= 3 && args[0] == "trace") { Trace.Run(args[1], args[2]); return 0; }
        Console.WriteLine("usage: run.sh trace <seeds> <out>");
        return 1;
    }
}
