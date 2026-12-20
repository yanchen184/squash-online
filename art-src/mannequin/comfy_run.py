"""把人偶底稿送進本機 ComfyUI（SD1.5 img2img + OpenPose ControlNet）上色。

用法：python comfy_run.py <work_dir> <anim> [--seed N] [--denoise 0.55] [--frames 0,3] [--facings right,left]
輸出：<work_dir>/gen/<anim>-<facing>-<i>.png（528×480，綠底）
輸入只有程式畫的人偶與骨架，不使用任何照片。
"""
from __future__ import annotations

import argparse
import io
import json
import time
import urllib.request
import uuid
from pathlib import Path

from PIL import Image

from poses import ANIMATIONS
from render import draw_mannequin, draw_openpose
from rig import FACINGS

HOST = "http://127.0.0.1:8188"
CHECKPOINT = "AnyLoRA_bakedVae_blessed_fp16.safetensors"
CONTROLNET = "control_v11p_sd15_openpose.pth"

POSITIVE = (
    "pixel art game sprite, full body, young man squash player, short messy dark hair, "
    "grey sports t-shirt with neon lime green trim, dark charcoal shorts, white socks, neon lime sneakers, "
    "holding a lime green squash racket, {action}, clean cel shading, crisp dark outline, flat solid green background"
)
NEGATIVE = (
    "realistic, photo, 3d render, blurry, extra limbs, extra arms, missing limbs, deformed hands, text, watermark, "
    "scenery, floor, shadow, gradient background, multiple people"
)
ACTION = {"run": "running", "dive": "diving to reach the ball"}


def _post(path: str, data: bytes, headers: dict[str, str]) -> dict:
    req = urllib.request.Request(HOST + path, data=data, headers=headers, method="POST")
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read())


def upload(img: Image.Image, name: str) -> str:
    buf = io.BytesIO()
    img.save(buf, "PNG")
    boundary = uuid.uuid4().hex
    body = (
        f"--{boundary}\r\nContent-Disposition: form-data; name=\"image\"; filename=\"{name}\"\r\n"
        f"Content-Type: image/png\r\n\r\n"
    ).encode() + buf.getvalue() + f"\r\n--{boundary}\r\nContent-Disposition: form-data; name=\"overwrite\"\r\n\r\ntrue\r\n--{boundary}--\r\n".encode()
    res = _post("/upload/image", body, {"Content-Type": f"multipart/form-data; boundary={boundary}"})
    return res["name"]


def workflow(base: str, pose: str, anim: str, seed: int, denoise: float, cn_strength: float) -> dict:
    return {
        "1": {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": CHECKPOINT}},
        "2": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["1", 1], "text": POSITIVE.format(action=ACTION[anim])}},
        "3": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["1", 1], "text": NEGATIVE}},
        "4": {"class_type": "ControlNetLoader", "inputs": {"control_net_name": CONTROLNET}},
        "5": {"class_type": "LoadImage", "inputs": {"image": pose}},
        "6": {"class_type": "ControlNetApplyAdvanced", "inputs": {
            "positive": ["2", 0], "negative": ["3", 0], "control_net": ["4", 0], "image": ["5", 0],
            "strength": cn_strength, "start_percent": 0.0, "end_percent": 0.85, "vae": ["1", 2]}},
        "7": {"class_type": "LoadImage", "inputs": {"image": base}},
        "8": {"class_type": "VAEEncode", "inputs": {"pixels": ["7", 0], "vae": ["1", 2]}},
        "9": {"class_type": "KSampler", "inputs": {
            "model": ["1", 0], "positive": ["6", 0], "negative": ["6", 1], "latent_image": ["8", 0],
            "seed": seed, "steps": 24, "cfg": 6.5, "sampler_name": "dpmpp_2m", "scheduler": "karras",
            "denoise": denoise}},
        "10": {"class_type": "VAEDecode", "inputs": {"samples": ["9", 0], "vae": ["1", 2]}},
        "11": {"class_type": "SaveImage", "inputs": {"images": ["10", 0], "filename_prefix": "char-redraw"}},
    }


def run_one(wf: dict) -> Image.Image:
    pid = _post("/prompt", json.dumps({"prompt": wf, "client_id": "char-redraw"}).encode(),
                {"Content-Type": "application/json"})["prompt_id"]
    for _ in range(600):
        with urllib.request.urlopen(f"{HOST}/history/{pid}", timeout=30) as r:
            hist = json.loads(r.read())
        if pid in hist:
            status = hist[pid].get("status", {})
            if status.get("status_str") == "error":
                raise RuntimeError(json.dumps(status)[:800])
            outs = hist[pid]["outputs"]["11"]["images"][0]
            q = f"filename={outs['filename']}&subfolder={outs['subfolder']}&type={outs['type']}"
            with urllib.request.urlopen(f"{HOST}/view?{q}", timeout=30) as r:
                return Image.open(io.BytesIO(r.read())).convert("RGB")
        time.sleep(0.5)
    raise TimeoutError(pid)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("work", type=Path)
    ap.add_argument("anim", choices=sorted(ANIMATIONS))
    ap.add_argument("--seed", type=int, default=1234)
    ap.add_argument("--denoise", type=float, default=0.55)
    ap.add_argument("--cn", type=float, default=0.9)
    ap.add_argument("--frames", default="")
    ap.add_argument("--facings", default=",".join(FACINGS))
    ap.add_argument("--tag", default="")
    a = ap.parse_args()
    n, fn = ANIMATIONS[a.anim]
    frames = [int(x) for x in a.frames.split(",")] if a.frames else list(range(n))
    out = a.work / "gen"
    out.mkdir(parents=True, exist_ok=True)
    for facing in a.facings.split(","):
        for i in frames:
            pose = fn(i)
            stem = f"{a.anim}-{facing}-{i}"
            base = upload(draw_mannequin(pose, facing), f"cr-base-{stem}.png")
            op = upload(draw_openpose(pose, facing), f"cr-pose-{stem}.png")
            img = run_one(workflow(base, op, a.anim, a.seed + i, a.denoise, a.cn))
            img.save(out / f"{stem}{a.tag}.png")
            print(stem, flush=True)


if __name__ == "__main__":
    main()
