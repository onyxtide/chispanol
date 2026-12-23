#!/usr/bin/env python3
"""
Extract all ~726 story illustrations from the 15 Google Drive PDFs (converting to WebP)
and download all 726 MP3 narration files into a clean media staging directory:
  /tmp/chispanol_media/
    covers/{a1..c2,h1..h9}.webp
    img/{level_id}/{01..NN}.webp
    audio/{level_id}/{01..NN}.mp3
"""
import concurrent.futures
import json
import os
import re
import shutil
import subprocess
from pathlib import Path
from PIL import Image
import io
import pymupdf

MEDIA_ROOT = Path("/tmp/chispanol_media")
PDF_DIR = Path("/tmp/chispanol_pdfs")
JSON_DIR = Path("/tmp/stories_check/json")
AUDIO_LS_DIR = Path("/tmp/stories_check/audio_ls")
PROTO_DIR = Path("/tmp/attached_prototype")

SPANISH_FOLDER = "1LQMwtzggvM0U3RW2Lvqx0jOiZGcL0Ddr"
CHINESE_FOLDER = "1DhBRGtrayJKRNmCtlStBGcTloNjBbxPx"

LEVEL_MAP = {
    "A1": "a1", "A2": "a2", "B1": "b1", "B2": "b2", "C1": "c1", "C2": "c2",
    "HSK 1": "h1", "HSK 2": "h2", "HSK 3": "h3", "HSK 4": "h4", "HSK 5": "h5",
    "HSK 6": "h6", "HSK 7": "h7", "HSK 8": "h8", "HSK 9": "h9",
}

def run_gdrive(args):
    res = subprocess.run(["gdrive"] + args, capture_output=True, text=True, check=True)
    return res.stdout

def main():
    (MEDIA_ROOT / "covers").mkdir(parents=True, exist_ok=True)
    (MEDIA_ROOT / "img").mkdir(parents=True, exist_ok=True)
    (MEDIA_ROOT / "audio").mkdir(parents=True, exist_ok=True)
    PDF_DIR.mkdir(parents=True, exist_ok=True)

    # 1. Copy 15 level covers from prototype
    for p in PROTO_DIR.glob("*.webp"):
        shutil.copy2(p, MEDIA_ROOT / "covers" / p.name)
    print(f"Copied {len(list((MEDIA_ROOT / 'covers').glob('*.webp')))} level covers.")

    # 2. List PDFs in Drive
    es_items = json.loads(run_gdrive(["readonly", "ls", SPANISH_FOLDER, "--json"]))
    zh_items = json.loads(run_gdrive(["readonly", "ls", CHINESE_FOLDER, "--json"]))
    pdfs = []
    for lang, items in [("es", es_items), ("zh", zh_items)]:
        for it in items:
            if it["name"].endswith(".pdf"):
                m = re.match(r"^(A1|A2|B1|B2|C1|C2|HSK \d+)\s+", it["name"])
                if m:
                    lvl_label = m.group(1)
                    lvl_id = LEVEL_MAP[lvl_label]
                    pdfs.append((lvl_id, lvl_label, it["id"], it["name"]))

    # Load expected story counts from JSONs
    expected_counts = {}
    for jf in JSON_DIR.glob("*.json"):
        with open(jf, encoding="utf-8") as f:
            d = json.load(f)
        expected_counts[d["id"]] = len(d["stories"])

    # 3. Download PDFs & extract illustrations
    def process_pdf(entry):
        lvl_id, lvl_label, fid, name = entry
        pdf_path = PDF_DIR / f"{lvl_id}.pdf"
        if not pdf_path.exists():
            run_gdrive(["readonly", "download", fid, "--out", str(pdf_path)])
        out_dir = MEDIA_ROOT / "img" / lvl_id
        out_dir.mkdir(parents=True, exist_ok=True)

        doc = pymupdf.open(str(pdf_path))
        extracted = []
        seen_xrefs = set()
        for pno, page in enumerate(doc):
            for im in page.get_images(full=True):
                xref = im[0]
                if xref in seen_xrefs:
                    continue
                seen_xrefs.add(xref)
                base = doc.extract_image(xref)
                # Filter out tiny decorative icons if any (< 150px wide)
                if base["width"] >= 200 and base["height"] >= 150:
                    extracted.append((pno + 1, xref, base))
        doc.close()

        exp = expected_counts[lvl_id]
        # Typically image 0 is the cover on page 1, followed by exp story images
        story_imgs = extracted[1:] if len(extracted) == exp + 1 else extracted
        if len(story_imgs) != exp:
            return f"WARNING {lvl_id}: expected {exp} story imgs, got {len(extracted)} total ({len(story_imgs)} after cover)"

        for idx, (_, _, base) in enumerate(story_imgs, 1):
            out_file = out_dir / f"{idx:02d}.webp"
            if not out_file.exists():
                im_pil = Image.open(io.BytesIO(base["image"])).convert("RGB")
                im_pil.save(str(out_file), "WEBP", quality=84, method=4)
        return f"OK {lvl_id}: extracted {len(story_imgs)}/{exp} story WebPs"

    print("Downloading 15 PDFs and extracting story illustrations...")
    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as ex:
        for msg in ex.map(process_pdf, sorted(pdfs)):
            print(" ", msg)

    # 4. Download all 726 MP3s in parallel
    audio_tasks = []
    for ls_file in sorted(AUDIO_LS_DIR.glob("*.json")):
        base_name = ls_file.name
        m = re.search(r"__(A1|A2|B1|B2|C1|C2|HSK \d+) ηχητικά\.json$", base_name)
        if not m:
            continue
        lvl_id = LEVEL_MAP[m.group(1)]
        out_dir = MEDIA_ROOT / "audio" / lvl_id
        out_dir.mkdir(parents=True, exist_ok=True)
        items = json.loads(ls_file.read_text(encoding="utf-8"))
        for it in items:
            nm = re.match(r"^(\d+)\s+.+\.mp3$", it["name"])
            if not nm:
                continue
            num = int(nm.group(1))
            out_path = out_dir / f"{num:02d}.mp3"
            audio_tasks.append((it["id"], out_path, int(it.get("size", 0))))

    print(f"Downloading {len(audio_tasks)} MP3 files from Drive...")
    def dl_mp3(task):
        fid, out_path, expected_size = task
        if out_path.exists() and abs(out_path.stat().st_size - expected_size) < 1024:
            return True
        run_gdrive(["readonly", "download", fid, "--out", str(out_path)])
        return out_path.exists()

    done = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=12) as ex:
        for ok in ex.map(dl_mp3, audio_tasks):
            if ok:
                done += 1
            if done % 100 == 0 or done == len(audio_tasks):
                print(f"  MP3 progress: {done}/{len(audio_tasks)}")

    print("DONE! Media staged at:", MEDIA_ROOT)

if __name__ == "__main__":
    main()
