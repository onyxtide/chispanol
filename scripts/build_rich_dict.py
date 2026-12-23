#!/usr/bin/env python3
"""
Build the complete rich hover dictionary for ALL 726 Chispañol stories matching
the exact fill() schema from Chispanol design.html:
- Authoritative curated overrides: 970 words + 484 Hanzi chars from /tmp/chispanol_ref_data.json
- Chinese words (~12,024): enriched from CC-CEDICT + HSK 3.0 complete-hsk-vocabulary
- Chinese Hanzi (~3,061): animated SVG stroke order (x/4, (900-y)/4) + semantic/phonetic
  stroke coloring + component pills + etymology notes from Make Me a Hanzi
- Spanish lemmas (~11,034): POS, gender, IPA, English definitions, and etymology chains
  from Wiktionary via kaikki.org-dictionary-Spanish.jsonl.gz
- Corpus stats (n, s, f, x example sentence) computed accurately across all 726 cleaned stories.
- Outputs:
    public/data/dict/meta.json (ln, pos, tense, cross)
    public/data/dict/front.json (curated 970 words + 484 chars for instant Home hover cards)
    /tmp/chispanol_dict_r2/dict/words-es.json
    /tmp/chispanol_dict_r2/dict/words-zh.json
    /tmp/chispanol_dict_r2/dict/chars-zh-{0..3}.json
  and uploads dict/* to Cloudflare R2 bucket 'chispanol-media' (media.chispanol.com/dict/).
"""
import concurrent.futures
import gzip
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from collections import Counter, defaultdict
from pathlib import Path
from google import genai
from google.genai import types

REPO = Path("/home/antigravity/chispanol")
LEVELS_DIR = REPO / "public/data/levels"
REF_DATA_PATH = Path("/tmp/chispanol_ref_data.json")
SRC_DIR = Path("/tmp/chispanol_sources")
LOCAL_DICT_DIR = REPO / "public/data/dict"
R2_DICT_ROOT = Path("/tmp/chispanol_dict_r2")
R2_DICT_DIR = R2_DICT_ROOT / "dict"
TR_CACHE = Path("/tmp/chispanol_dict_tr_cache.json")

ACCOUNT_ID = os.environ.get("CLOUDFLARE_ACCOUNT_ID", "3dc7951cce02edcd1b0cf9440c0ea669")
BUCKET = "chispanol-media"
API_TOKEN = os.environ.get("CLOUDFLARE_API_TOKEN", "")

SOURCE_URLS = {
    "mmh_dict.txt": "https://raw.githubusercontent.com/skishore/makemeahanzi/master/dictionary.txt",
    "mmh_graphics.txt": "https://raw.githubusercontent.com/skishore/makemeahanzi/master/graphics.txt",
    "hsk3.json": "https://raw.githubusercontent.com/drkameleon/complete-hsk-vocabulary/main/complete.min.json",
    "cedict.txt.gz": "https://www.mdbg.net/chinese/export/cedict/cedict_1_0_ts_utf-8_mdbg.txt.gz",
    "kaikki_es.jsonl.gz": "https://kaikki.org/dictionary/Spanish/kaikki.org-dictionary-Spanish.jsonl.gz",
}

TONE_MARKS = {
    "a": "āáǎàa", "e": "ēéěèe", "i": "īíǐìi",
    "o": "ōóǒòo", "u": "ūúǔùu", "ü": "ǖǘǚǜü", "v": "ǖǘǚǜü",
}

def numbered_to_toned_syllable(syl: str) -> str:
    syl = syl.replace("u:", "ü").replace("U:", "Ü")
    m = re.match(r"^([a-zA-ZüÜ]+)([1-5])$", syl)
    if not m:
        return syl
    base, tone = m.group(1), int(m.group(2))
    if tone == 5:
        return base.replace("v", "ü")
    low = base.lower()
    idx = -1
    if "a" in low:
        idx = low.index("a")
    elif "e" in low:
        idx = low.index("e")
    elif "ou" in low:
        idx = low.index("o")
    else:
        for i in range(len(low) - 1, -1, -1):
            if low[i] in "iouüv":
                idx = i
                break
    if idx == -1:
        return base
    ch = low[idx]
    marked = TONE_MARKS[ch][tone - 1]
    if base[idx].isupper():
        marked = marked.upper()
    return base[:idx] + marked + base[idx + 1:].replace("v", "ü")

def numbered_to_toned(py: str) -> str:
    parts = py.strip().split()
    out = []
    for p in parts:
        out.append(numbered_to_toned_syllable(p))
    return "".join(out) if len(out) <= 2 else " ".join(out)

def clean_dashes(s: str) -> str:
    if not isinstance(s, str):
        return s
    s = s.replace("——", ", ").replace("\u2014", ", ").replace("\u2013", " to ")
    s = re.sub(r",\s*,", ",", s)
    return s.strip()

def download_sources():
    SRC_DIR.mkdir(parents=True, exist_ok=True)
    for fname, url in SOURCE_URLS.items():
        dest = SRC_DIR / fname
        if dest.exists() and dest.stat().st_size > 1000:
            print(f"  [cache] {fname} ({dest.stat().st_size/1024/1024:.2f} MB)")
            continue
        print(f"  [download] {fname} from {url}...")
        req = urllib.request.Request(url, headers={"User-Agent": "ChispanolDictBuilder/1.0"})
        with urllib.request.urlopen(req, timeout=180) as r, open(dest, "wb") as f:
            while True:
                chunk = r.read(1024 * 1024)
                if not chunk:
                    break
                f.write(chunk)
        print(f"    saved {dest.stat().st_size/1024/1024:.2f} MB")

def transform_svg_path(d: str) -> str:
    """Convert Make Me a Hanzi 1024x1024 (inverted Y) path to Chispañol 256x256 viewBox."""
    tokens = re.findall(r"[A-Za-z]|-?\d+(?:\.\d+)?", d)
    out = []
    i = 0
    cmd = ""
    while i < len(tokens):
        tok = tokens[i]
        if tok.isalpha():
            cmd = tok
            out.append(cmd)
            i += 1
        else:
            if cmd == "Z":
                i += 1
                continue
            # All MMH stroke paths use M, L, Q, C coordinate pairs
            x = float(tokens[i])
            y = float(tokens[i + 1])
            nx = round(x / 4)
            ny = round((900 - y) / 4)
            out.append(f"{nx} {ny}")
            i += 2
    return " ".join(out).replace(" ,", ",").replace("M ", "M").replace("L ", "L").replace("Q ", "Q").replace("C ", "C")

def transform_medians(medians) -> list[str]:
    out = []
    for pts in medians:
        coords = []
        for x, y in pts:
            coords.append(f"{round(x / 4)} {round((900 - y) / 4)}")
        out.append(" ".join(coords))
    return out

def translate_small_map(todo: dict[str, str], label: str, cache: dict[str, str]) -> dict[str, str]:
    missing = {k: v for k, v in todo.items() if f"{label}:{k}" not in cache and v and v.strip()}
    if not missing:
        return {k: cache.get(f"{label}:{k}", v) for k, v in todo.items()}
    print(f"  Translating {len(missing)} {label} strings to Greek with Gemini...")
    client = genai.Client(api_key=os.environ["GEMINI_API_KEY"])
    items = list(missing.items())
    batches = [items[i : i + 120] for i in range(0, len(items), 120)]

    def run_b(batch):
        payload = {str(i): v for i, (_, v) in enumerate(batch)}
        prompt = (
            f"Translate these short English dictionary {label} strings into concise, natural Greek "
            f"(no brackets, no em-dashes or en-dashes, keep any Hanzi characters intact). "
            f"Return JSON mapping exact numeric string keys \"0\"..\"{len(batch)-1}\" to Greek strings.\n\n"
            + json.dumps(payload, ensure_ascii=False)
        )
        for att in range(4):
            try:
                resp = client.models.generate_content(
                    model="gemini-3.5-flash-lite",
                    contents=prompt,
                    config=types.GenerateContentConfig(response_mime_type="application/json", temperature=0.1),
                )
                d = json.loads((resp.text or "").strip())
                res = {}
                for i, (k, orig) in enumerate(batch):
                    val = clean_dashes(str(d.get(str(i), orig)))
                    res[k] = val
                return res
            except Exception as e:
                if att == 3:
                    print(f"    WARN {label} batch failed: {e}")
                    return {k: orig for k, orig in batch}
                time.sleep(1.5 * (att + 1))

    with concurrent.futures.ThreadPoolExecutor(max_workers=10) as ex:
        for i, part in enumerate(ex.map(run_b, batches), 1):
            for k, val in part.items():
                cache[f"{label}:{k}"] = val
            if i % 10 == 0 or i == len(batches):
                print(f"    [{label}] {i}/{len(batches)} batches done")
    TR_CACHE.write_text(json.dumps(cache, ensure_ascii=False), encoding="utf-8")
    return {k: cache.get(f"{label}:{k}", v) for k, v in todo.items()}

POS_MAP = {
    "noun": "noun", "name": "name", "verb": "verb", "adj": "adj", "adv": "adv",
    "prep": "prep", "conj": "conj", "pron": "pron", "det": "det", "article": "article",
    "num": "num", "intj": "intj", "contraction": "contraction", "particle": "particle",
    "prep_phrase": "prep", "phrase": "noun",
}

WIKT_LANG_MAP = {
    "la": "la", "VL.": "vl", "LL.": "ll", "ML.": "ll", "NL.": "la",
    "grc": "gr", "gkm": "mg", "el": "mg", "ar": "ar", "xaa": "ar",
    "fr": "fr", "fro": "fr", "frm": "fr", "en": "en", "enm": "en",
    "de": "de", "goh": "gm", "gmh": "gm", "it": "it", "ca": "ca",
    "oc": "oc", "eu": "eu", "hu": "hu", "frk": "fk", "gem-pro": "gm", "he": "he",
    "es": "es", "osp": "es",
}

def upload_r2_file(path: Path):
    rel = path.relative_to(R2_DICT_ROOT).as_posix()
    url = f"https://api.cloudflare.com/client/v4/accounts/{ACCOUNT_ID}/r2/buckets/{BUCKET}/objects/{rel}"
    data = path.read_bytes()
    for att in range(6):
        try:
            req = urllib.request.Request(
                url,
                data=data,
                headers={
                    "Authorization": f"Bearer {API_TOKEN}",
                    "Content-Type": "application/json; charset=utf-8",
                    "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
                },
                method="PUT",
            )
            with urllib.request.urlopen(req, timeout=90) as resp:
                if 200 <= resp.status < 300:
                    return True, rel, len(data)
        except urllib.error.HTTPError as e:
            if e.code == 429:
                time.sleep(12 * (att + 1))
                continue
            if att == 5:
                return False, f"{rel}: {e}", len(data)
            time.sleep(2 * (att + 1))
        except Exception as e:
            if att == 5:
                return False, f"{rel}: {e}", len(data)
            time.sleep(2 * (att + 1))
    return False, f"{rel}: exhausted", len(data)

def main():
    LOCAL_DICT_DIR.mkdir(parents=True, exist_ok=True)
    R2_DICT_DIR.mkdir(parents=True, exist_ok=True)
    cache = json.loads(TR_CACHE.read_text(encoding="utf-8")) if TR_CACHE.exists() else {}

    ref = json.loads(REF_DATA_PATH.read_text(encoding="utf-8"))
    ref_words = ref["words"]
    ref_chars = ref["chars"]

    print("Step 1: Downloading open-source dictionaries...")
    download_sources()

    print("\nStep 2: Scanning all 726 cleaned stories for exact frequencies & examples...")
    zh_stats = defaultdict(lambda: {"n": 0, "stories": set(), "f": "", "x": None, "el": Counter(), "en": Counter(), "py": Counter()})
    es_stats = defaultdict(lambda: {"n": 0, "stories": set(), "f": "", "x": None, "el": Counter(), "en": Counter()})
    es_surface_set = set()
    corpus_hanzi = set()

    for jf in sorted(LEVELS_DIR.glob("*.json")):
        lv = json.loads(jf.read_text(encoding="utf-8"))
        lang = lv["lang"]
        for st in lv["stories"]:
            sid = st["id"]
            for se in st.get("sentences") or []:
                s_txt = se.get("text") or ""
                s_el = se.get("el") or ""
                s_en = se.get("en") or ""
                for tk in se.get("tokens") or []:
                    tok = (tk.get("t") or "").strip()
                    if not tok or not tk.get("gloss"):
                        continue
                    g_el = clean_dashes(tk.get("gloss") or "")
                    g_en = clean_dashes(tk.get("gloss_en") or g_el)
                    if lang == "zh":
                        st_obj = zh_stats[tok]
                        st_obj["n"] += 1
                        if not st_obj["f"]:
                            st_obj["f"] = sid
                        st_obj["stories"].add(sid)
                        if g_el: st_obj["el"][g_el] += 1
                        if g_en: st_obj["en"][g_en] += 1
                        if tk.get("py"): st_obj["py"][tk["py"]] += 1
                        if st_obj["x"] is None or (st_obj["x"][0] == st_obj["f"] and sid != st_obj["f"] and 10 <= len(s_txt) <= 45):
                            st_obj["x"] = [sid, s_txt, s_el, s_en]
                        for ch in tok:
                            if "\u4e00" <= ch <= "\u9fff":
                                corpus_hanzi.add(ch)
                    else:
                        clean_surf = tok.strip(".,!?;:¡¿«»\"'()[]—–- ")
                        lem = (tk.get("lemma") or clean_surf).strip().lower()
                        if not lem:
                            continue
                        es_surface_set.add(lem)
                        st_obj = es_stats[lem]
                        st_obj["n"] += 1
                        if not st_obj["f"]:
                            st_obj["f"] = sid
                        st_obj["stories"].add(sid)
                        if g_el: st_obj["el"][g_el] += 1
                        if g_en: st_obj["en"][g_en] += 1
                        if st_obj["x"] is None or (st_obj["x"][0] == st_obj["f"] and sid != st_obj["f"] and 25 <= len(s_txt) <= 135):
                            st_obj["x"] = [sid, s_txt, s_el, s_en, clean_surf]

    print(f"  Corpus ZH words: {len(zh_stats)}, Hanzi chars: {len(corpus_hanzi)}, ES lemmas: {len(es_stats)}")

    # Step 3: Parse CC-CEDICT
    print("\nStep 3: Parsing CC-CEDICT...")
    cedict = {}
    with gzip.open(SRC_DIR / "cedict.txt.gz", "rt", encoding="utf-8") as f:
        for line in f:
            if line.startswith("#") or not line.strip():
                continue
            m = re.match(r"^(\S+)\s+(\S+)\s+\[([^\]]+)\]\s+/(.+)/$", line.strip())
            if not m:
                continue
            trad, simp, py_num, defs_raw = m.groups()
            if simp not in zh_stats and (len(simp) != 1 or simp not in corpus_hanzi):
                continue
            raw_parts = [clean_dashes(d) for d in defs_raw.split("/") if d.strip()]
            cl = ""
            defs = []
            for d in raw_parts:
                if d.startswith("CL:"):
                    if not cl:
                        first_cl = d[3:].split(",")[0].strip()
                        cm = re.match(r"^(?:[^|\[]+\|)?([^\[\]]+)\[([^\]]+)\]", first_cl)
                        if cm:
                            cl = f"{cm.group(1)} {numbered_to_toned(cm.group(2))}"
                elif not d.lower().startswith(("variant of", "old variant of", "see ", "erhua variant", "abbr. for")):
                    if len(defs) < 3:
                        defs.append(d)
            if not defs and raw_parts:
                defs = [raw_parts[0]]
            # Prefer non-surname / lowercase entry if multiple entries exist
            if simp not in cedict or (cedict[simp]["p"][:1].isupper() and not py_num[:1].isupper()):
                cedict[simp] = {
                    "t": trad if trad != simp else "",
                    "p": numbered_to_toned(py_num),
                    "d": defs,
                    "cl": cl,
                }
    print(f"  Matched {len(cedict)} CC-CEDICT entries.")

    # Step 4: Parse HSK 3.0
    print("Step 4: Parsing HSK 3.0 complete-hsk-vocabulary...")
    hsk_map = {}
    hsk_data = json.loads((SRC_DIR / "hsk3.json").read_text(encoding="utf-8"))
    for entry in hsk_data:
        simp = entry.get("simplified") or ""
        lvls = entry.get("level") or []
        best = ""
        for lv_str in lvls:
            m = re.match(r"^new-(\d)", lv_str)
            if m:
                best = m.group(1)
                break
        if simp and best and (simp not in hsk_map or int(best) < int(hsk_map[simp])):
            hsk_map[simp] = best
    print(f"  Loaded {len(hsk_map)} HSK 3.0 mappings.")

    # Step 5: Parse Make Me a Hanzi dictionary + graphics
    print("Step 5: Parsing Make Me a Hanzi dictionary & graphics...")
    mmh_dict = {}
    with open(SRC_DIR / "mmh_dict.txt", encoding="utf-8") as f:
        for line in f:
            if not line.strip():
                continue
            obj = json.loads(line)
            ch = obj.get("character")
            if ch in corpus_hanzi or ch in ref_chars:
                mmh_dict[ch] = obj

    mmh_gfx = {}
    with open(SRC_DIR / "mmh_graphics.txt", encoding="utf-8") as f:
        for line in f:
            if not line.strip():
                continue
            obj = json.loads(line)
            ch = obj.get("character")
            if ch in corpus_hanzi or ch in ref_chars:
                mmh_gfx[ch] = obj

    # Also build component gloss lookup for semantic radicals
    sem_en_todo = {}
    hint_en_todo = {}
    char_en_todo = {}
    for ch in corpus_hanzi:
        if ch in ref_chars:
            continue
        md = mmh_dict.get(ch)
        if not md:
            continue
        defn = clean_dashes((md.get("definition") or "").split(",")[0].split(";")[0].strip())
        if defn:
            char_en_todo[ch] = defn
        etym = md.get("etymology") or {}
        if etym.get("hint"):
            hint_en_todo[ch] = clean_dashes(etym["hint"])
        if etym.get("type") == "pictophonetic" and etym.get("semantic"):
            sc = etym["semantic"]
            sc_def = ""
            if sc in mmh_dict and mmh_dict[sc].get("definition"):
                sc_def = clean_dashes(mmh_dict[sc]["definition"].split(",")[0].split(";")[0].strip())
            elif sc in cedict and cedict[sc]["d"]:
                sc_def = clean_dashes(cedict[sc]["d"][0].split(";")[0].strip())
            if sc_def:
                sem_en_todo[sc] = sc_def

    # Step 6: Build ALL ZH words dictionary
    print("\nStep 6: Assembling ZH word cards (~12k)...")
    words_zh = {}
    for k, v in ref_words.items():
        if k.startswith("zh:"):
            entry = dict(v)
            wkey = k[3:]
            st_obj = zh_stats.get(wkey)
            if st_obj and st_obj["n"] > entry.get("n", 0):
                entry["n"] = st_obj["n"]
                entry["s"] = len(st_obj["stories"])
            for fk in ("el", "en"):
                if entry.get(fk):
                    entry[fk] = clean_dashes(entry[fk])
            words_zh[k] = entry

    for wkey, st_obj in zh_stats.items():
        fk = f"zh:{wkey}"
        if fk in words_zh:
            continue
        ce = cedict.get(wkey, {})
        el_gloss = st_obj["el"].most_common(1)[0][0] if st_obj["el"] else ""
        en_gloss = st_obj["en"].most_common(1)[0][0] if st_obj["en"] else ""
        py = ce.get("p") or (st_obj["py"].most_common(1)[0][0] if st_obj["py"] else "")
        item = {
            "el": el_gloss,
            "en": en_gloss,
            "n": st_obj["n"],
            "s": len(st_obj["stories"]),
            "f": st_obj["f"],
            "p": py,
        }
        if st_obj["x"]:
            item["x"] = st_obj["x"]
        if hsk_map.get(wkey):
            item["h"] = hsk_map[wkey]
        if ce.get("d"):
            item["d"] = ce["d"]
        if ce.get("cl"):
            item["cl"] = ce["cl"]
        if ce.get("t"):
            item["t"] = ce["t"]
        words_zh[fk] = item
    print(f"  Built {len(words_zh)} ZH word cards (CEDICT coverage: {sum(1 for v in words_zh.values() if v.get('d'))}/{len(words_zh)})")

    # Step 7: Stream-parse kaikki.org Spanish Wiktionary
    print("\nStep 7: Streaming kaikki.org Spanish Wiktionary (102 MB gzipped)...")
    wikt_es = {}
    root_gloss_todo = {}
    scanned = 0
    with gzip.open(SRC_DIR / "kaikki_es.jsonl.gz", "rt", encoding="utf-8") as f:
        for line in f:
            scanned += 1
            if scanned % 250000 == 0:
                print(f"    scanned {scanned} lines, matched {len(wikt_es)} lemmas...")
            try:
                obj = json.loads(line)
            except Exception:
                continue
            word = (obj.get("word") or "").strip().lower()
            if word not in es_surface_set:
                continue
            # Prefer entries with richer etymology / IPA if duplicate POS
            pos_raw = obj.get("pos") or ""
            ps = POS_MAP.get(pos_raw, "")
            # Gender
            g = ""
            for s in obj.get("senses") or []:
                tags = s.get("tags") or []
                if "masculine" in tags and "feminine" not in tags:
                    g = "m"
                    break
                if "feminine" in tags and "masculine" not in tags:
                    g = "f"
                    break
            if not g:
                for frm in obj.get("head_templates") or []:
                    args = frm.get("args") or {}
                    gval = args.get("1", "")
                    if gval == "m": g = "m"; break
                    if gval == "f": g = "f"; break
            # IPA
            ipa = ""
            for snd in obj.get("sounds") or []:
                val = snd.get("ipa") or ""
                if val.startswith("/") and val.endswith("/"):
                    ipa = val
                    break
            # Definitions (top 3 clean)
            defs = []
            for s in obj.get("senses") or []:
                gl = (s.get("glosses") or [""])[0]
                gl = clean_dashes(gl)
                if gl and not gl.lower().startswith(("inflection of ", "plural of ", "feminine of ", "masculine of ", "misspelling of ")):
                    if len(gl) <= 110 and gl not in defs:
                        defs.append(gl)
                if len(defs) >= 3:
                    break
            # Etymology chain
            chain = []
            for tpl in obj.get("etymology_templates") or []:
                tn = tpl.get("name") or ""
                if tn not in ("inh", "inh+", "der", "bor", "bor+", "lbor", "ubor"):
                    continue
                args = tpl.get("args") or {}
                src_lang = args.get("2") or ""
                mapped_l = WIKT_LANG_MAP.get(src_lang)
                term = (args.get("3") or args.get("alt") or "").strip()
                gloss = clean_dashes((args.get("t") or args.get("4") or "").strip())
                if mapped_l and term and term != "-":
                    if len(chain) < 3 and not any(c[1] == term for c in chain):
                        chain.append([mapped_l, term, term, gloss, gloss])
                        if gloss:
                            root_gloss_todo[gloss] = gloss

            prev = wikt_es.get(word)
            score = (3 if chain else 0) + (2 if ipa else 0) + (1 if defs else 0) + (1 if g else 0)
            if prev is None or score > prev["_score"]:
                wikt_es[word] = {
                    "_score": score,
                    "ps": ps,
                    "g": g,
                    "ipa": ipa,
                    "d": defs,
                    "chain": chain,
                }
    print(f"  Matched {len(wikt_es)}/{len(es_surface_set)} Spanish lemmas in Wiktionary ({100*len(wikt_es)/max(1,len(es_surface_set)):.1f}%)")

    # Step 8: Translate missing Greek labels (MMH char defs/hints, semantic radicals, ES root glosses)
    print("\nStep 8: Batch-translating concise dictionary metadata to Greek...")
    char_el_map = translate_small_map(char_en_todo, "char_def", cache)
    sem_el_map = translate_small_map(sem_en_todo, "radical", cache)
    hint_el_map = translate_small_map(hint_en_todo, "char_hint", cache)
    root_el_map = translate_small_map(root_gloss_todo, "root_gloss", cache)

    # Step 9: Assemble ALL Hanzi character cards (~3,061)
    print("\nStep 9: Assembling Hanzi character stroke-order cards...")
    chars_zh = {}
    for ch, val in ref_chars.items():
        chars_zh[ch] = dict(val)
        if chars_zh[ch].get("nl"): chars_zh[ch]["nl"] = clean_dashes(chars_zh[ch]["nl"])
        if chars_zh[ch].get("ne"): chars_zh[ch]["ne"] = clean_dashes(chars_zh[ch]["ne"])

    for ch in corpus_hanzi:
        if ch in chars_zh:
            continue
        md = mmh_dict.get(ch)
        mg = mmh_gfx.get(ch)
        if not md and not mg:
            continue
        ce = cedict.get(ch, {})
        etym = (md or {}).get("etymology") or {}
        matches = (md or {}).get("matches") or []
        sem_role = {}
        # Make Me a Hanzi matches[] maps each stroke to its decomposition component path
        if etym.get("type") == "pictophonetic":
            decomp = (md or {}).get("decomposition") or ""
            # Simple safe check: find component index in top-level decomposition children
            # (1st = [0], 2nd = [1])
            sem_ch = etym.get("semantic") or ""
            phon_ch = etym.get("phonetic") or ""
            body = decomp[1:] if decomp and decomp[0] in "⿰⿱⿲⿳⿴⿵⿶⿷⿸⿹⿺⿻" else decomp
            for s_idx, mpath in enumerate(matches):
                if isinstance(mpath, list) and len(mpath) >= 1 and isinstance(mpath[0], int):
                    c_idx = mpath[0]
                    if c_idx < len(body):
                        if body[c_idx] == sem_ch:
                            sem_role[s_idx] = "s"
                        elif body[c_idx] == phon_ch:
                            sem_role[s_idx] = "p"

        strokes = []
        if mg:
            medians = transform_medians(mg.get("medians") or [])
            for i, p_str in enumerate(mg.get("strokes") or []):
                med = medians[i] if i < len(medians) else ""
                strokes.append([sem_role.get(i, ""), transform_svg_path(p_str), med])

        en_def = char_en_todo.get(ch, "")
        el_def = char_el_map.get(ch, "")
        py_val = ""
        if md and md.get("pinyin"):
            py_val = md["pinyin"][0]
        elif ce.get("p"):
            py_val = ce["p"]

        entry = {
            "p": py_val,
            "s": strokes,
            "el": el_def or en_def,
            "en": en_def,
            "k": "P" if etym.get("type") == "pictophonetic" else ("I" if etym.get("type") == "ideographic" else "O"),
        }
        if ce.get("t"):
            entry["o"] = ce["t"]
        q_pills = []
        if etym.get("type") == "pictophonetic":
            if etym.get("semantic"):
                sc = etym["semantic"]
                sc_en = sem_en_todo.get(sc, "")
                sc_el = sem_el_map.get(sc, sc_en)
                q_pills.append([sc, "s", sc_el, sc_en])
            if etym.get("phonetic"):
                pc = etym["phonetic"]
                pc_py = (mmh_dict.get(pc, {}).get("pinyin") or [cedict.get(pc, {}).get("p", "")])[0] if mmh_dict.get(pc, {}).get("pinyin") else cedict.get(pc, {}).get("p", "")
                q_pills.append([pc, "p", pc_py, ""])
        if q_pills:
            entry["q"] = q_pills
        if etym.get("hint"):
            entry["ne"] = clean_dashes(etym["hint"])
            entry["nl"] = clean_dashes(hint_el_map.get(ch, entry["ne"]))
        chars_zh[ch] = entry

    print(f"  Built {len(chars_zh)} Hanzi character stroke cards (curated: {len(ref_chars)})")

    # Step 10: Assemble ALL Spanish word cards (~11k)
    print("\nStep 10: Assembling ES word cards (~11k)...")
    words_es = {}
    for k, v in ref_words.items():
        if k.startswith("es:"):
            entry = dict(v)
            lem = k[3:].split("|")[0]
            st_obj = es_stats.get(lem)
            if st_obj and st_obj["n"] > entry.get("n", 0):
                entry["n"] = st_obj["n"]
                entry["s"] = len(st_obj["stories"])
            for fk in ("el", "en"):
                if entry.get(fk):
                    entry[fk] = clean_dashes(entry[fk])
            words_es[k] = entry

    for lem, st_obj in es_stats.items():
        fk = f"es:{lem}"
        if fk in words_es:
            continue
        wk = wikt_es.get(lem, {})
        el_gloss = st_obj["el"].most_common(1)[0][0] if st_obj["el"] else ""
        en_gloss = st_obj["en"].most_common(1)[0][0] if st_obj["en"] else ""
        item = {
            "el": el_gloss,
            "en": en_gloss,
            "n": st_obj["n"],
            "s": len(st_obj["stories"]),
            "f": st_obj["f"],
        }
        if st_obj["x"]:
            item["x"] = st_obj["x"]
        if wk.get("ps"): item["ps"] = wk["ps"]
        if wk.get("g"): item["g"] = wk["g"]
        if wk.get("ipa"): item["ipa"] = wk["ipa"]
        if wk.get("d"): item["d"] = wk["d"]
        if wk.get("chain"):
            chain_out = []
            for lcode, term, _, g_orig, _ in wk["chain"]:
                g_el = root_el_map.get(g_orig, "") if g_orig else ""
                chain_out.append([lcode, term, term, g_el, g_orig])
            item["r"] = [chain_out, "", ""]
        words_es[fk] = item
    print(f"  Built {len(words_es)} ES word cards (IPA: {sum(1 for v in words_es.values() if v.get('ipa'))}, Etym: {sum(1 for v in words_es.values() if v.get('r'))})")

    # Step 11: Write local meta.json + front.json and sharded R2 files
    meta = {
        "ln": ref["ln"],
        "pos": ref["pos"],
        "cross": ref["cross"],
        "front": ref["front"],
    }
    (LOCAL_DICT_DIR / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    front_dict = {
        "words": ref_words,
        "chars": ref_chars,
    }
    (LOCAL_DICT_DIR / "front.json").write_text(json.dumps(front_dict, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    (R2_DICT_DIR / "words-es.json").write_text(json.dumps(words_es, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    (R2_DICT_DIR / "words-zh.json").write_text(json.dumps(words_zh, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    shards = [{}, {}, {}, {}]
    for ch, val in chars_zh.items():
        shards[ord(ch) % 4][ch] = val
    for i, sh in enumerate(shards):
        (R2_DICT_DIR / f"chars-zh-{i}.json").write_text(json.dumps(sh, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    print("\nDictionary files written:")
    for p in sorted(list(LOCAL_DICT_DIR.glob("*.json")) + list(R2_DICT_DIR.glob("*.json"))):
        print(f"  {p.name:20s}: {p.stat().st_size/1024/1024:.2f} MB")

    # Step 12: Upload R2 dictionary shards
    print("\nUploading dictionary shards to Cloudflare R2 (media.chispanol.com/dict/)...")
    r2_files = sorted(R2_DICT_DIR.glob("*.json"))
    for p in r2_files:
        ok, rel, sz = upload_r2_file(p)
        print(f"  {'OK' if ok else 'ERR'} {rel} ({sz/1024/1024:.2f} MB)")
        if not ok:
            sys.exit(1)

    print("SUCCESS: Full rich dictionary built and uploaded to R2!")

if __name__ == "__main__":
    main()
