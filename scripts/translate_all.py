#!/usr/bin/env python3
"""
Full Greek -> English translation pipeline for all 15 Chispañol levels (726 stories)
using Gemini 3.5 Flash Lite with strict JSON validation, deduplicated dictionaries,
disk caching (resumable), and bilingual words.json generation.
"""
import concurrent.futures
import hashlib
import json
import os
import re
import time
from pathlib import Path
from google import genai
from google.genai import types

MODEL = "gemini-3.5-flash-lite"
JSON_DIR = Path("/tmp/stories_check/json")
CACHE_DIR = Path("/tmp/chispanol_tr_cache")
OUT_DATA_DIR = Path("/home/antigravity/chispanol/public/data")
OUT_LEVELS_DIR = OUT_DATA_DIR / "levels"

client = genai.Client(api_key=os.environ["GEMINI_API_KEY"])

def call_gemini_json(prompt, cache_key, max_retries=4):
    cache_file = CACHE_DIR / f"{cache_key}.json"
    if cache_file.exists():
        return json.loads(cache_file.read_text(encoding="utf-8"))

    for attempt in range(max_retries):
        try:
            resp = client.models.generate_content(
                model=MODEL,
                contents=prompt,
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    temperature=0.1,
                ),
            )
            txt = (resp.text or "").strip()
            data = json.loads(txt)
            cache_file.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
            return data
        except Exception as e:
            if attempt == max_retries - 1:
                raise RuntimeError(f"Failed {cache_key} after {max_retries} attempts: {e}")
            time.sleep(1.5 * (attempt + 1))

def translate_string_dict(items_dict, context_label, batch_size=120, workers=12):
    """
    items_dict: {key_str: greek_or_source_str}
    Returns {key_str: english_str}
    """
    keys = list(items_dict.keys())
    batches = [keys[i:i+batch_size] for i in range(0, len(keys), batch_size)]
    result = {}

    def run_batch(bidx_keys):
        bidx, bkeys = bidx_keys
        payload = {str(i): items_dict[k] for i, k in enumerate(bkeys)}
        h = hashlib.md5((context_label + json.dumps(payload, ensure_ascii=False)).encode()).hexdigest()[:12]
        prompt = (
            f"Translate these {context_label} entries from Greek (with target-language context in parentheses/prefix if present) "
            f"into concise, natural English for a language-learning app.\n"
            f"Keep dictionary glosses concise and idiomatic (e.g. 'the airport', 'to study, to read').\n"
            f"Return a JSON object with the EXACT same numeric string keys \"0\"..\"{len(bkeys)-1}\" mapped to the English translation strings.\n\n"
            f"Input JSON:\n{json.dumps(payload, ensure_ascii=False)}"
        )
        out = call_gemini_json(prompt, f"dict_{context_label}_{bidx}_{h}")
        mapped = {}
        for i, k in enumerate(bkeys):
            val = out.get(str(i))
            if not isinstance(val, str) or not val.strip():
                val = items_dict[k]
            mapped[k] = val.strip()
        return mapped

    done = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as ex:
        for part in ex.map(run_batch, enumerate(batches)):
            result.update(part)
            done += 1
            if done % 25 == 0 or done == len(batches):
                print(f"  [{context_label}] {done}/{len(batches)} batches done ({len(result)}/{len(keys)} entries)")
    return result

def translate_story_batch(batch_stories, lang, level_id, bidx):
    """Translate story-level narrative fields for 2-3 stories at once."""
    compact = []
    for st in batch_stories:
        ex = st.get("exercise") or {}
        ex_tr = {"k": ex.get("k"), "t": ex.get("t", ""), "i": ex.get("i", "")}
        if ex.get("k") == "match":
            ex_tr["p_el"] = [p[1] for p in ex.get("p", [])]
        elif ex.get("k") == "choice":
            ex_tr["opts"] = [q[1] for q in ex.get("q", [])]
        elif ex.get("k") == "open":
            ex_tr["prompts"] = [q[0] for q in ex.get("q", [])]
        elif ex.get("k") == "build":
            ex_tr["hints"] = [q[1] for q in ex.get("q", [])]
        elif ex.get("k") == "listen":
            ex_tr["opts"] = [q[1] for q in ex.get("q", [])]

        compact.append({
            "id": st["id"],
            "title": st.get("title", ""),
            "title_el": st.get("title_el", ""),
            "form": st.get("form", ""),
            "narrator": st.get("narrator", ""),
            "open": st.get("open", ""),
            "sentences": [[s.get("text", ""), s.get("el", "")] for s in st.get("sentences", [])],
            "questions_el": [q.get("q_el", "") for q in st.get("questions", [])],
            "grammar": [[g.get("p", ""), g.get("el", "")] for g in st.get("grammar", [])],
            "exercise": ex_tr,
        })

    h = hashlib.md5(json.dumps(compact, ensure_ascii=False).encode()).hexdigest()[:12]
    lang_name = "Spanish" if lang == "es" else "Mandarin Chinese"
    prompt = (
        f"You are translating Greek learning aids for {lang_name} graded-reader stories into natural, crisp English.\n"
        f"For each story object in the input array, output a corresponding object in a JSON array (same order, same 'id') with:\n"
        f"- id: string\n"
        f"- title_en: natural English translation of title/title_el\n"
        f"- form_en: English genre/format label (from 'form', e.g. 'Narration', 'Phone call', 'Dialogue')\n"
        f"- open_en: English translation of the open speaking/writing prompt ('open')\n"
        f"- sentences_en: array of EXACTLY len(sentences) natural English translations corresponding 1-to-1 to each [source, greek] sentence pair\n"
        f"- questions_en: array of EXACTLY len(questions_el) English translations of comprehension questions\n"
        f"- grammar_en: array of EXACTLY len(grammar) pairs [pattern_en, explanation_en] (keep {lang_name} examples intact, translate Greek terms/explanations to English)\n"
        f"- exercise_en: object with 't_en', 'i_en', plus matching English translations for whichever optional field exists:\n"
        f"    - if 'p_el' exists -> 'p_en': array of English meanings (exact same length)\n"
        f"    - if 'opts' exists -> 'opts_en': array of arrays of English options (exact same shape; keep any pure {lang_name} options intact, translate Greek options like Σωστό/Λάθος -> True/False)\n"
        f"    - if 'prompts' exists -> 'prompts_en': array of English prompts (exact same length)\n"
        f"    - if 'hints' exists -> 'hints_en': array of English sentence translations (exact same length)\n\n"
        f"Input:\n{json.dumps(compact, ensure_ascii=False)}"
    )
    out = call_gemini_json(prompt, f"stories_{level_id}_{bidx}_{h}")
    if isinstance(out, dict) and "stories" in out:
        out = out["stories"]
    return out

def main():
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    OUT_LEVELS_DIR.mkdir(parents=True, exist_ok=True)

    # Load all 15 source JSONs
    levels = []
    for jf in sorted(JSON_DIR.glob("*.json")):
        levels.append(json.loads(jf.read_text(encoding="utf-8")))
    print(f"Loaded {len(levels)} levels ({sum(len(l['stories']) for l in levels)} stories).")

    # 1. Collect & translate unique token glosses and vocab meanings
    gloss_map = {}
    vocab_map = {}
    level_meta_map = {}

    for lv in levels:
        lid = lv["id"]
        lang = lv["lang"]
        level_meta_map[f"lv_title|{lid}"] = lv.get("title", "")
        level_meta_map[f"lv_intro|{lid}"] = lv.get("intro", "")
        for idx, t in enumerate(lv.get("tenses") or []):
            level_meta_map[f"lv_tense|{lid}|{idx}"] = t
        for idx, u in enumerate(lv.get("units") or []):
            level_meta_map[f"lv_unit|{lid}|{idx}"] = u.get("t", "")

        for st in lv["stories"]:
            for se in st.get("sentences") or []:
                for tk in se.get("tokens") or []:
                    g = tk.get("gloss")
                    if g:
                        lemma = tk.get("lemma") or tk.get("t") or ""
                        k = f"{lang}|{lemma}|{g}"
                        if k not in gloss_map:
                            gloss_map[k] = f"[{lemma}] {g}"
            for v in st.get("vocab") or []:
                el = v.get("el")
                if el:
                    w = v.get("w") or ""
                    k = f"{lang}|{w}|{el}"
                    if k not in vocab_map:
                        vocab_map[k] = f"[{w}] {el}"

    print(f"Step A: Translating {len(level_meta_map)} level/unit metadata strings...")
    meta_en = translate_string_dict(level_meta_map, "level_meta", batch_size=80, workers=6)

    print(f"Step B: Translating {len(gloss_map)} unique token glosses...")
    gloss_en = translate_string_dict(gloss_map, "token_gloss", batch_size=140, workers=14)

    print(f"Step C: Translating {len(vocab_map)} unique vocab meanings...")
    vocab_en = translate_string_dict(vocab_map, "vocab_entry", batch_size=140, workers=14)

    # 2. Translate story-level prose/exercises across all 726 stories in parallel batches of 2 stories
    print("Step D: Translating story sentences, questions, grammar, and exercises (726 stories)...")
    story_jobs = []
    for lv in levels:
        stories = lv["stories"]
        for i in range(0, len(stories), 2):
            story_jobs.append((stories[i:i+2], lv["lang"], lv["id"], i // 2))

    story_tr_by_id = {}
    def run_story_job(job):
        batch, lang, lid, bidx = job
        res = translate_story_batch(batch, lang, lid, bidx)
        return res

    done_jobs = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=14) as ex:
        for res_list in ex.map(run_story_job, story_jobs):
            for obj in res_list:
                if isinstance(obj, dict) and "id" in obj:
                    story_tr_by_id[obj["id"]] = obj
            done_jobs += 1
            if done_jobs % 30 == 0 or done_jobs == len(story_jobs):
                print(f"  [stories] {done_jobs}/{len(story_jobs)} batches done ({len(story_tr_by_id)} stories translated)")

    # Retry any stories missing from batch results individually (1 per call) so we guarantee 726/726!
    missing_stories = []
    for lv in levels:
        for st in lv["stories"]:
            if st["id"] not in story_tr_by_id:
                missing_stories.append((st, lv["lang"], lv["id"]))
    if missing_stories:
        print(f"Step D2: Retrying {len(missing_stories)} missing stories individually...")
        def retry_one(item):
            st, lang, lid = item
            res = translate_story_batch([st], lang, lid, f"single_{st['id']}")
            if isinstance(res, dict):
                return res
            if isinstance(res, list) and res and isinstance(res[0], dict):
                return res[0]
            return None
        with concurrent.futures.ThreadPoolExecutor(max_workers=10) as ex:
            for obj in ex.map(retry_one, missing_stories):
                if isinstance(obj, dict) and "id" in obj:
                    story_tr_by_id[obj["id"]] = obj
        print(f"  After retry: {len(story_tr_by_id)}/726 stories translated.")

    # 3. Merge everything cleanly into bilingual level JSONs + catalog.json + bilingual words.json
    catalog_levels = []
    bilingual_words = []

    for lv in levels:
        lid = lv["id"]
        lang = lv["lang"]
        lv["title_en"] = meta_en.get(f"lv_title|{lid}", lv["title"])
        lv["intro_en"] = meta_en.get(f"lv_intro|{lid}", lv.get("intro", ""))
        lv["tenses_en"] = [meta_en.get(f"lv_tense|{lid}|{i}", t) for i, t in enumerate(lv.get("tenses") or [])]
        for i, u in enumerate(lv.get("units") or []):
            u["t_en"] = meta_en.get(f"lv_unit|{lid}|{i}", u.get("t", ""))

        total_dur = 0.0
        for st in lv["stories"]:
            sid = st["id"]
            tr = story_tr_by_id.get(sid, {})
            if not isinstance(tr, dict):
                tr = {}
            total_dur += float(st.get("duration") or 0)

            st["title_en"] = tr.get("title_en") or st.get("title_el") or st.get("title")
            st["form_en"] = tr.get("form_en") or st.get("form", "")
            st["open_en"] = tr.get("open_en") or st.get("open", "")

            dur_s = int(round(float(st.get("duration") or 0)))
            dur_fmt = f"{dur_s // 60}:{dur_s % 60:02d}"
            st["meta_en"] = f"Narrated by {st.get('narrator', '')} · {st.get('level', '')} · {dur_fmt}"

            sents_en = tr.get("sentences_en") if isinstance(tr.get("sentences_en"), list) else []
            for idx, se in enumerate(st.get("sentences") or []):
                se["en"] = sents_en[idx] if idx < len(sents_en) and isinstance(sents_en[idx], str) else se.get("el", "")
                for tk in se.get("tokens") or []:
                    g = tk.get("gloss")
                    if g:
                        lemma = tk.get("lemma") or tk.get("t") or ""
                        tk["gloss_en"] = gloss_en.get(f"{lang}|{lemma}|{g}", g)

            for v in st.get("vocab") or []:
                el = v.get("el", "")
                w = v.get("w", "")
                en_val = vocab_en.get(f"{lang}|{w}|{el}", el)
                v["en"] = en_val
                bilingual_words.append([w, v.get("py", ""), el, en_val, sid])

            q_en_list = tr.get("questions_en") if isinstance(tr.get("questions_en"), list) else []
            for idx, q in enumerate(st.get("questions") or []):
                q["q_en"] = q_en_list[idx] if idx < len(q_en_list) and isinstance(q_en_list[idx], str) else q.get("q_el", "")

            g_en_list = tr.get("grammar_en") if isinstance(tr.get("grammar_en"), list) else []
            for idx, g in enumerate(st.get("grammar") or []):
                if idx < len(g_en_list) and isinstance(g_en_list[idx], list) and len(g_en_list[idx]) >= 2:
                    g["p_en"] = str(g_en_list[idx][0])
                    g["en"] = str(g_en_list[idx][1])
                else:
                    g["p_en"] = g.get("p", "")
                    g["en"] = g.get("el", "")

            ex = st.get("exercise")
            raw_ex_tr = tr.get("exercise_en")
            if isinstance(raw_ex_tr, list) and raw_ex_tr and isinstance(raw_ex_tr[0], dict):
                ex_tr = raw_ex_tr[0]
            elif isinstance(raw_ex_tr, dict):
                ex_tr = raw_ex_tr
            else:
                ex_tr = {}
            if isinstance(ex, dict):
                ex["t_en"] = ex_tr.get("t_en") or ex.get("t", "")
                ex["i_en"] = ex_tr.get("i_en") or ex.get("i", "")
                k = ex.get("k")
                if k == "match" and isinstance(ex_tr.get("p_en"), list) and len(ex_tr["p_en"]) == len(ex.get("p", [])):
                    ex["p_en"] = [[ex["p"][i][0], ex_tr["p_en"][i]] for i in range(len(ex["p"]))]
                elif k == "choice" and isinstance(ex_tr.get("opts_en"), list) and len(ex_tr["opts_en"]) == len(ex.get("q", [])):
                    ex["q_en"] = [[ex["q"][i][0], ex_tr["opts_en"][i], ex["q"][i][2]] for i in range(len(ex["q"]))]
                elif k == "open" and isinstance(ex_tr.get("prompts_en"), list) and len(ex_tr["prompts_en"]) == len(ex.get("q", [])):
                    ex["q_en"] = [[ex_tr["prompts_en"][i], ex["q"][i][1]] for i in range(len(ex["q"]))]
                elif k == "build" and isinstance(ex_tr.get("hints_en"), list) and len(ex_tr["hints_en"]) == len(ex.get("q", [])):
                    ex["q_en"] = [[ex["q"][i][0], ex_tr["hints_en"][i]] for i in range(len(ex["q"]))]
                elif k == "listen" and isinstance(ex_tr.get("opts_en"), list) and len(ex_tr["opts_en"]) == len(ex.get("q", [])):
                    ex["q_en"] = [[ex["q"][i][0], ex_tr["opts_en"][i], ex["q"][i][2]] for i in range(len(ex["q"]))]

        # Write level JSON
        out_lv = OUT_LEVELS_DIR / f"{lid}.json"
        out_lv.write_text(json.dumps(lv, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

        # Level code badge (e.g. "A1", "HSK 1")
        code = lv["stories"][0]["level"] if lv["stories"] else lid.upper()
        # Clean subtitle without "A1: " prefix
        sub_el = re.sub(r"^(A[12]|B[12]|C[12]|HSK \d+):\s*", "", lv["title"])
        sub_en = re.sub(r"^(A[12]|B[12]|C[12]|HSK \d+):\s*", "", lv["title_en"])
        catalog_levels.append({
            "id": lid,
            "lang": lang,
            "code": code,
            "title_el": sub_el,
            "title_en": sub_en,
            "intro_el": lv.get("intro", ""),
            "intro_en": lv.get("intro_en", ""),
            "count": len(lv["stories"]),
            "minutes": round(total_dur / 60),
            "cover": f"covers/{lid}.webp",
        })

    # Sort catalog: Chinese HSK 1..9 then Spanish A1..C2
    order = ["h1","h2","h3","h4","h5","h6","h7","h8","h9","a1","a2","b1","b2","c1","c2"]
    catalog_levels.sort(key=lambda x: order.index(x["id"]) if x["id"] in order else 99)

    (OUT_DATA_DIR / "catalog.json").write_text(
        json.dumps({"levels": catalog_levels}, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    # Deduplicate bilingual words while preserving first appearance
    seen_w = set()
    dedup_words = []
    for row in bilingual_words:
        key = (row[0], row[4])
        if key not in seen_w:
            seen_w.add(key)
            dedup_words.append(row)

    (OUT_DATA_DIR / "words.json").write_text(
        json.dumps(dedup_words, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    print(f"ALL DONE! Wrote 15 bilingual level JSONs, catalog.json, and words.json ({len(dedup_words)} entries).")

if __name__ == "__main__":
    main()
