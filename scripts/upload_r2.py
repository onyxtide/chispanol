#!/usr/bin/env python3
"""
Parallel uploader for all Chispañol media assets (726 MP3s, 726 WebPs, 15 covers,
42 ElevenLabs soundscapes) to Cloudflare R2 bucket `chispanol-media` (media.chispanol.com).
Uses CLOUDFLARE_API_TOKEN (with Workers R2 Storage: Edit permission) via Cloudflare REST API.
"""
import concurrent.futures
import mimetypes
import os
import sys
import time
import urllib.request
from pathlib import Path

ACCOUNT_ID = os.environ.get("CLOUDFLARE_ACCOUNT_ID", "3dc7951cce02edcd1b0cf9440c0ea669")
BUCKET = "chispanol-media"
API_TOKEN = os.environ.get("CLOUDFLARE_API_TOKEN", "")
MEDIA_ROOT = Path("/tmp/chispanol_media")

MIME_MAP = {
    ".mp3": "audio/mpeg",
    ".webp": "image/webp",
    ".json": "application/json",
    ".txt": "text/plain",
}

def upload_one(path: Path):
    rel = path.relative_to(MEDIA_ROOT).as_posix()
    url = f"https://api.cloudflare.com/client/v4/accounts/{ACCOUNT_ID}/r2/buckets/{BUCKET}/objects/{rel}"
    ctype = MIME_MAP.get(path.suffix.lower()) or mimetypes.guess_type(str(path))[0] or "application/octet-stream"
    data = path.read_bytes()

    for attempt in range(4):
        try:
            req = urllib.request.Request(
                url,
                data=data,
                headers={
                    "Authorization": f"Bearer {API_TOKEN}",
                    "Content-Type": ctype,
                    "Cache-Control": "public, max-age=31536000, immutable",
                },
                method="PUT",
            )
            with urllib.request.urlopen(req, timeout=60) as resp:
                if 200 <= resp.status < 300:
                    return True, rel
                return False, f"{rel}: HTTP {resp.status}"
        except Exception as e:
            if attempt == 3:
                return False, f"{rel}: {e}"
            time.sleep(1.5 * (attempt + 1))

def main():
    if not API_TOKEN:
        print("ERROR: CLOUDFLARE_API_TOKEN is unset.", file=sys.stderr)
        sys.exit(1)

    files = [
        p for p in sorted(MEDIA_ROOT.rglob("*"))
        if p.is_file() and p.suffix.lower() in {".mp3", ".webp"} and "sfx/" not in p.as_posix()
    ]
    print(f"Uploading {len(files)} media files to R2 bucket '{BUCKET}'...")

    ok_count = 0
    errors = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=16) as ex:
        for ok, info in ex.map(upload_one, files):
            if ok:
                ok_count += 1
            else:
                errors.append(info)
            if (ok_count + len(errors)) % 100 == 0 or (ok_count + len(errors)) == len(files):
                print(f"  Progress: {ok_count}/{len(files)} uploaded ({len(errors)} errors)")

    if errors:
        print("First 10 errors:", errors[:10], file=sys.stderr)
        sys.exit(1)
    print(f"SUCCESS: All {ok_count} files uploaded to https://media.chispanol.com/")

if __name__ == "__main__":
    main()
