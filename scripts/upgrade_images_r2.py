#!/usr/bin/env python3
"""
Download all 726 source illustrations from the 15 Google Drive 'εικόνες' folders:
- 11 native 1024x585 WebP folders (543 images): keep untouched WebP bytes.
- 4 remaining 560x320 JPG folders (HSK 4, 6, 7, 8; 183 images): upscale cleanly
  to 1024x585 with Pillow LANCZOS + subtle watercolor-preserving UnsharpMask.
Then upload all 726 images to Cloudflare R2 bucket 'chispanol-media' (media.chispanol.com/img/{lvl}/{NN}.webp),
forcing overwrite so every chapter gets crisp 1024x585 artwork.
"""
import concurrent.futures
import json
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path
from PIL import Image, ImageFilter

HQ_ROOT = Path("/tmp/chispanol_media_hq")
IMG_OUT = HQ_ROOT / "img"
RAW_DL = Path("/tmp/chispanol_src_imgs")

ACCOUNT_ID = os.environ.get("CLOUDFLARE_ACCOUNT_ID", "3dc7951cce02edcd1b0cf9440c0ea669")
BUCKET = "chispanol-media"
API_TOKEN = os.environ.get("CLOUDFLARE_API_TOKEN", "")

FOLDERS = [
    ("a1", "12yYHwGC-7BPwsfbUdzNNp9bwgKc9O12d", 26, False),
    ("a2", "1sBKwQBD3cLl3eWT7W147KD_moikgj4ZB", 70, False),
    ("b1", "10Xy0TdZDsRCa-V2xyXrlXlYvxr5Orqr7", 75, False),
    ("b2", "13IrHijKeDy0RhMDlZYaOR02QxMDU2f8I", 71, False),
    ("c1", "1gJdiUwQwaczcpZ0znhXlBhuVKn-90N7Z", 83, False),
    ("c2", "1i3U-KI6aMXioSyIYN75b0zkwK_cw1mjd", 55, False),
    ("h1", "1oLp45prhmO8xtLiorsMsszrntXik7IbU", 18, False),
    ("h2", "16fZC5w1djET0uqJ8xJrcIoouEGpeHXbq", 15, False),
    ("h3", "1Q7QpteLFOQQ2si4c4-9U2VYinCwrE91-", 29, False),
    ("h4", "1KCglWHg4krs3kLVDMAnXExv8l17sfLrv", 40, True),
    ("h5", "1rjn-DZkRuY36rFI7bd1uIHZd8zw9k84E", 55, False),
    ("h6", "1Ca2oeIbjK-frc4oYx9jMUzZ_Wfr9F4ey", 53, True),
    ("h7", "1LJlveLzjnecZZEGQ_luzMMBU3nlb4F27", 45, True),
    ("h8", "1NoLOC4tlz8C1GNgJSEm6UDhsnuV9knZe", 45, True),
    ("h9", "1gWmaqh_HH9-6uwqG1tx3p_qEUPuHY50o", 46, False),
]

TARGET_SIZE = (1024, 585)

def gdrive_ls(fid):
    out = subprocess.run(["gdrive", "readonly", "ls", fid, "--json"], capture_output=True, text=True, check=True).stdout
    return json.loads(out)

def gdrive_dl(fid, out_path: Path):
    if out_path.exists() and out_path.stat().st_size > 2000:
        return
    subprocess.run(["gdrive", "readonly", "download", fid, "--out", str(out_path)], check=True, capture_output=True)

def upload_one(path: Path):
    rel = path.relative_to(HQ_ROOT).as_posix()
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
    if not API_TOKEN:
        print("ERROR: CLOUDFLARE_API_TOKEN unset", file=sys.stderr)
        sys.exit(1)

    IMG_OUT.mkdir(parents=True, exist_ok=True)
    RAW_DL.mkdir(parents=True, exist_ok=True)

    tasks = []
    for lid, fid, expected, needs_upscale in FOLDERS:
        items = gdrive_ls(fid)
        if len(items) != expected:
            print(f"ERROR: {lid} expected {expected} images, got {len(items)}", file=sys.stderr)
            sys.exit(1)
        (IMG_OUT / lid).mkdir(parents=True, exist_ok=True)
        (RAW_DL / lid).mkdir(parents=True, exist_ok=True)
        for it in items:
            m = re.match(r"^(\d+)\s+(.+)$", it["name"])
            if not m:
                print(f"ERROR: unexpected filename in {lid}: {it['name']}", file=sys.stderr)
                sys.exit(1)
            num = int(m.group(1))
            ext = Path(it["name"]).suffix.lower() or ".webp"
            tasks.append((lid, num, it["id"], ext, needs_upscale))

    print(f"Verified all 15 folders ({len(tasks)} images total). Downloading & processing...")

    def process_one(task):
        lid, num, fid, ext, needs_upscale = task
        out_webp = IMG_OUT / lid / f"{num:02d}.webp"
        raw_path = RAW_DL / lid / f"{num:02d}{ext}"
        gdrive_dl(fid, raw_path)

        if not needs_upscale and ext == ".webp":
            out_webp.write_bytes(raw_path.read_bytes())
        else:
            im = Image.open(raw_path).convert("RGB")
            if im.size != TARGET_SIZE:
                im = im.resize(TARGET_SIZE, Image.Resampling.LANCZOS)
                im = im.filter(ImageFilter.UnsharpMask(radius=1.1, percent=80, threshold=3))
            im.save(out_webp, "WEBP", quality=88, method=5)
        return out_webp

    ready = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=10) as ex:
        for i, outp in enumerate(ex.map(process_one, tasks), 1):
            ready.append(outp)
            if i % 100 == 0 or i == len(tasks):
                print(f"  Prepared: {i}/{len(tasks)}")

    # Spot-check dimensions across all 15 levels
    for lid, _, expected, _ in FOLDERS:
        sample = Image.open(IMG_OUT / lid / "01.webp")
        print(f"  Check {lid}/01.webp -> {sample.size} ({(IMG_OUT / lid / '01.webp').stat().st_size/1024:.1f} KB)")

    # Upload all 726 (overwrite with ?v=2 cache busting in frontend)
    print(f"\nUploading {len(ready)} high-res WebPs to Cloudflare R2 (4 workers, 429 backoff)...")
    ok_count = 0
    errors = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex:
        for ok, info in ex.map(upload_one, sorted(ready)):
            if ok:
                ok_count += 1
            else:
                errors.append(info)
            if (ok_count + len(errors)) % 50 == 0 or (ok_count + len(errors)) == len(ready):
                print(f"  Uploaded: {ok_count}/{len(ready)} ({len(errors)} errors)")

    if errors:
        print("Errors:", errors[:10], file=sys.stderr)
        sys.exit(1)
    print(f"SUCCESS: All {ok_count}/726 1024x585 WebP images uploaded to R2!")

if __name__ == "__main__":
    main()
