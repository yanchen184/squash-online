using UnityEngine;

namespace WallRally.View
{
    /// <summary>Material templates referenced by the scene so their shaders ship in the build.</summary>
    [System.Serializable]
    public sealed class Mats
    {
        public Material textured;
        public Material color;
        public Material transparent;
        public Material character;

        public Material Textured(Texture tex, Vector2 tiling, Color tint)
        {
            var m = new Material(textured) { mainTexture = tex, color = tint };
            m.mainTextureScale = tiling;
            return m;
        }

        public Material Solid(Color c) => new Material(color) { color = c };

        public Material Clear(Color c, int queueOffset = 0)
        {
            var m = new Material(transparent) { color = c };
            m.renderQueue = 3000 + queueOffset;
            return m;
        }
    }
}
