using System;
using System.Collections.Generic;
using static WallRally.Sim.C;

namespace WallRally.Sim
{
    public struct Contact
    {
        public Wall kind;
        public double x, y, z, speed;
    }

    /// <summary>Port of src/sim/physics.ts.</summary>
    public static class Physics
    {
        static double Clamp(double v, double lo, double hi) => Math.Max(lo, Math.Min(hi, v));

        public static void IntegrateBall(ref Vec3 p, ref Vec3 v, ref Spin spin, double heat, List<Contact> contacts)
        {
            double h = DT / SUBSTEPS;
            double r = BALL_RADIUS;
            double bonus = HEAT_BOUNCE * heat;
            for (int i = 0; i < (int)SUBSTEPS; i++)
            {
                double drag = 1 - AIR_DRAG * h;
                double speed = Math.Sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
                double magnus = MAGNUS * (speed / 10) * h;
                v.x = v.x * drag + spin.side * magnus;
                v.z *= drag;
                v.y = v.y * drag - GRAVITY * h - spin.top * magnus;
                p.x += v.x * h;
                p.y += v.y * h;
                p.z += v.z * h;
                if (p.z < r && v.z < 0)
                {
                    p.z = r + (r - p.z);
                    contacts.Add(new Contact { kind = Wall.Front, x = p.x, y = p.y, speed = -v.z });
                    v.z = -v.z * (FRONT_RESTITUTION + bonus);
                    v.x = v.x * WALL_FRICTION + spin.side * SPIN_WALL;
                    v.y = v.y * WALL_FRICTION - spin.top * SPIN_WALL * 0.5;
                    Decay(ref spin);
                }
                else if (p.z > COURT_L - r && v.z > 0)
                {
                    p.z = COURT_L - r - (p.z - (COURT_L - r));
                    contacts.Add(new Contact { kind = Wall.Back, x = p.x, y = p.y, speed = v.z });
                    v.z = -v.z * (BACK_RESTITUTION + bonus);
                    v.x = v.x * WALL_FRICTION - spin.side * SPIN_WALL;
                    v.y *= WALL_FRICTION;
                    Decay(ref spin);
                }
                if (p.x < r && v.x < 0)
                {
                    p.x = r + (r - p.x);
                    contacts.Add(new Contact { kind = Wall.Left, y = p.y, z = p.z, speed = -v.x });
                    v.x = -v.x * (SIDE_RESTITUTION + bonus);
                    v.z = v.z * WALL_FRICTION - spin.side * SPIN_WALL * Math.Sign(v.z);
                    v.y *= WALL_FRICTION;
                    Decay(ref spin);
                }
                else if (p.x > COURT_W - r && v.x > 0)
                {
                    p.x = COURT_W - r - (p.x - (COURT_W - r));
                    contacts.Add(new Contact { kind = Wall.Right, y = p.y, z = p.z, speed = v.x });
                    v.x = -v.x * (SIDE_RESTITUTION + bonus);
                    v.z = v.z * WALL_FRICTION + spin.side * SPIN_WALL * Math.Sign(v.z);
                    v.y *= WALL_FRICTION;
                    Decay(ref spin);
                }
                if (p.y < r && v.y < 0)
                {
                    p.y = r + (r - p.y);
                    contacts.Add(new Contact { kind = Wall.Floor, x = p.x, z = p.z, speed = -v.y });
                    v.y = -v.y * (FLOOR_RESTITUTION + bonus);
                    double grip = Clamp(FLOOR_FRICTION + SPIN_FLOOR * spin.top, 0.4, 1.1);
                    v.x = v.x * grip + spin.side * SPIN_WALL * 0.5;
                    v.z *= grip;
                    if (v.y < 0.35) v.y = 0;
                    Decay(ref spin);
                }
                else if (p.y <= r && v.y == 0)
                {
                    p.y = r;
                    v.x *= 0.96;
                    v.z *= 0.96;
                }
                if (p.y > CEILING) contacts.Add(new Contact { kind = Wall.Ceiling });
            }
        }

        static void Decay(ref Spin spin)
        {
            spin.top *= SPIN_DECAY;
            spin.side *= SPIN_DECAY;
        }

        public static Vec3 SolveLaunch(Vec3 from, Vec3 to, double speed)
        {
            double dx = to.x - from.x;
            double dz = to.z - from.z;
            double dist = Math.Sqrt(dx * dx + dz * dz);
            double t = Math.Max(dist / speed, 0.05);
            return new Vec3(dx / t, (to.y - from.y + 0.5 * GRAVITY * t * t) / t, dz / t);
        }
    }
}
