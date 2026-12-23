#!/usr/bin/env python3
"""
Resumable parallel uploader for all Chispañol media assets (726 MP3s, 726 WebPs, 15 covers,
42 ElevenLabs soundscapes) to Cloudflare R2 bucket `chispanol-media` (media.chispanol.com).
Skips files already live on https://media.chispanol.com/ and handles 429 rate limits gracefully.
"""
import concurrent.futures
import mimetypes
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ACCOUNT_ID = os.environ.get("CLOUDFLARE_ACCOUNT_ID", "3dc7951cce02edcd1b0cf9440c0ea669")
BUCKET = "chispanol-media"
API_TOKEN = os.environ.get("CLOUDFLARE_API_TOKEN", "")
PUBLIC_BASE = "https://media.chispanol.com"
MEDIA_ROOT = Path("/tmp/chispanol_media")

MIME_MAP = {
    ".mp3": "audio/mpeg",
    ".webp": "image/webp",
    ".json": "application/json",
    ".txt": "text/plain",
}

def exists_public(path: Path) -> bool:
    rel = path.relative_to(MEDIA_ROOT).as_posix()
    req = urllib.request.Request(f"{PUBLIC_BASE}/{rel}", method="HEAD")
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            return resp.status == 200
    except Exception:
        return False

def upload_one(path: Path):
    rel = path.relative_to(MEDIA_ROOT).as_posix()
    url = f"https://api.cloudflare.com/client/v4/accounts/{ACCOUNT_ID}/r2/buckets/{BUCKET}/objects/{rel}"
    ctype = MIME_MAP.get(path.suffix.lower()) or mimetypes.guess_type(str(path))[0] or "application/octet-stream"
    data = path.read_bytes()

    for attempt in range(8):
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
        except urllib.error.HTTPError as e:
            if e.code == 429:
                wait = min(65, 10 * (attempt + 1))
                time.sleep(wait)
                continue
            if attempt == 7:
                return False, f"{rel}: {e}"
            time.sleep(2 * (attempt + 1))
        except Exception as e:
            if attempt == 7:
                return False, f"{rel}: {e}"
            time.sleep(2 * (attempt + 1))
    return False, f"{rel}: exhausted retries"

def main():
    if not API_TOKEN:
        print("ERROR: CLOUDFLARE_API_TOKEN is unset.", file=sys.stderr)
        sys.exit(1)

    files = [
        p for p in sorted(MEDIA_ROOT.rglob("*"))
        if p.is_file() and p.suffix.lower() in {".mp3", ".webp"} and "sfx/" not in p.as_posix()
    ]
    print(f"Checking {len(files)} files against {PUBLIC_BASE}...")
    missing = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=24) as ex:
        for p, ok in zip(files, ex.map(exists_public, files)):
            if not ok:
                missing.append(p)

    print(f"Already live: {len(files) - len(missing)}/{len(files)}. Uploading {len(missing)} remaining files...")
    if not missing:
        print("SUCCESS: All files already live!")
        return

    ok_count = 0
    errors = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex:
        for ok, info in ex.map(upload_one, missing):
            if ok:
                ok_count += 1
            else:
                errors.append(info)
            if (ok_count + len(errors)) % 25 == 0 or (ok_count + len(errors)) == len(missing):
                print(f"  Progress: {ok_count}/{len(missing)} uploaded ({len(errors)} errors)")

    if errors:
        print("Errors:", errors[:10], file=sys.stderr)
        sys.exit(1)
    print(f"SUCCESS: All {len(files)}/{len(files)} files live on {PUBLIC_BASE}/")

if __name__ == "__main__":
    main()
