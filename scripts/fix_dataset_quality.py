#!/usr/bin/env python3
"""
Fix dataset quality across all 15 level JSONs, catalog.json, and words.json:
1. Strip all 971 bracketed sentences, 22 bracketed questions, and any other bracketed _en fields.
2. Fix all 274 empty-narrator meta_en strings and map all 38 Chinese narrators to English.
3. Eliminate ALL em-dashes (U+2014) and en-dashes (U+2013) in English, Greek, and Chinese text.
4. Enrich level stories with curated 'paper' ('t'|'n'|'b') and catalog.json with blurbs, cloth, height, and units from /tmp/chispanol_ref_data.json.
5. Rebuild words.json cleanly with zero dashes or brackets.
"""
import json
import os
import re
from pathlib import Path
from google import genai
from google.genai import types

REPO = Path("/home/antigravity/chispanol")
LEVELS_DIR = REPO / "public/data/levels"
CATALOG_PATH = REPO / "public/data/catalog.json"
WORDS_PATH = REPO / "public/data/words.json"
REF_DATA_PATH = Path("/tmp/chispanol_ref_data.json")

GREEK_RE = re.compile(r"[\u0370-\u03ff\u1f00-\u1fff]")
BRACKET_RE = re.compile(r"^\s*\[([^\]]+)\]\s*(.*)$", re.DOTALL)

ZH_NARRATORS = {
    "主持人": "Host",
    "九号教授": "Professor Nine",
    "八哥": "Myna Bird",
    "列车员": "Train Attendant",
    "刘奶奶": "Grandma Liu",
    "匿名": "Anonymous",
    "吴秘书": "Secretary Wu",
    "周阿姨": "Aunt Zhou",
    "女医生": "Doctor",
    "安娜": "Anna",
    "导游": "Tour Guide",
    "小伍": "Xiao Wu",
    "小白": "Xiao Bai",
    "小米": "Xiao Mi",
    "广播": "Broadcast",
    "张爷爷": "Grandpa Zhang",
    "李先生": "Mr. Li",
    "李奶奶": "Grandma Li",
    "李老师": "Teacher Li",
    "林浩": "Lin Hao",
    "沈先生": "Mr. Shen",
    "王星": "Wang Xing",
    "王月": "Wang Yue",
    "罗师傅": "Master Luo",
    "老人": "Old Man",
    "聂先生": "Mr. Nie",
    "胡老板": "Boss Hu",
    "范导": "Director Fan",
    "裴经理": "Manager Pei",
    "解说": "Commentator",
    "说书人": "Storyteller",
    "赵主任": "Director Zhao",
    "郑警官": "Officer Zheng",
    "陈博士": "Dr. Chen",
    "陈雨": "Chen Yu",
    "霍姐": "Sister Huo",
    "马师傅": "Master Ma",
    "鲁师傅": "Master Lu",
}

CLOTH = {
    "a1": "#9c5019", "a2": "#a94c26", "b1": "#8a2e18", "b2": "#a33f2b", "c1": "#64271c", "c2": "#8a5f12",
    "h1": "#2f7371", "h2": "#266a71", "h3": "#1e645e", "h4": "#2a5872", "h5": "#0f505b",
    "h6": "#386349", "h7": "#24414d", "h8": "#47715f", "h9": "#173b3c",
}
HEIGHT = {
    "a1": 22, "a2": 6, "b1": 0, "b2": 12, "c1": 0, "c2": 16,
    "h1": 34, "h2": 26, "h3": 12, "h4": 20, "h5": 4, "h6": 12, "h7": 0, "h8": 9, "h9": 2,
}

def strip_leading_brackets(s: str) -> str:
    if not isinstance(s, str):
        return s
    val = s
    for _ in range(5):
        m = BRACKET_RE.match(val)
        if not m:
            break
        inside, after = m.group(1).strip(), m.group(2).strip()
        if not after:
            val = inside
        elif GREEK_RE.search(after) and not GREEK_RE.search(inside):
            val = inside
        else:
            val = after
    return val.strip()

def simple_dash_clean(s: str) -> str:
    if not isinstance(s, str):
        return s
    if "\u2014" not in s and "\u2013" not in s:
        return s
    # Replace Chinese double em-dash
    s = s.replace("——", "……")
    # Paired em/en dash asides: word—aside—word -> word, aside, word
    s = re.sub(r"\s*[\u2014\u2013]\s*([^\u2014\u2013]{1,80}?)\s*[\u2014\u2013]\s*", r", \1, ", s)
    # Single dash surrounded by spaces or between words
    s = re.sub(r"\s*[\u2014\u2013]\s*", ", ", s)
    s = re.sub(r",\s*,", ",", s)
    s = re.sub(r",\s*\.", ".", s)
    return s.strip()

def main():
    ref = json.loads(REF_DATA_PATH.read_text(encoding="utf-8"))
    files = sorted(LEVELS_DIR.glob("*.json"))
    loaded = {p: json.loads(p.read_text(encoding="utf-8")) for p in files}

    fixed_brackets = 0
    dash_jobs = {}  # key -> english text containing em/en dash

    def clean_str_field(s, key=None, collect_en_dash=False):
        nonlocal fixed_brackets
        if not isinstance(s, str):
            return s
        orig = s
        s = strip_leading_brackets(s)
        if s != orig and orig.lstrip().startswith("["):
            fixed_brackets += 1
        if collect_en_dash and ("\u2014" in s or "\u2013" in s):
            dash_jobs[key] = s
        return s

    # Pass 1: strip brackets, fix meta_en & narrators, attach paper, collect English sentences with dashes
    for p, lv in loaded.items():
        bid = lv["id"]
        idx_arr = ref["idx"][bid]
        for st in lv["stories"]:
            sid = st["id"]
            st["title_en"] = clean_str_field(st.get("title_en", ""), f"{sid}|title_en", True)
            st["form_en"] = clean_str_field(st.get("form_en", ""), f"{sid}|form_en", True)
            st["open_en"] = clean_str_field(st.get("open_en", ""), f"{sid}|open_en", True)
            st["paper"] = idx_arr[st["n"] - 1][5]

            dur_s = int(float(st.get("duration") or 0))
            dur_fmt = f"{dur_s // 60}:{dur_s % 60:02d}"
            narr = (st.get("narrator") or "").strip()
            if not narr:
                st["narrator_en"] = ""
                st["meta_en"] = f"{st['form_en']} · {st['level']} · {dur_fmt}"
            else:
                narr_en = ZH_NARRATORS.get(narr, narr) if lv["lang"] == "zh" else narr
                st["narrator_en"] = narr_en
                st["meta_en"] = f"Narrated by {narr_en} · {st['level']} · {dur_fmt}"

            for si, se in enumerate(st.get("sentences") or []):
                se["en"] = clean_str_field(se.get("en", ""), f"{sid}|s|{si}", True)
                # Explicit fixes for the 3 Chinese/Greek originals with em-dashes
                if "\u2014" in (se.get("text") or "") or "\u2013" in (se.get("text") or ""):
                    if sid == "h6-09":
                        se["text"] = se["text"].replace("——", "……")
                    elif sid == "h6-50":
                        se["text"] = se["text"].replace("——", "，")
                    elif sid == "h7-36":
                        se["text"] = se["text"].replace("——", "……")
                    else:
                        se["text"] = simple_dash_clean(se["text"])
                if "\u2014" in (se.get("el") or "") or "\u2013" in (se.get("el") or ""):
                    if sid == "h7-36":
                        se["el"] = se["el"].replace("Στις — άκρες — λεπτός —", "Στις... άκρες... λεπτός...")
                    else:
                        se["el"] = simple_dash_clean(se["el"])

                for ti, tk in enumerate(se.get("tokens") or []):
                    if tk.get("gloss_en"):
                        tk["gloss_en"] = clean_str_field(tk["gloss_en"], f"{sid}|tk|{si}|{ti}", True)

            for vi, v in enumerate(st.get("vocab") or []):
                if v.get("en"):
                    v["en"] = clean_str_field(v["en"], f"{sid}|v|{vi}", True)

            for qi, q in enumerate(st.get("questions") or []):
                if q.get("q_en"):
                    q["q_en"] = clean_str_field(q["q_en"], f"{sid}|q|{qi}", True)

            for gi, g in enumerate(st.get("grammar") or []):
                if g.get("p_en"):
                    if sid == "h3-21" and "—" in g["p_en"]:
                        g["p_en"] = "..., and moreover ..."
                    else:
                        g["p_en"] = clean_str_field(g["p_en"], f"{sid}|gp|{gi}", True)
                if g.get("en"):
                    g["en"] = clean_str_field(g["en"], f"{sid}|ge|{gi}", True)
                if "\u2014" in (g.get("p") or "") or "\u2013" in (g.get("p") or ""):
                    g["p"] = g["p"].replace("\u2014", "...").replace("\u2013", "...")
                if "\u2014" in (g.get("el") or "") or "\u2013" in (g.get("el") or ""):
                    g["el"] = simple_dash_clean(g["el"])

            ex = st.get("exercise") or {}
            if ex.get("t_en"):
                ex["t_en"] = clean_str_field(ex["t_en"], f"{sid}|et", True)
            if ex.get("i_en"):
                ex["i_en"] = clean_str_field(ex["i_en"], f"{sid}|ei", True)
            if isinstance(ex.get("p_en"), list):
                for idx_p, pair in enumerate(ex["p_en"]):
                    if isinstance(pair, list) and len(pair) >= 2:
                        pair[1] = clean_str_field(pair[1], f"{sid}|ep|{idx_p}", True)
            if isinstance(ex.get("q_en"), list):
                for idx_q, item in enumerate(ex["q_en"]):
                    if isinstance(item, list):
                        if ex.get("k") in ("choice", "listen") and len(item) >= 2 and isinstance(item[1], list):
                            for oi in range(len(item[1])):
                                item[1][oi] = clean_str_field(item[1][oi], f"{sid}|eq|{idx_q}|{oi}", True)
                        elif ex.get("k") == "open" and len(item) >= 1:
                            item[0] = clean_str_field(item[0], f"{sid}|eqo|{idx_q}", True)
                        elif ex.get("k") == "build" and len(item) >= 2:
                            item[1] = clean_str_field(item[1], f"{sid}|eqb|{idx_q}", True)

    print(f"Stripped brackets from {fixed_brackets} fields.")
    print(f"English fields containing em/en dashes to polish naturally: {len(dash_jobs)}")

    # Polish all dash_jobs with Gemini 3.5 Flash Lite in 1-2 clean calls so prose reads naturally
    dash_fixes = {}
    if dash_jobs and os.environ.get("GEMINI_API_KEY"):
        client = genai.Client(api_key=os.environ["GEMINI_API_KEY"])
        items = list(dash_jobs.items())
        for i in range(0, len(items), 80):
            chunk = items[i : i + 80]
            payload = {str(j): txt for j, (_, txt) in enumerate(chunk)}
            prompt = (
                "Rewrite each English text value ONLY to replace every em-dash (—) and en-dash (–) "
                "with natural punctuation (commas, colons, periods, parentheses, or 'to' for ranges). "
                "Keep the exact same meaning and wording otherwise. Output MUST contain zero — or – characters. "
                "Return a JSON object mapping the exact same numeric string keys to the cleaned strings.\n\n"
                + json.dumps(payload, ensure_ascii=False)
            )
            try:
                resp = client.models.generate_content(
                    model="gemini-3.5-flash-lite",
                    contents=prompt,
                    config=types.GenerateContentConfig(response_mime_type="application/json", temperature=0.05),
                )
                out = json.loads((resp.text or "").strip())
                for j, (k, orig) in enumerate(chunk):
                    val = out.get(str(j), orig)
                    dash_fixes[k] = simple_dash_clean(val)
            except Exception as e:
                print(f"WARN Gemini dash polish fallback: {e}")
                for k, orig in chunk:
                    dash_fixes[k] = simple_dash_clean(orig)
    else:
        for k, orig in dash_jobs.items():
            dash_fixes[k] = simple_dash_clean(orig)

    # Apply dash fixes and save all 15 level JSONs
    def apply_dash(key, fallback):
        return simple_dash_clean(dash_fixes.get(key, fallback))

    for p, lv in loaded.items():
        # Clean top-level level strings too
        for f in ("title", "title_en", "intro", "intro_en"):
            if isinstance(lv.get(f), str):
                lv[f] = simple_dash_clean(lv[f])
        for u in lv.get("units") or []:
            for f in ("t", "t_en", "s", "s_en"):
                if isinstance(u.get(f), str):
                    u[f] = simple_dash_clean(u[f])

        for st in lv["stories"]:
            sid = st["id"]
            st["title_en"] = apply_dash(f"{sid}|title_en", st.get("title_en", ""))
            st["form_en"] = apply_dash(f"{sid}|form_en", st.get("form_en", ""))
            st["open_en"] = apply_dash(f"{sid}|open_en", st.get("open_en", ""))
            for si, se in enumerate(st.get("sentences") or []):
                se["en"] = apply_dash(f"{sid}|s|{si}", se.get("en", ""))
                for ti, tk in enumerate(se.get("tokens") or []):
                    if tk.get("gloss_en"):
                        tk["gloss_en"] = apply_dash(f"{sid}|tk|{si}|{ti}", tk["gloss_en"])
            for vi, v in enumerate(st.get("vocab") or []):
                if v.get("en"):
                    v["en"] = apply_dash(f"{sid}|v|{vi}", v["en"])
            for qi, q in enumerate(st.get("questions") or []):
                if q.get("q_en"):
                    q["q_en"] = apply_dash(f"{sid}|q|{qi}", q["q_en"])
            for gi, g in enumerate(st.get("grammar") or []):
                if g.get("p_en"):
                    g["p_en"] = apply_dash(f"{sid}|gp|{gi}", g["p_en"])
                if g.get("en"):
                    g["en"] = apply_dash(f"{sid}|ge|{gi}", g["en"])
            ex = st.get("exercise") or {}
            if ex.get("t_en"):
                ex["t_en"] = apply_dash(f"{sid}|et", ex["t_en"])
            if ex.get("i_en"):
                ex["i_en"] = apply_dash(f"{sid}|ei", ex["i_en"])
            if isinstance(ex.get("p_en"), list):
                for idx_p, pair in enumerate(ex["p_en"]):
                    if isinstance(pair, list) and len(pair) >= 2:
                        pair[1] = apply_dash(f"{sid}|ep|{idx_p}", pair[1])
            if isinstance(ex.get("q_en"), list):
                for idx_q, item in enumerate(ex["q_en"]):
                    if isinstance(item, list):
                        if ex.get("k") in ("choice", "listen") and len(item) >= 2 and isinstance(item[1], list):
                            for oi in range(len(item[1])):
                                item[1][oi] = apply_dash(f"{sid}|eq|{idx_q}|{oi}", item[1][oi])
                        elif ex.get("k") == "open" and len(item) >= 1:
                            item[0] = apply_dash(f"{sid}|eqo|{idx_q}", item[0])
                        elif ex.get("k") == "build" and len(item) >= 2:
                            item[1] = apply_dash(f"{sid}|eqb|{idx_q}", item[1])

        p.write_text(json.dumps(lv, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    # Update catalog.json with curated books metadata from ref["books"]
    ref_books = {b["id"]: b for b in ref["books"]}
    cat = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    for lv_entry in cat["levels"]:
        bid = lv_entry["id"]
        rb = ref_books.get(bid, {})
        if rb:
            lv_entry["title_el"] = simple_dash_clean(rb.get("el") or lv_entry["title_el"])
            lv_entry["title_en"] = simple_dash_clean(rb.get("en") or lv_entry["title_en"])
            lv_entry["blurb_el"] = simple_dash_clean(rb.get("bel") or "")
            lv_entry["blurb_en"] = simple_dash_clean(rb.get("ben") or "")
            lv_entry["units"] = [
                [simple_dash_clean(x) for x in u] for u in rb.get("units", [])
            ]
        lv_entry["intro_el"] = simple_dash_clean(lv_entry.get("intro_el", ""))
        lv_entry["intro_en"] = simple_dash_clean(lv_entry.get("intro_en", ""))
        lv_entry["cloth"] = CLOTH.get(bid, "#173b3c")
        lv_entry["height"] = HEIGHT.get(bid, 0)
    CATALOG_PATH.write_text(json.dumps(cat, ensure_ascii=False, indent=2), encoding="utf-8")

    # Clean words.json (strip brackets, clean dashes)
    words = json.loads(WORDS_PATH.read_text(encoding="utf-8"))
    cleaned_words = []
    for row in words:
        cleaned_words.append([
            simple_dash_clean(row[0]),
            simple_dash_clean(row[1]),
            simple_dash_clean(row[2]),
            simple_dash_clean(strip_leading_brackets(row[3])),
            row[4],
        ])
    WORDS_PATH.write_text(json.dumps(cleaned_words, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    # Also clean soundscapes.json just in case
    sc_path = REPO / "public/data/soundscapes.json"
    if sc_path.exists():
        sc_txt = sc_path.read_text(encoding="utf-8")
        sc_txt = sc_txt.replace("\u2014", "-").replace("\u2013", "-")
        sc_path.write_text(sc_txt, encoding="utf-8")

    # Strict Final Verification Audit
    rem_brackets = 0
    rem_empty_narr = 0
    rem_em = rem_en = 0
    for jf in sorted(LEVELS_DIR.glob("*.json")):
        txt = jf.read_text(encoding="utf-8")
        rem_em += txt.count("\u2014")
        rem_en += txt.count("\u2013")
        d = json.loads(txt)
        for st in d["stories"]:
            if "Narrated by  ·" in st.get("meta_en", "") or st.get("meta_en", "").startswith("Narrated by ·"):
                rem_empty_narr += 1
            for field in ("title_en", "form_en", "open_en"):
                if (st.get(field) or "").lstrip().startswith("["):
                    rem_brackets += 1
            for se in st.get("sentences") or []:
                if (se.get("en") or "").lstrip().startswith("["):
                    rem_brackets += 1
            for q in st.get("questions") or []:
                if (q.get("q_en") or "").lstrip().startswith("["):
                    rem_brackets += 1
            for v in st.get("vocab") or []:
                if (v.get("en") or "").lstrip().startswith("["):
                    rem_brackets += 1

    print(f"\nAUDIT COMPLETE:")
    print(f"  Remaining bracketed _en fields : {rem_brackets}")
    print(f"  Remaining empty narrator meta  : {rem_empty_narr}")
    print(f"  Remaining em-dashes in levels  : {rem_em}")
    print(f"  Remaining en-dashes in levels  : {rem_en}")
    print(f"  catalog.json em/en dashes      : {CATALOG_PATH.read_text(encoding='utf-8').count(chr(0x2014))}/{CATALOG_PATH.read_text(encoding='utf-8').count(chr(0x2013))}")
    print(f"  words.json em/en dashes        : {WORDS_PATH.read_text(encoding='utf-8').count(chr(0x2014))}/{WORDS_PATH.read_text(encoding='utf-8').count(chr(0x2013))}")

if __name__ == "__main__":
    main()
