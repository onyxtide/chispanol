#!/usr/bin/env python3
"""
Comprehensive linguistic, grammatical, and typographic cleanup across all 4 languages
(Greek, English, Spanish, Chinese + Pinyin) for Chispañol's 726 stories, catalog,
index-726, front-stories, and dictionary shards.
"""
import glob
import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GREEK_RE = re.compile(r"[\u0370-\u03ff\u1f00-\u1fff]")
HANZI_RE = re.compile(r"[\u3400-\u9fff]")

META_EL_MAP = {
    "Juicio de vecinos": "Δίκη της γειτονιάς",
    "Podcast": "Πόντκαστ",
    "Αφηγείται Abuela": "Αφηγείται η γιαγιά",
    "Αφηγείται Adela": "Αφηγείται η Αντέλα",
    "Αφηγείται Alma": "Αφηγείται η Άλμα",
    "Αφηγείται Aurelio": "Αφηγείται ο Αουρέλιο",
    "Αφηγείται Ausencio": "Αφηγείται ο Αουσένθιο",
    "Αφηγείται Benita": "Αφηγείται η Μπενίτα",
    "Αφηγείται Brais": "Αφηγείται ο Μπράις",
    "Αφηγείται Carmela": "Αφηγείται η Καρμέλα",
    "Αφηγείται Casilda": "Αφηγείται η Κασίλδα",
    "Αφηγείται casilda": "Αφηγείται η Κασίλδα",
    "Αφηγείται Chiara": "Αφηγείται η Κιάρα",
    "Αφηγείται Clara": "Αφηγείται η Κλάρα",
    "Αφηγείται Crisanto": "Αφηγείται ο Κρισάντο",
    "Αφηγείται Delfina": "Αφηγείται η Δελφίνα",
    "Αφηγείται Elena": "Αφηγείται η Ελένα",
    "Αφηγείται Elisa": "Αφηγείται η Ελίσα",
    "Αφηγείται Eliseo": "Αφηγείται ο Ελισέο",
    "Αφηγείται Emeterio": "Αφηγείται ο Εμετέριο",
    "Αφηγείται Eutimio": "Αφηγείται ο Εουτίμιο",
    "Αφηγείται Fulgencio": "Αφηγείται ο Φουλχένθιο",
    "Αφηγείται Inés": "Αφηγείται η Ινές",
    "Αφηγείται Irene": "Αφηγείται η Ιρένε",
    "Αφηγείται Jonas": "Αφηγείται ο Γιόνας",
    "Αφηγείται Leonor": "Αφηγείται η Λεονόρ",
    "Αφηγείται Locutora": "Αφηγείται εκφωνήτρια",
    "Αφηγείται locutora": "Αφηγείται εκφωνήτρια",
    "Αφηγείται locutor": "Αφηγείται εκφωνητής",
    "Αφηγείται Lucía": "Αφηγείται η Λουθία",
    "Αφηγείται Manolo": "Αφηγείται ο Μανόλο",
    "Αφηγείται Martín": "Αφηγείται ο Μαρτίν",
    "Αφηγείται Maruxa": "Αφηγείται η Μαρούσα",
    "Αφηγείται Mateo": "Αφηγείται ο Ματέο",
    "Αφηγείται Matías": "Αφηγείται ο Ματίας",
    "Αφηγείται Nikos": "Αφηγείται ο Νίκος",
    "Αφηγείται nikos": "Αφηγείται ο Νίκος",
    "Αφηγείται Pablo": "Αφηγείται ο Πάμπλο",
    "Αφηγείται Práxedes": "Αφηγείται η δόνια Πράξεδες",
    "Αφηγείται Quintina": "Αφηγείται η Κιντίνα",
    "Αφηγείται Remedios": "Αφηγείται η Ρεμέδιος",
    "Αφηγείται Remigia": "Αφηγείται η Ρεμίχια",
    "Αφηγείται Rodolfo": "Αφηγείται ο Ροδόλφο",
    "Αφηγείται Romero": "Αφηγείται ο Ρομέρο",
    "Αφηγείται Sanz": "Αφηγείται ο Σανθ",
    "Αφηγείται Sextina": "Αφηγείται η Σεξτίνα",
    "Αφηγείται Señora": "Αφηγείται η κυρία",
    "Αφηγείται Sol": "Αφηγείται η Σολ",
    "Αφηγείται Teresa": "Αφηγείται η Τερέσα",
    "Αφηγείται Trini": "Αφηγείται η Τρίνι",
    "Αφηγείται Tulio": "Αφηγείται ο Τούλιο",
    "Αφηγείται Violeta": "Αφηγείται η Βιολέτα",
    "Αφηγείται Yanet": "Αφηγείται η Γιανέτ",
    "Αφηγείται Zulema": "Αφηγείται η Ζουλέμα",
    "Αφηγείται aplicación": "Αφηγείται η εφαρμογή",
    "Αφηγείται el señor": "Αφηγείται ο κύριος",
    "Αφηγείται señor": "Αφηγείται ο κύριος",
    "Αφηγείται lingüista": "Αφηγείται ο γλωσσολόγος",
    "Αφηγείται magistrada": "Αφηγείται η δικαστής",
    "Αφηγείται médica": "Αφηγείται η γιατρός",
    "Αφηγείται palabra": "Αφηγείται η λέξη",
    "Αφηγείται presentador": "Αφηγείται ο παρουσιαστής",
    "Αφηγείται registrador": "Αφηγείται ο υπάλληλος του Μητρώου",
    "Αφηγείται sereno": "Αφηγείται ο νυχτοφύλακας",
    "Αφηγείται sor Teresa": "Αφηγείται η αδελφή Τερέσα",
    "Αφηγείται taxista": "Αφηγείται ο ταξιτζής",
    # Chinese narrators
    "Αφηγείται 主持人": "Αφηγείται ο παρουσιαστής",
    "Αφηγείται 九号教授": "Αφηγείται η καθηγήτρια του εννιά",
    "Αφηγείται 八哥": "Αφηγείται η μάινα",
    "Αφηγείται 列车员": "Αφηγείται ο υπάλληλος του τρένου",
    "Αφηγείται 刘奶奶": "Αφηγείται η γιαγιά Λιου",
    "Αφηγείται 匿名": "Ανώνυμη αφήγηση",
    "Αφηγείται 吴秘书": "Αφηγείται ο γραμματέας Γου",
    "Αφηγείται 周阿姨": "Αφηγείται η θεία Τζόου",
    "Αφηγείται 女医生": "Αφηγείται η γιατρός",
    "Αφηγείται 导游": "Αφηγείται η ξεναγός",
    "Αφηγείται 小伍": "Αφηγείται ο Σιάο Γου",
    "Αφηγείται 小米": "Αφηγείται η Σιάο Μι",
    "Αφηγείται 广播": "Ραδιοφωνική εκπομπή",
    "Αφηγείται 李先生": "Αφηγείται ο κύριος Λι",
    "Αφηγείται 李奶奶": "Αφηγείται η γιαγιά Λι",
    "Αφηγείται 沈先生": "Αφηγείται ο κύριος Σεν",
    "Αφηγείται 罗师傅": "Αφηγείται ο μαστρο-Λουό",
    "Αφηγείται 老人": "Αφηγείται ο γέροντας",
    "Αφηγείται 聂先生": "Αφηγείται ο κύριος Νιε",
    "Αφηγείται 胡老板": "Αφηγείται ο κύριος Χου",
    "Αφηγείται 范导": "Αφηγείται ο σκηνοθέτης Φαν",
    "Αφηγείται 裴经理": "Αφηγείται η διευθύντρια Πέι",
    "Αφηγείται 解说": "Αφηγείται ο σχολιαστής",
    "Αφηγείται 说书人": "Αφηγείται ο παραμυθάς",
    "Αφηγείται 赵主任": "Αφηγείται ο διευθυντής Τζάο",
    "Αφηγείται 郑警官": "Αφηγείται ο αστυνόμος Τζενγκ",
    "Αφηγείται 陈博士": "Αφηγείται ο δόκτωρ Τσεν",
    "Αφηγείται 陈雨": "Αφηγείται η Τσεν Γιου",
    "Αφηγείται 霍姐": "Αφηγείται η κυρία Χουό",
    "Αφηγείται 马师傅": "Αφηγείται ο μαστρο-Μα",
    "Αφηγείται 鲁师傅": "Αφηγείται ο μαστρο-Λου",
}

META_EN_MAP = {
    "Narrated by Abuela": "Narrated by Grandmother",
    "Narrated by Locutora": "Narrated by a radio announcer",
    "Narrated by locutora": "Narrated by a radio announcer",
    "Narrated by locutor": "Narrated by a radio announcer",
    "Narrated by Señora": "Narrated by the lady",
    "Narrated by aplicación": "Narrated by the app",
    "Narrated by casilda": "Narrated by Casilda",
    "Narrated by el señor": "Narrated by the gentleman",
    "Narrated by señor": "Narrated by the gentleman",
    "Narrated by lingüista": "Narrated by the linguist",
    "Narrated by magistrada": "Narrated by the judge",
    "Narrated by médica": "Narrated by the doctor",
    "Narrated by nikos": "Narrated by Nikos",
    "Narrated by palabra": "Narrated by the word",
    "Narrated by presentador": "Narrated by the presenter",
    "Narrated by registrador": "Narrated by the registrar",
    "Narrated by sereno": "Narrated by the night watchman",
    "Narrated by sor Teresa": "Narrated by Sister Teresa",
    "Narrated by taxista": "Narrated by the taxi driver",
    "Narrated by Host": "Narrated by the host",
    "Narrated by Myna Bird": "Narrated by the myna bird",
    "Narrated by Train Attendant": "Narrated by the train attendant",
    "Narrated by Anonymous": "Anonymous narrator",
    "Narrated by Doctor": "Narrated by the doctor",
    "Narrated by Tour Guide": "Narrated by the tour guide",
    "Narrated by Broadcast": "Radio broadcast",
    "Narrated by Old Man": "Narrated by an old voice",
    "Narrated by Commentator": "Narrated by the commentator",
    "Narrated by Storyteller": "Narrated by the storyteller",
}

MISSING_EN_SENTENCES = {
    ("h8-18", 23): "And most unexpected of all: this time there was no full stop.",
    ("h8-40", 21): "She thought for a moment and added: “Maybe I forgot to close the door.”",
    ("h8-40", 22): "Outside, the sharp whistle sounded; the voting was beginning.",
    ("h9-15", 1): "Official: noun. Our alley has thirty-seven in total, and one ordinary citizen.",
    ("h9-15", 5): "And so the following list came to be.",
}

GRAMMAR_EN_FIXES = {
    ("a2-13", 1): "all of them, with pronoun: hay que probarlas todas = we have to try them all.",
    ("a2-14", 1): "the moment that: al salir = upon leaving.",
    ("a2-30", 0): "for the future: cuando lleguemos = when we arrive.",
}

FORM_EL_FIXES = {
    "b1-09": "Θρύλος και νύχτα",
    "b1-10": "Δίκη της γειτονιάς",
    "c2-06": "Πόντκαστ",
}

TITLE_EN_FIXES = {
    "b1-34": "What Aches in Your Molars",
    "c2-50": "Five Cents",
    "c2-51": "The Ruling",
}

BLURB_EN_FIXES = {
    "h6": "An insurance investigator looks for a missing man who left everything in perfect order, and is not happy when he is found.",
    "h7": "Nineteen film cans from 1987, a movie without an ending, and an entire courtyard that decides to film it.",
    "h9": "An alley doesn’t fit in three lines and writes its own encyclopedia. All the entries are real; only one is fake.",
}

UNIT_EN_FIXES = {
    # (level_id, 0-based unit index): (new_title_en_or_None, new_sub_en_or_None)
    ("a2", 0): (None, "A team, a rival with a hat, nine Garcías"),
    ("b1", 0): (None, "A storm, an anonymous report, a table of suspects"),
    ("b1", 3): (None, "A swordfish on the roof, fog, empanada, a puppet workshop"),
    ("b2", 1): (None, "A merchant’s emails, dripping paintings, in praise of a fly"),
    ("c2", 4): ("Five cents", None),
    ("h4", 0): (None, "A radio job and an empty seat"),
    ("h4", 5): ("The last run", None),
    ("h6", 1): (None, "Two erhus, a lottery ticket, a princess’s earring"),
    ("h6", 2): (None, "A report with charts, a medal, the night of the storm"),
    ("h7", 3): ("Eleven lunchboxes", "Snowball fight, eleven essays, a confession, a thirty-day menu"),
    ("h8", 3): (None, "Forty years of bickering, a stele under the floor, the battle over chives, five butterflies"),
    ("h8", 4): (None, "Democracy for a day, seven drafts, a rope, thirty-six speeches"),
}


def clean_en_prose(s: str) -> str:
    if not s:
        return s
    # Replace guillemets in English prose with English typographic quotes
    s = s.replace("«", "“").replace("»", "”")
    # Fix non-English comma after ? or ! before closing quote: ?”, / !”, / ?", / !",
    s = re.sub(r'([?!])([”"])\s*,(?=\s+[A-Za-z])', r"\1\2", s)
    # Remove accidental whitespace before comma/semicolon/colon/question/exclamation (not ellipsis)
    s = re.sub(r"[\s\u00a0]+([,;:!?])", r"\1", s)
    s = re.sub(r"(?<!\.)[\s\u00a0]+\.(?!\.)", ".", s)
    # Collapse double spaces (preserve non-breaking spaces if intentional)
    s = re.sub(r" {2,}", " ", s)
    return s.strip()


def norm_el_lookup(s: str) -> str:
    s = (s or "").strip()
    s = s.replace("το δρόμο", "τον δρόμο").replace("«", '"').replace("»", '"').replace("“", '"').replace("”", '"')
    s = re.sub(r"\s+", " ", s)
    return s


def norm_orig_lookup(s: str) -> str:
    return re.sub(r'[/\s.,!?;:¡¿«»"\'“”‘’。，！？、：；…()\[\]]+', "", (s or "").lower())


MANUAL_EX_PROMPT_EN = {
    "Είχε άλλο ένα σημείωμα, με ασημένια γράμματα: «Μπράβο.": "There was another note, in silver lettering: “Very good.”",
    "Είχε άλλο ένα σημείωμα, με ασημένια γράμματα: «Μπράβο.»": "There was another note, in silver lettering: “Very good.”",
    "«Πρέπει να ενημερώσουμε και να εκσυγχρονίσουμε το στούντιο, να τροποποιήσουμε ό,τι χρειάζεται», ανήγγειλε.": "“We must update and modernize the studio, modify whatever is necessary,” he announced.",
    "Σε βαριές περιπτώσεις παρατηρείται ασφυξία στο πέρασμα από πόρτα που την κρατάει άλλος.": "In severe cases, suffocation occurs when passing through a door held open by someone else.",
    "Κάθε Τρίτη η ίδια νοσοκόμα τής ζεσταίνει τα χέρια πριν ψάξει τη φλέβα.": "Every Tuesday, the same nurse warms her hands before looking for the vein.",
    "Προτείνουμε, συνεπώς, ότι ίσως ήταν το πρώτο που αποκτήσαμε.": "We suggest, therefore, that perhaps it was the first thing we ever had.",
    "Όχι από ζάχαρη, γλύκα του ρυζιού: στο τουρσί είχε μπει ρυζόνερο.": "Not from sugar, it was the sweetness of rice: rice water had been added during pickling.",
    "Η μυρωδιά βγήκε από τη χαραμάδα, πήρε τον διάδρομο, κατέβηκε τις σκάλες.": "The smell slipped out through the crack of the door, went down the corridor, and descended the stairs.",
    "Ένα αγόρι σήκωσε το χέρι: «Κυρία, στους τροπικούς έχει χιόνι;»": "A boy raised his hand: “Teacher, is there snow in the tropics?”",
    "Χτες νύχτα δεν την είχα δει.": "I hadn’t seen it last night.",
    "Ρώτησα: παλιά, που δεν υπήρχε γέφυρα, πώς περνούσαν;": "I asked: back when there was no bridge, how did people cross the river?",
    "Δούλευε σαν να σκηνοθετούσε.": "He worked as if he were directing a scene.",
    "Θυμήθηκα την ηχογράφηση του κυρίου Σεν, εκείνο το χαρτί, το κλειδί του Τζάο.": "I thought of Mr. Shen’s recording, that piece of paper, Director Zhao’s key.",
}


def fix_story_exercises(s: dict) -> int:
    ex = s.get("exercise")
    if not ex:
        return 0
    changed = 0
    k = ex.get("k")

    # Fix truncated closing guillemet on a2-44 exercise item 3
    if s["id"] == "a2-44" and k == "open" and ex.get("q"):
        for item in ex["q"]:
            if item[0].endswith("«Μπράβο."):
                item[0] = item[0] + "»"
                changed += 1
            if item[1].endswith("«Muy bien."):
                item[1] = item[1] + "»"
                changed += 1

    if ex.get("i_en"):
        ni = clean_en_prose(ex["i_en"])
        if ni != ex["i_en"]:
            ex["i_en"] = ni
            changed += 1

    # Build lookup tables from the story itself
    sent_by_el = {}
    sent_by_orig = {}
    for se in s.get("sentences", []):
        en_txt = clean_en_prose(se.get("en") or "")
        if se.get("el") and en_txt:
            sent_by_el[se["el"].strip()] = en_txt
            sent_by_el[norm_el_lookup(se["el"])] = en_txt
        if se.get("text") and en_txt:
            sent_by_orig[norm_orig_lookup(se["text"])] = en_txt

    vocab_by_w = {}
    vocab_by_el = {}
    for v in s.get("vocab", []):
        if v.get("w") and v.get("en"):
            vocab_by_w[v["w"].strip()] = v["en"].strip()
        if v.get("el") and v.get("en"):
            vocab_by_el[v["el"].strip()] = v["en"].strip()

    if k == "match":
        pen = ex.get("p_en")
        if not pen or GREEK_RE.search(json.dumps(pen, ensure_ascii=False)):
            new_pen = []
            for w, el_g in ex.get("p", []):
                en_g = vocab_by_w.get(w.strip()) or vocab_by_el.get(el_g.strip())
                if not en_g:
                    raise RuntimeError(f"Unmapped match pair in {s['id']}: {w} -> {el_g}")
                new_pen.append([w, en_g])
            ex["p_en"] = new_pen
            changed += 1

    elif k == "choice":
        qen = ex.get("q_en")
        if not qen or GREEK_RE.search(json.dumps(qen, ensure_ascii=False)):
            new_qen = []
            for item in ex.get("q", []):
                prompt, opts, ans = item
                en_prompt = MANUAL_EX_PROMPT_EN.get(prompt.strip()) or sent_by_el.get(norm_el_lookup(prompt), prompt)
                en_opts = []
                for o in opts:
                    if GREEK_RE.search(o):
                        eo = vocab_by_el.get(o.strip()) or MANUAL_EX_PROMPT_EN.get(o.strip()) or sent_by_el.get(norm_el_lookup(o))
                        if not eo:
                            raise RuntimeError(f"Unmapped choice opt in {s['id']}: {o}")
                        en_opts.append(eo)
                    else:
                        en_opts.append(o)
                new_qen.append([en_prompt, en_opts, ans])
            ex["q_en"] = new_qen
            changed += 1

    elif k == "listen":
        qen = ex.get("q_en")
        if not qen or GREEK_RE.search(json.dumps(qen, ensure_ascii=False)):
            new_qen = []
            for item in ex.get("q", []):
                sn, opts, ans = item
                en_opts = []
                for o in opts:
                    if GREEK_RE.search(o):
                        eo = MANUAL_EX_PROMPT_EN.get(o.strip()) or sent_by_el.get(o.strip()) or sent_by_el.get(norm_el_lookup(o))
                        if not eo:
                            raise RuntimeError(f"Unmapped listen opt in {s['id']} s#{sn}: {o}")
                        en_opts.append(eo)
                    else:
                        en_opts.append(clean_en_prose(o))
                new_qen.append([sn, en_opts, ans])
            ex["q_en"] = new_qen
            changed += 1
        elif qen:
            for item in qen:
                item[1] = [clean_en_prose(o) for o in item[1]]

    elif k == "open":
        qen = ex.get("q_en")
        if not qen or GREEK_RE.search(json.dumps(qen, ensure_ascii=False)):
            new_qen = []
            for el_s, orig_s in ex.get("q", []):
                eo = (
                    MANUAL_EX_PROMPT_EN.get(el_s.strip())
                    or sent_by_el.get(el_s.strip())
                    or sent_by_el.get(norm_el_lookup(el_s))
                    or sent_by_orig.get(norm_orig_lookup(orig_s))
                )
                if not eo:
                    raise RuntimeError(f"Unmapped open prompt in {s['id']}: {el_s} || {orig_s}")
                new_qen.append([eo, orig_s])
            ex["q_en"] = new_qen
            changed += 1
        elif qen:
            for i, item in enumerate(qen):
                item[0] = clean_en_prose(item[0])
                if s["id"] == "a2-44" and item[1].endswith("«Muy bien."):
                    item[1] = item[1] + "»"

    elif k == "build":
        qen = ex.get("q_en")
        if not qen or GREEK_RE.search(json.dumps(qen, ensure_ascii=False)):
            new_qen = []
            for orig_s, el_s in ex.get("q", []):
                eo = (
                    MANUAL_EX_PROMPT_EN.get(el_s.strip())
                    or sent_by_el.get(el_s.strip())
                    or sent_by_el.get(norm_el_lookup(el_s))
                    or sent_by_orig.get(norm_orig_lookup(orig_s))
                )
                if not eo:
                    raise RuntimeError(f"Unmapped build prompt in {s['id']}: {orig_s} || {el_s}")
                new_qen.append([orig_s, eo])
            ex["q_en"] = new_qen
            changed += 1
        elif qen:
            for item in qen:
                item[1] = clean_en_prose(item[1])

    return changed


def clean_dict_obj(obj):
    if isinstance(obj, str):
        s = obj.replace("\u2014", ", ").replace("\u2013", "-")
        s = re.sub(r"[\s\u00a0]+,", ",", s)
        s = re.sub(r"[\s\u00a0]+;", ";", s)
        s = re.sub(r" {2,}", " ", s)
        return s.strip()
    if isinstance(obj, list):
        return [clean_dict_obj(x) for x in obj]
    if isinstance(obj, dict):
        return {k: clean_dict_obj(v) for k, v in obj.items()}
    return obj


def main():
    stats = {
        "meta_el": 0,
        "meta_en": 0,
        "missing_en": 0,
        "grammar_en": 0,
        "exercises": 0,
        "en_punct": 0,
        "forms_titles": 0,
        "units_blurbs": 0,
    }

    # 1. Process all 15 level JSONs
    levels_by_id = {}
    for path in sorted(glob.glob(os.path.join(ROOT, "public/data/levels/*.json"))):
        with open(path, "r", encoding="utf-8") as f:
            lv = json.load(f)
        lid = lv["id"]

        if lid in BLURB_EN_FIXES and lv.get("intro_en"):
            if lid == "h9":
                lv["intro_en"] = BLURB_EN_FIXES[lid]
                stats["units_blurbs"] += 1

        for ui, u in enumerate(lv.get("units", [])):
            fix = UNIT_EN_FIXES.get((lid, ui))
            if fix:
                if fix[0]:
                    u["t_en"] = fix[0]
                if fix[1]:
                    u["s_en"] = fix[1]
                stats["units_blurbs"] += 1

        for s in lv["stories"]:
            sid = s["id"]

            # Form & title fixes
            if sid in FORM_EL_FIXES:
                s["form"] = FORM_EL_FIXES[sid]
                stats["forms_titles"] += 1
            if sid in TITLE_EN_FIXES:
                s["title_en"] = TITLE_EN_FIXES[sid]
                stats["forms_titles"] += 1
            for tf in ("title_en", "form_en"):
                if s.get(tf) and ("«" in s[tf] or "»" in s[tf]):
                    s[tf] = s[tf].replace("«", "“").replace("»", "”")
                    stats["forms_titles"] += 1

            # Narrator meta (Greek)
            m = s.get("meta", "")
            if m:
                parts = m.split(" · ")
                if parts[0] in META_EL_MAP:
                    parts[0] = META_EL_MAP[parts[0]]
                    s["meta"] = " · ".join(parts)
                    stats["meta_el"] += 1

            # Narrator meta_en (English)
            me = s.get("meta_en", "")
            if me:
                parts = me.split(" · ")
                if parts[0] in META_EN_MAP:
                    parts[0] = META_EN_MAP[parts[0]]
                    s["meta_en"] = " · ".join(parts)
                    stats["meta_en"] += 1

            # Sentences
            for se in s.get("sentences", []):
                key = (sid, se["n"])
                if key in MISSING_EN_SENTENCES:
                    se["en"] = MISSING_EN_SENTENCES[key]
                    stats["missing_en"] += 1
                if se.get("en"):
                    cleaned = clean_en_prose(se["en"])
                    if cleaned != se["en"]:
                        se["en"] = cleaned
                        stats["en_punct"] += 1

            # Vocab fix for h6-35
            if sid == "h6-35":
                for v in s.get("vocab", []):
                    if v.get("w") == "浏览器" and v.get("el") == "browser":
                        v["el"] = "φυλλομετρητής (browser)"

            # Grammar
            for gi, g in enumerate(s.get("grammar", [])):
                if (sid, gi) in GRAMMAR_EN_FIXES:
                    g["en"] = GRAMMAR_EN_FIXES[(sid, gi)]
                    stats["grammar_en"] += 1

            # Comprehension questions
            for q in s.get("questions", []):
                for qf in ("q_en", "a_en"):
                    if q.get(qf):
                        cq = clean_en_prose(q[qf])
                        if cq != q[qf]:
                            q[qf] = cq
                            stats["en_punct"] += 1

            # Open prompt
            if s.get("open_en"):
                co = clean_en_prose(s["open_en"])
                if co != s["open_en"]:
                    s["open_en"] = co
                    stats["en_punct"] += 1

            # Exercises (must run AFTER sentences[].en are filled & cleaned)
            stats["exercises"] += fix_story_exercises(s)

        levels_by_id[lid] = lv
        with open(path, "w", encoding="utf-8") as f:
            json.dump(lv, f, ensure_ascii=False, separators=(",", ":"))

    # 2. Update public/data/catalog.json
    cat_path = os.path.join(ROOT, "public/data/catalog.json")
    with open(cat_path, "r", encoding="utf-8") as f:
        cat = json.load(f)
    for clv in cat.get("levels", []):
        lid = clv["id"]
        if lid in BLURB_EN_FIXES:
            clv["blurb_en"] = BLURB_EN_FIXES[lid]
            if clv.get("intro_en") and lid == "h9":
                clv["intro_en"] = BLURB_EN_FIXES[lid]
        for ui, u in enumerate(clv.get("units", [])):
            fix = UNIT_EN_FIXES.get((lid, ui))
            if fix:
                if fix[0]:
                    u[1] = fix[0]
                if fix[1]:
                    u[3] = fix[1]
    with open(cat_path, "w", encoding="utf-8") as f:
        json.dump(cat, f, ensure_ascii=False, indent=2)

    # 3. Sync public/data/index-726.json titles & forms from updated levels
    idx_path = os.path.join(ROOT, "public/data/index-726.json")
    with open(idx_path, "r", encoding="utf-8") as f:
        idx726 = json.load(f)
    for lid, rows in idx726.items():
        lv = levels_by_id.get(lid)
        if not lv:
            continue
        for i, row in enumerate(rows):
            if i < len(lv["stories"]):
                st = lv["stories"][i]
                row[0] = st["title"]
                row[1] = st["title_el"]
                row[2] = st.get("title_en") or st["title_el"]
                row[3] = st["form"]
                row[4] = st.get("form_en") or st["form"]
    with open(idx_path, "w", encoding="utf-8") as f:
        json.dump(idx726, f, ensure_ascii=False, separators=(",", ":"))

    # 4. Clean English prose inside public/data/front-stories.json and public/data/dict/meta.json
    fs_path = os.path.join(ROOT, "public/data/front-stories.json")
    if os.path.exists(fs_path):
        with open(fs_path, "r", encoding="utf-8") as f:
            fs = json.load(f)
        for sid, fobj in fs.items():
            for line in fobj.get("lines", []):
                if len(line) >= 4 and isinstance(line[3], str):
                    line[3] = clean_en_prose(line[3])
        with open(fs_path, "w", encoding="utf-8") as f:
            json.dump(fs, f, ensure_ascii=False, separators=(",", ":"))

    # 5. Clean space-before-comma artifacts in public/data/dict/front.json & /tmp/chispanol_dict_r2/dict/*.json
    dict_targets = [os.path.join(ROOT, "public/data/dict/front.json")]
    r2_dir = "/tmp/chispanol_dict_r2/dict"
    if os.path.isdir(r2_dir):
        dict_targets.extend(sorted(glob.glob(os.path.join(r2_dir, "*.json"))))

    cleaned_dicts = []
    for dp in dict_targets:
        with open(dp, "r", encoding="utf-8") as f:
            raw_before = f.read()
            d_obj = json.loads(raw_before)
        d_clean = clean_dict_obj(d_obj)
        raw_after = json.dumps(d_clean, ensure_ascii=False, separators=(",", ":"))
        if raw_after != raw_before:
            with open(dp, "w", encoding="utf-8") as f:
                f.write(raw_after)
            cleaned_dicts.append(os.path.basename(dp))

    print("Linguistic cleanup complete:", json.dumps(stats, ensure_ascii=False))
    print("Modified dictionary files:", cleaned_dicts)


if __name__ == "__main__":
    main()
