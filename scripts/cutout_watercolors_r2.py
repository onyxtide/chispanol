#!/usr/bin/env python3
"""
Add clean border-flooded RGBA transparency to all 726 watercolor illustrations
and extract the 15 transparent level covers from Chispanol design 2.html,
then upload the 726 transparent WebPs to Cloudflare R2 (media.chispanol.com/img/{lvl}/{NN}.webp).
"""
import base64
import concurrent.futures
import io
import json
import os
import sys
import time
import urllib.error
import urllib.request
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

HQ_SRC = Path("/tmp/chispanol_media_hq/img")
RGBA_ROOT = Path("/tmp/chispanol_media_rgba")
RGBA_IMG = RGBA_ROOT / "img"
DESIGN2 = Path("/tmp/chispanol_design_2.html")
COVERS_OUT = Path("public/covers")

ACCOUNT_ID = os.environ.get("CLOUDFLARE_ACCOUNT_ID", "3dc7951cce02edcd1b0cf9440c0ea669")
BUCKET = "chispanol-media"
API_TOKEN = os.environ.get("CLOUDFLARE_API_TOKEN", "")


def extract_design2_pics():
    """Extract embedded transparent WebPs from Design 2."""
    lines = DESIGN2.read_text(encoding="utf-8").splitlines()
    start = next(i for i, l in enumerate(lines) if l.startswith('<script type="application/json" id="pics">'))
    end = next(i for i in range(start, len(lines)) if lines[i].endswith("</script>"))
    raw_json = "\n".join(lines[start : end + 1]).split(">", 1)[1].rsplit("<", 1)[0]
    pics = json.loads(raw_json)
    extracted = {}
    for k, uri in pics.items():
        if "," in uri:
            extracted[k] = base64.b64decode(uri.split(",", 1)[1])
    return extracted


def border_flood_paper_cutout(im_rgb: Image.Image) -> Image.Image:
    """
    Convert the exterior near-white paper margin around a watercolor illustration
    to transparent alpha while preserving all interior white highlights intact.
    """
    arr = np.asarray(im_rgb.convert("RGB"), dtype=np.float32)
    h, w, _ = arr.shape

    # Sample border pixels to find the warm paper background color
    border = np.concatenate(
        [arr[0, :, :], arr[-1, :, :], arr[:, 0, :], arr[:, -1, :]], axis=0
    )
    # Only consider bright border pixels as paper candidates
    lum_b = 0.299 * border[:, 0] + 0.587 * border[:, 1] + 0.114 * border[:, 2]
    bright_b = border[lum_b > 205]
    if len(bright_b) < 20:
        # Image has no light paper border (full bleed) -> keep opaque
        return im_rgb.convert("RGBA")

    paper = np.median(bright_b, axis=0)
    diff = arr - paper
    dist = np.sqrt(np.sum(diff * diff, axis=2))
    lum = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]
    sat = np.max(arr, axis=2) - np.min(arr, axis=2)

    # Candidate exterior paper mask: bright, low-saturation, close to paper tone
    cand = (dist < 36.0) & (lum > 208.0) & (sat < 38.0)

    # Fast 4-connected flood-fill from image border pixels
    bg = np.zeros((h, w), dtype=np.uint8)
    q = deque()
    for x in range(w):
        if cand[0, x] and not bg[0, x]:
            bg[0, x] = 1
            q.append((0, x))
        if cand[h - 1, x] and not bg[h - 1, x]:
            bg[h - 1, x] = 1
            q.append((h - 1, x))
    for y in range(h):
        if cand[y, 0] and not bg[y, 0]:
            bg[y, 0] = 1
            q.append((y, 0))
        if cand[y, w - 1] and not bg[y, w - 1]:
            bg[y, w - 1] = 1
            q.append((y, w - 1))

    while q:
        y, x = q.popleft()
        if y > 0 and cand[y - 1, x] and not bg[y - 1, x]:
            bg[y - 1, x] = 1
            q.append((y - 1, x))
        if y + 1 < h and cand[y + 1, x] and not bg[y + 1, x]:
            bg[y + 1, x] = 1
            q.append((y + 1, x))
        if x > 0 and cand[y, x - 1] and not bg[y, x - 1]:
            bg[y, x - 1] = 1
            q.append((y, x - 1))
        if x + 1 < w and cand[y, x + 1] and not bg[y, x + 1]:
            bg[y, x + 1] = 1
            q.append((y, x + 1))

    # Build smooth foreground alpha: erode slightly by 1px into light paper edge then feather
    fg_u8 = (1 - bg) * 255
    alpha_im = Image.fromarray(fg_u8, mode="L")
    # Soften boundary by 1.4px Gaussian and tighten slightly to eliminate white fringe on dark bg
    alpha_blur = alpha_im.filter(ImageFilter.GaussianBlur(radius=1.5))
    a_f = np.asarray(alpha_blur, dtype=np.float32) / 255.0
    # Slight contraction on edge ramp so bright paper halo disappears on dark pages
    a_f = np.clip((a_f - 0.18) / 0.82, 0.0, 1.0)
    # Keep solid interior 100% opaque
    a_f = np.where((bg == 0) & (a_f > 0.92), 1.0, a_f)
    alpha_out = np.round(a_f * 255.0).astype(np.uint8)

    # Decontaminate semi-transparent edge pixels against paper color to avoid bright rim
    edge = (alpha_out > 0) & (alpha_out < 250)
    out_rgb = arr.copy()
    if np.any(edge):
        ae = np.maximum(a_f[edge], 0.25)[:, None]
        decontam = (arr[edge] - (1.0 - ae) * paper) / ae
        out_rgb[edge] = np.clip(decontam, 0, 255)

    rgba = np.dstack([np.round(out_rgb).astype(np.uint8), alpha_out])
    return Image.fromarray(rgba, mode="RGBA")


def upload_one(path: Path):
    rel = path.relative_to(RGBA_ROOT).as_posix()
    url = f"https://api.cloudflare.com/client/v4/accounts/{ACCOUNT_ID}/r2/buckets/{BUCKET}/objects/{rel}"
    data = path.read_bytes()
    for attempt in range(8):
        try:
            req = urllib.request.Request(
                url,
                data=data,
                headers={
                    "Authorization": f"Bearer {API_TOKEN}",
                    "Content-Type": "image/webp",
                    "Cache-Control": "public, max-age=31536000, immutable",
                },
                method="PUT",
            )
            with urllib.request.urlopen(req, timeout=60) as resp:
                if 200 <= resp.status < 300:
                    return True, rel
                return False, f"{rel}: HTTP {resp.status}"
        except urllib.error.HTTPError as e:
            if e.code == 429:
                time.sleep(min(65, 10 * (attempt + 1)))
                continue
            if attempt == 7:
                return False, f"{rel}: {e}"
            time.sleep(2 * (attempt + 1))
        except Exception as e:
            if attempt == 7:
                return False, f"{rel}: {e}"
            time.sleep(2 * (attempt + 1))
    return False, f"{rel}: exhausted"


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else "all"
    pics = extract_design2_pics()
    print(f"Extracted {len(pics)} reference transparent WebPs from Design 2.")

    # 1. Update 15 covers in public/covers/*.webp
    COVERS_OUT.mkdir(parents=True, exist_ok=True)
    cov_count = 0
    for k, raw in pics.items():
        if k.startswith("cover-"):
            lvl = k.split("-", 1)[1]
            (COVERS_OUT / f"{lvl}.webp").write_bytes(raw)
            cov_count += 1
    print(f"Updated {cov_count} transparent covers in public/covers/.")

    if mode == "preview":
        samples = ["a2/10.webp", "h4/05.webp", "h9/06.webp", "b1/01.webp", "c1/12.webp", "h6/15.webp"]
        sheet = Image.new("RGB", (1024, 585 * 3 // 2), (35, 28, 20))  # --page dark #231c14
        for idx, rel in enumerate(samples):
            sid = rel.replace("/", "-").replace(".webp", "")
            if sid in pics:
                im = Image.open(io.BytesIO(pics[sid])).convert("RGBA")
            else:
                im = border_flood_paper_cutout(Image.open(HQ_SRC / rel))
            thumb = im.resize((512, 292), Image.Resampling.LANCZOS)
            cx = (idx % 2) * 512
            cy = (idx // 2) * 292
            sheet.paste(thumb, (cx, cy), thumb)
        out_p = Path("/tmp/dark_cutout_preview.png")
        sheet.save(out_p)
        print(f"Saved preview to {out_p}")
        return

    # 2. Process all 726 story images into RGBA_IMG
    RGBA_IMG.mkdir(parents=True, exist_ok=True)
    src_files = sorted(HQ_SRC.rglob("*.webp"))
    print(f"Processing {len(src_files)} story watercolors...")

    def process_one(src_path: Path):
        rel_sub = src_path.relative_to(HQ_SRC)
        out_path = RGBA_IMG / rel_sub
        out_path.parent.mkdir(parents=True, exist_ok=True)
        sid = f"{rel_sub.parent.name}-{rel_sub.stem}"
        if sid in pics:
            # Use exact Design 2 transparent cutout if same 1024x585 size
            im_ref = Image.open(io.BytesIO(pics[sid]))
            if im_ref.size == (1024, 585):
                out_path.write_bytes(pics[sid])
                return out_path
        im_out = border_flood_paper_cutout(Image.open(src_path))
        im_out.save(out_path, format="WEBP", quality=86, method=4)
        return out_path

    out_files = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as ex:
        for i, res in enumerate(ex.map(process_one, src_files), 1):
            out_files.append(res)
            if i % 150 == 0 or i == len(src_files):
                print(f"  Cutout {i}/{len(src_files)}")

    if mode == "cutout-only":
        return

    if not API_TOKEN:
        print("ERROR: CLOUDFLARE_API_TOKEN unset", file=sys.stderr)
        sys.exit(1)

    # 3. Upload all 726 RGBA WebPs to R2 (4 workers + backoff)
    ok = 0
    errs = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex:
        for i, (success, msg) in enumerate(ex.map(upload_one, out_files), 1):
            if success:
                ok += 1
            else:
                errs.append(msg)
            if i % 100 == 0 or i == len(out_files):
                print(f"  R2 uploaded {ok}/{i} (errors: {len(errs)})")

    print(f"DONE: {ok}/{len(out_files)} uploaded, {len(errs)} errors.")
    if errs:
        for e in errs[:10]:
            print("  ERR:", e)
        sys.exit(1)


if __name__ == "__main__":
    main()
