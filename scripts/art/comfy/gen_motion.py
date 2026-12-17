"""用本機 ComfyUI 的 Wan2.2 I2V 14B，從已合併的 idle 第 0 幀生一段動作，存成逐格 PNG。

起始圖：<id>/idle.webp 指定朝向第 0 幀 → 原生 88x80 → 放到原生 112x96 綠幕畫布（腳底留 8 px）→ 最近鄰 ×6 成 672x576。
需要：ComfyUI 已啟動（$COMFY_SERVER，預設 http://127.0.0.1:8000），模型放在 $COMFY_DIR。
輸出：$COMFY_PILOT/raw/<id>-<state>-<facing>-s<seed>/frame_XXXXX.png 與 meta.json（耗時、prompt）。

用法：
  python scripts/art/comfy/gen_motion.py --id xiaobai --state run --facing right [--seed 11] [--frames 33]
  python scripts/art/comfy/gen_motion.py --dump-workflow scripts/art/comfy/wan22_i2v_14b_frames.api.json
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import sys
import time
import urllib.request
import uuid
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[3]
SERVER = os.environ.get("COMFY_SERVER", "http://127.0.0.1:8000")
COMFY_DIR = Path(os.environ.get("COMFY_DIR", r"C:\Users\user\Documents\ComfyUI"))
PILOT = Path(os.environ.get("COMFY_PILOT", Path(os.environ.get("TEMP", "/tmp")) / "solosquash" / "comfy-pilot"))

FACINGS = ["back", "front", "left", "right"]
CELL_W, CELL_H, SCALE = 352, 320, 4
CANVAS_W, CANVAS_H, FOOT_MARGIN, UP = 112, 96, 8, 6
GREEN = (0, 255, 0)

STYLE = ("flat 2D pixel art video game sprite, crisp square pixels, dark outline, flat colours, "
         "plain solid bright green background, static camera, no camera movement, the character stays centred "
         "on the same spot with feet on the same ground line, ")
CHARACTER = "a stocky muscular man with short black hair in a black polo shirt with orange trim, black shorts, " \
            "holding an orange squash racket in his right hand, "
VIEW = {
    "back": "seen from behind, ",
    "front": "facing the viewer, ",
    "right": "side view facing right, ",
    "left": "side view facing left, ",
}
ACTION = {
    "run": "he runs in place with a fast running cycle, knees lifting high, legs alternating, arms pumping, "
           "he keeps gripping the same racket in his right hand the whole time, smooth looping motion",
    "swing_fore": "he plays one powerful forehand squash stroke: big backswing pulling the racket back behind him, "
                  "then swings the racket fast forward across his body, follows through, and returns to ready stance, "
                  "the racket stays in his right hand the whole time",
}
NEGATIVE = ("blurry, smooth shading, gradient, 3d render, realistic, photo, camera pan, zoom, moving background, "
            "scenery, floor, shadow, text, watermark, extra limbs, extra racket, deformed hands, morphing, "
            "character walking off screen")


def start_image(pid: str, facing: str) -> Image.Image:
    sheet = Image.open(ROOT / "assets" / "art" / "players" / pid / "idle.webp").convert("RGBA")
    row = FACINGS.index(facing)
    cell = sheet.crop((0, row * CELL_H, CELL_W, (row + 1) * CELL_H))
    native = cell.resize((CELL_W // SCALE, CELL_H // SCALE), Image.NEAREST)
    a = np.asarray(native)[..., 3] > 0
    ys, xs = np.nonzero(a)
    sprite = native.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))
    canvas = Image.new("RGBA", (CANVAS_W, CANVAS_H), (*GREEN, 255))
    x = (CANVAS_W - sprite.width) // 2
    y = CANVAS_H - FOOT_MARGIN - sprite.height
    canvas.alpha_composite(sprite, (x, y))
    return canvas.convert("RGB").resize((CANVAS_W * UP, CANVAS_H * UP), Image.NEAREST)


def build_workflow(prompt: str, seed: int, frames: int, width: int, height: int, image_name: str,
                   prefix: str) -> dict:
    """Wan 2.2 I2V A14B：high noise 前 2 步、low noise 後 2 步（lightx2v 4 步 LoRA，cfg 1），輸出逐格 PNG。"""
    def expert(loader_id: str, unet: str, lora: str) -> dict:
        return {
            loader_id: {"class_type": "UNETLoader", "inputs": {"unet_name": unet, "weight_dtype": "default"}},
            f"{loader_id}l": {"class_type": "LoraLoaderModelOnly",
                              "inputs": {"model": [loader_id, 0], "lora_name": lora, "strength_model": 1.0}},
            f"{loader_id}s": {"class_type": "ModelSamplingSD3", "inputs": {"model": [f"{loader_id}l", 0], "shift": 5.0}},
        }

    def sampler(model: str, latent: list, start: int, end: int, add_noise: str, leftover: str) -> dict:
        return {"class_type": "KSamplerAdvanced",
                "inputs": {"model": [model, 0], "add_noise": add_noise, "noise_seed": seed, "steps": 4, "cfg": 1.0,
                           "sampler_name": "euler", "scheduler": "simple", "positive": ["7", 0], "negative": ["7", 1],
                           "latent_image": latent, "start_at_step": start, "end_at_step": end,
                           "return_with_leftover_noise": leftover}}

    return {
        **expert("1", "wan2.2_i2v_high_noise_14B_fp8_scaled.safetensors",
                 "wan2.2_i2v_lightx2v_4steps_lora_v1_high_noise.safetensors"),
        **expert("2", "wan2.2_i2v_low_noise_14B_fp8_scaled.safetensors",
                 "wan2.2_i2v_lightx2v_4steps_lora_v1_low_noise.safetensors"),
        "3": {"class_type": "CLIPLoader",
              "inputs": {"clip_name": "umt5_xxl_fp8_e4m3fn_scaled.safetensors", "type": "wan", "device": "default"}},
        "4": {"class_type": "VAELoader", "inputs": {"vae_name": "wan_2.1_vae.safetensors"}},
        "5": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["3", 0], "text": prompt}},
        "6": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["3", 0], "text": NEGATIVE}},
        "12": {"class_type": "LoadImage", "inputs": {"image": image_name}},
        "7": {"class_type": "WanImageToVideo",
              "inputs": {"positive": ["5", 0], "negative": ["6", 0], "vae": ["4", 0], "width": width,
                         "height": height, "length": frames, "batch_size": 1, "start_image": ["12", 0]}},
        "8": sampler("1s", ["7", 2], 0, 2, "enable", "enable"),
        "8b": sampler("2s", ["8", 0], 2, 4, "disable", "disable"),
        "9": {"class_type": "VAEDecode", "inputs": {"samples": ["8b", 0], "vae": ["4", 0]}},
        "11": {"class_type": "SaveImage", "inputs": {"images": ["9", 0], "filename_prefix": prefix}},
    }


def call(path: str, payload: dict | None = None) -> dict:
    data = None if payload is None else json.dumps(payload).encode()
    req = urllib.request.Request(SERVER + path, data=data, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read().decode("utf-8-sig"))


def run(pid: str, state: str, facing: str, seed: int, frames: int) -> Path:
    name = f"{pid}-{state}-{facing}-s{seed}"
    out = PILOT / "raw" / name
    out.mkdir(parents=True, exist_ok=True)
    img = start_image(pid, facing)
    img.save(out / "start.png")
    image_name = f"pixelpilot_{name}.png"
    img.save(COMFY_DIR / "input" / image_name)
    prompt = STYLE + CHARACTER + VIEW[facing] + ACTION[state]
    wf = build_workflow(prompt, seed, frames, img.width, img.height, image_name, f"pixelpilot/{name}")
    pid_ = call("/prompt", {"prompt": wf, "client_id": str(uuid.uuid4())})["prompt_id"]
    t0 = time.time()
    print(f"queued {name} {pid_}", flush=True)
    while True:
        hist = call(f"/history/{pid_}")
        if pid_ in hist:
            entry = hist[pid_]
            if entry["status"].get("status_str") == "error":
                print(json.dumps(entry["status"], ensure_ascii=False)[:2000])
                sys.exit(1)
            break
        time.sleep(3)
    elapsed = time.time() - t0
    images = [i for node in entry["outputs"].values() for i in node.get("images", [])]
    for k, i in enumerate(images):
        shutil.copy(COMFY_DIR / "output" / i.get("subfolder", "") / i["filename"], out / f"frame_{k:05d}.png")
    meta = {"name": name, "seconds": round(elapsed, 1), "frames": len(images), "prompt": prompt,
            "negative": NEGATIVE, "seed": seed, "size": [img.width, img.height]}
    (out / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"done {name}: {len(images)} frames in {elapsed:.0f}s -> {out}", flush=True)
    return out


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--id", default="xiaobai")
    ap.add_argument("--state", choices=sorted(ACTION))
    ap.add_argument("--facing", choices=FACINGS)
    ap.add_argument("--seed", type=int, default=11)
    ap.add_argument("--frames", type=int, default=33)
    ap.add_argument("--dump-workflow")
    args = ap.parse_args()
    if args.dump_workflow:
        wf = build_workflow(STYLE + CHARACTER + VIEW["right"] + ACTION["run"], 7, 33,
                            CANVAS_W * UP, CANVAS_H * UP, "start.png", "pixelpilot/example")
        Path(args.dump_workflow).write_text(json.dumps(wf, ensure_ascii=False, indent=1), encoding="utf-8")
        return 0
    if not (args.state and args.facing):
        ap.error("--state and --facing are required")
    run(args.id, args.state, args.facing, args.seed, args.frames)
    return 0


if __name__ == "__main__":
    sys.exit(main())
