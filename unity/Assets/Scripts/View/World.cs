using UnityEngine;
using WallRally.Sim;

namespace WallRally.View
{
    /// <summary>Sim metres (x across, y up, z from the front wall) to Unity world space, where the front wall faces -z.</summary>
    public static class World
    {
        public static Vector3 Of(double x, double y, double z) => new Vector3((float)x, (float)y, (float)-z);
        public static Vector3 Of(Vec3 p) => Of(p.x, p.y, p.z);
        public static Spot SpotOf(Vector3 w) => new Spot(w.x, -w.z);
    }
}
