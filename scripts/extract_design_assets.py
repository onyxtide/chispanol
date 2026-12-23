#!/usr/bin/env python3
"""
Extract static design assets (paper grain, 7 embedded WOFF2 fonts, 15 sprite sheets,
and #data JSON) from /tmp/chispanol_design_ref.html.
"""
import base64
import json
import re
from pathlib import Path

REF_HTML = Path("/tmp/chispanol_design_ref.html")
REPO = Path("/home/antigravity/chispanol")
IMG_DIR = REPO / "public/img"
FONT_DIR = REPO / "public/fonts"
SPRITE_DIR = REPO / "public/sprites"
DATA_OUT = Path("/tmp/chispanol_ref_data.json")

FONT_FILES = {
    "Chis Head": "chis-head.woff2",
    "Chis Text": "chis-text.woff2",
    "Chis Didot": "chis-didot.woff2",
    "Chis Type": "chis-type.woff2",
    "Chis Song": "chis-song.woff2",
    "Chis Fang": "chis-fang.woff2",
    "Chis Kai": "chis-kai.woff2",
}

def main():
    IMG_DIR.mkdir(parents=True, exist_ok=True)
    FONT_DIR.mkdir(parents=True, exist_ok=True)
    SPRITE_DIR.mkdir(parents=True, exist_ok=True)

    lines = REF_HTML.read_text(encoding="utf-8").splitlines()
    print(f"Read {len(lines)} lines from {REF_HTML}")

    # 1. Grain PNG (search for --grain:url(data:image/png;base64,...))
    grain_found = False
    for line in lines:
        if "--grain:url(data:image/png;base64," in line:
            m = re.search(r"--grain:url\(data:image/png;base64,([^)]+)\)", line)
            if m:
                raw = base64.b64decode(m.group(1))
                (IMG_DIR / "grain.png").write_bytes(raw)
                print(f"Extracted grain.png ({len(raw)/1024:.1f} KB)")
                grain_found = True
                break
    if not grain_found:
        raise RuntimeError("Could not find --grain PNG in reference HTML")

    # 2. Fonts
    fonts_extracted = 0
    for line in lines:
        if "@font-face" in line and "data:font/woff2;base64," in line:
            nm = re.search(r'font-family:"([^"]+)"', line)
            b64 = re.search(r"base64,([^)]+)", line)
            if nm and b64 and nm.group(1) in FONT_FILES:
                raw = base64.b64decode(b64.group(1))
                out = FONT_DIR / FONT_FILES[nm.group(1)]
                out.write_bytes(raw)
                print(f"Extracted {out.name:18s} ({len(raw)/1024:6.1f} KB)")
                fonts_extracted += 1
    if fonts_extracted != 7:
        raise RuntimeError(f"Expected 7 fonts, extracted {fonts_extracted}")

    # 3. 15 Sprite sheets (.sh-a1 .. .sh-h9)
    sprites_extracted = 0
    for line in lines:
        m = re.search(r"\.sh-([abch]\d)\{background-image:url\(data:image/webp;base64,([^)]+)\)", line)
        if m:
            bid = m.group(1)
            raw = base64.b64decode(m.group(2))
            out = SPRITE_DIR / f"sh-{bid}.webp"
            out.write_bytes(raw)
            print(f"Extracted {out.name:12s} ({len(raw)/1024:6.1f} KB)")
            sprites_extracted += 1
    if sprites_extracted != 15:
        raise RuntimeError(f"Expected 15 sprites, extracted {sprites_extracted}")

    # 4. Embedded #data JSON
    data_found = False
    for line in lines:
        if '<script type="application/json" id="data">' in line:
            raw_json = line[line.index(">") + 1 : line.rindex("</script>")]
            obj = json.loads(raw_json)
            DATA_OUT.write_text(json.dumps(obj, ensure_ascii=False), encoding="utf-8")
            print(f"Extracted #data JSON -> {DATA_OUT} ({DATA_OUT.stat().st_size/1024/1024:.2f} MB)")
            data_found = True
            break
    if not data_found:
        raise RuntimeError("Could not find #data script tag")

    # 5. Check glyph coverage with fontTools
    try:
        from fontTools.ttLib import TTFont
        corpus_hanzi = set()
        for jf in sorted((REPO / "public/data/levels").glob("h*.json")):
            d = json.loads(jf.read_text(encoding="utf-8"))
            for st in d["stories"]:
                txt = st.get("title", "") + "".join(s.get("text", "") for s in st.get("sentences", []))
                for ch in txt:
                    if "\u4e00" <= ch <= "\u9fff":
                        corpus_hanzi.add(ch)
        print(f"\nCorpus unique Hanzi: {len(corpus_hanzi)}")
        for name, fname in FONT_FILES.items():
            f = TTFont(str(FONT_DIR / fname))
            cmap = f.getBestCmap() or {}
            cjk = sum(1 for cp in cmap if 0x4E00 <= cp <= 0x9FFF)
            grk = sum(1 for cp in cmap if 0x0370 <= cp <= 0x03FF)
            lat = sum(1 for cp in cmap if 0x0020 <= cp <= 0x024F)
            cov = sum(1 for ch in corpus_hanzi if ord(ch) in cmap)
            cov_str = f" | corpus_hanzi={cov}/{len(corpus_hanzi)} ({100*cov/max(1,len(corpus_hanzi)):.1f}%)" if cjk else ""
            print(f"  {name:12s}: total={len(cmap):5d} | lat={lat:3d} | grk={grk:3d} | cjk={cjk:4d}{cov_str}")
    except ImportError as e:
        print(f"fontTools check skipped: {e}")

if __name__ == "__main__":
    main()
