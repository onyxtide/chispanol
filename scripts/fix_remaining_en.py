#!/usr/bin/env python3
"""
Audit and backfill any remaining untranslated Greek strings in English fields
across all 15 level JSONs and words.json to reach ~100% English coverage.
"""
import concurrent.futures
import json
import os
import re
import time
from pathlib import Path
from google import genai
from google.genai import types

MODEL = "gemini-3.5-flash-lite"
LEVELS_DIR = Path("/home/antigravity/chispanol/public/data/levels")
WORDS_PATH = Path("/home/antigravity/chispanol/public/data/words.json")
GREEK_RE = re.compile(r"[\u0370-\u03ff\u1f00-\u1fff]")

client = genai.Client(api_key=os.environ["GEMINI_API_KEY"])

def has_greek(s):
    return isinstance(s, str) and bool(GREEK_RE.search(s))

def translate_batch(pairs, label):
    """pairs: list of (key, greek_text_with_context). Returns dict {key: en_str}."""
    payload = {str(i): txt for i, (_, txt) in enumerate(pairs)}
    prompt = (
        f"Translate every Greek text value in this JSON object ({label}) into crisp, natural English.\n"
        f"Do NOT leave any Greek characters in the output (except if a proper Greek word is explicitly quoted).\n"
        f"Return a JSON object mapping the EXACT same numeric string keys \"0\"..\"{len(pairs)-1}\" to English strings.\n\n"
        f"{json.dumps(payload, ensure_ascii=False)}"
    )
    for attempt in range(4):
        try:
            resp = client.models.generate_content(
                model=MODEL,
                contents=prompt,
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    temperature=0.1,
                ),
            )
            data = json.loads((resp.text or "").strip())
            out = {}
            for i, (k, orig) in enumerate(pairs):
                v = data.get(str(i))
                if isinstance(v, str) and v.strip():
                    out[k] = v.strip()
            return out
        except Exception as e:
            if attempt == 3:
                print(f"WARN batch failed: {e}")
                return {}
            time.sleep(1.5 * (attempt + 1))

def run_dict_fix(todo_map, label, batch_size=90, workers=14):
    if not todo_map:
        return {}
    items = list(todo_map.items())
    batches = [items[i:i+batch_size] for i in range(0, len(items), batch_size)]
    fixed = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as ex:
        futs = [ex.submit(translate_batch, b, label) for b in batches]
        for idx, fut in enumerate(concurrent.futures.as_completed(futs), 1):
            fixed.update(fut.result())
            if idx % 10 == 0 or idx == len(batches):
                print(f"  [{label}] {idx}/{len(batches)} batches fixed ({len(fixed)}/{len(items)})")
    return fixed

def main():
    files = sorted(LEVELS_DIR.glob("*.json"))
    loaded = {p: json.loads(p.read_text(encoding="utf-8")) for p in files}

    todo_sents = {}
    todo_gloss = {}
    todo_vocab = {}
    todo_misc = {}

    for p, lv in loaded.items():
        lid = lv["id"]
        lang = lv["lang"]
        if has_greek(lv.get("title_en", "")):
            todo_misc[f"lv_t|{lid}"] = lv["title"]
        if has_greek(lv.get("intro_en", "")):
            todo_misc[f"lv_i|{lid}"] = lv.get("intro", "")
        for ui, u in enumerate(lv.get("units") or []):
            if has_greek(u.get("t_en", "")):
                todo_misc[f"lv_u|{lid}|{ui}"] = u.get("t", "")

        for st in lv["stories"]:
            sid = st["id"]
            if has_greek(st.get("title_en", "")):
                todo_misc[f"st_t|{sid}"] = f"[{st.get('title','')}] {st.get('title_el','')}"
            if has_greek(st.get("form_en", "")):
                todo_misc[f"st_f|{sid}"] = st.get("form", "")
            if has_greek(st.get("open_en", "")):
                todo_misc[f"st_o|{sid}"] = st.get("open", "")

            for si, se in enumerate(st.get("sentences") or []):
                if has_greek(se.get("en", "")):
                    todo_sents[f"{sid}|{si}"] = f"[{se.get('text','')}] {se.get('el','')}"
                for tk in se.get("tokens") or []:
                    if tk.get("gloss") and has_greek(tk.get("gloss_en", "")):
                        gk = f"{lang}|{tk.get('lemma') or tk.get('t')}|{tk['gloss']}"
                        todo_gloss[gk] = f"[{tk.get('lemma') or tk.get('t')}] {tk['gloss']}"

            for v in st.get("vocab") or []:
                if v.get("el") and has_greek(v.get("en", "")):
                    vk = f"{lang}|{v.get('w','')}|{v['el']}"
                    todo_vocab[vk] = f"[{v.get('w','')}] {v['el']}"

            for qi, q in enumerate(st.get("questions") or []):
                if has_greek(q.get("q_en", "")):
                    todo_misc[f"st_q|{sid}|{qi}"] = f"[{q.get('q','')}] {q.get('q_el','')}"

            for gi, g in enumerate(st.get("grammar") or []):
                if has_greek(g.get("p_en", "")):
                    todo_misc[f"st_gp|{sid}|{gi}"] = g.get("p", "")
                if has_greek(g.get("en", "")):
                    todo_misc[f"st_ge|{sid}|{gi}"] = g.get("el", "")

            ex = st.get("exercise") or {}
            if has_greek(ex.get("t_en", "")):
                todo_misc[f"ex_t|{sid}"] = ex.get("t", "")
            if has_greek(ex.get("i_en", "")):
                todo_misc[f"ex_i|{sid}"] = ex.get("i", "")

    print(f"Remaining Greek items -> sentences: {len(todo_sents)}, glosses: {len(todo_gloss)}, vocab: {len(todo_vocab)}, misc: {len(todo_misc)}")

    fixed_sents = run_dict_fix(todo_sents, "sents", batch_size=50, workers=14)
    fixed_gloss = run_dict_fix(todo_gloss, "gloss", batch_size=120, workers=14)
    fixed_vocab = run_dict_fix(todo_vocab, "vocab", batch_size=120, workers=14)
    fixed_misc = run_dict_fix(todo_misc, "misc", batch_size=80, workers=10)

    bilingual_words = []
    seen_w = set()
    for p, lv in loaded.items():
        lid = lv["id"]
        lang = lv["lang"]
        if f"lv_t|{lid}" in fixed_misc: lv["title_en"] = fixed_misc[f"lv_t|{lid}"]
        if f"lv_i|{lid}" in fixed_misc: lv["intro_en"] = fixed_misc[f"lv_i|{lid}"]
        for ui, u in enumerate(lv.get("units") or []):
            if f"lv_u|{lid}|{ui}" in fixed_misc: u["t_en"] = fixed_misc[f"lv_u|{lid}|{ui}"]

        for st in lv["stories"]:
            sid = st["id"]
            if f"st_t|{sid}" in fixed_misc: st["title_en"] = fixed_misc[f"st_t|{sid}"]
            if f"st_f|{sid}" in fixed_misc: st["form_en"] = fixed_misc[f"st_f|{sid}"]
            if f"st_o|{sid}" in fixed_misc: st["open_en"] = fixed_misc[f"st_o|{sid}"]

            for si, se in enumerate(st.get("sentences") or []):
                if f"{sid}|{si}" in fixed_sents:
                    se["en"] = fixed_sents[f"{sid}|{si}"]
                for tk in se.get("tokens") or []:
                    if tk.get("gloss"):
                        gk = f"{lang}|{tk.get('lemma') or tk.get('t')}|{tk['gloss']}"
                        if gk in fixed_gloss:
                            tk["gloss_en"] = fixed_gloss[gk]

            for v in st.get("vocab") or []:
                vk = f"{lang}|{v.get('w','')}|{v.get('el','')}"
                if vk in fixed_vocab:
                    v["en"] = fixed_vocab[vk]
                wkey = (v.get("w", ""), sid)
                if wkey not in seen_w:
                    seen_w.add(wkey)
                    bilingual_words.append([v.get("w", ""), v.get("py", ""), v.get("el", ""), v.get("en", ""), sid])

            for qi, q in enumerate(st.get("questions") or []):
                if f"st_q|{sid}|{qi}" in fixed_misc: q["q_en"] = fixed_misc[f"st_q|{sid}|{qi}"]
            for gi, g in enumerate(st.get("grammar") or []):
                if f"st_gp|{sid}|{gi}" in fixed_misc: g["p_en"] = fixed_misc[f"st_gp|{sid}|{gi}"]
                if f"st_ge|{sid}|{gi}" in fixed_misc: g["en"] = fixed_misc[f"st_ge|{sid}|{gi}"]

            ex = st.get("exercise") or {}
            if f"ex_t|{sid}" in fixed_misc: ex["t_en"] = fixed_misc[f"ex_t|{sid}"]
            if f"ex_i|{sid}" in fixed_misc: ex["i_en"] = fixed_misc[f"ex_i|{sid}"]

        p.write_text(json.dumps(lv, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    WORDS_PATH.write_text(json.dumps(bilingual_words, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    # Final verification count
    tot_s = ok_s = tot_g = ok_g = tot_v = ok_v = 0
    for p, lv in loaded.items():
        for st in lv["stories"]:
            for se in st.get("sentences") or []:
                tot_s += 1
                if not has_greek(se.get("en", "")): ok_s += 1
                for tk in se.get("tokens") or []:
                    if tk.get("gloss"):
                        tot_g += 1
                        if not has_greek(tk.get("gloss_en", "")): ok_g += 1
            for v in st.get("vocab") or []:
                tot_v += 1
                if not has_greek(v.get("en", "")): ok_v += 1
    print(f"FINAL PURITY -> Sentences: {ok_s}/{tot_s} ({100*ok_s/tot_s:.2f}%), Glosses: {ok_g}/{tot_g} ({100*ok_g/tot_g:.2f}%), Vocab: {ok_v}/{tot_v} ({100*ok_v/tot_v:.2f}%)")

if __name__ == "__main__":
    main()
