using System.Runtime.InteropServices;
using UnityEngine;

namespace WallRally.Game
{
    /// <summary>Messages from the game to the page (Assets/Plugins/WebGL/WallRally.jslib).</summary>
    public static class WebBridge
    {
#if UNITY_WEBGL && !UNITY_EDITOR
        [DllImport("__Internal")] static extern void WR_Send(string json);
#else
        static void WR_Send(string json) => Debug.Log("[WR] " + json);
#endif
        public static void Send(string json) => WR_Send(json);

        public static string Q(string s) => "\"" + s.Replace("\\", "\\\\").Replace("\"", "\\\"") + "\"";
    }
}
