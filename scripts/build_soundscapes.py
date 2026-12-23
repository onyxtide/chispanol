#!/usr/bin/env python3
"""
Generate the curated ElevenLabs Live Soundscape Library (ambient beds, acoustic musical themes,
and punctual SFX) and produce timestamped cue sheets for all 726 stories.
"""
import concurrent.futures
import json
import os
import re
import time
import urllib.request
from pathlib import Path

API_KEY = os.environ["ELEVENLABS_API_KEY"]
OUT_DIR = Path("/tmp/chispanol_media/soundscapes")
JSON_DIR = Path("/tmp/stories_check/json")
REPO_DATA_DIR = Path("/home/antigravity/chispanol/public/data")

# 14 Ambient Beds (14s gentle seamless beds), 8 Musical Themes (16s subtle acoustic beds), 20 Punctual SFX (2-2.5s)
ASSETS = [
    # --- Ambient Beds ---
    ("amb_madrid_plaza", "amb", 14.0, "Warm sunlit Madrid plaza terrace ambience, very soft distant Spanish voices murmur, gentle footsteps on stone, light breeze, subtle non-intrusive background"),
    ("amb_beijing_hutong", "amb", 14.0, "Peaceful Beijing hutong courtyard alley ambience, gentle morning breeze through trees, distant soft birdsong, faint bicycle passing softly, calm background"),
    ("amb_cafe", "amb", 14.0, "Cozy quiet neighborhood cafe ambience, very soft distant ceramic cup clinks, gentle warm muffled chatter, soothing room tone"),
    ("amb_rain_window", "amb", 14.0, "Gentle steady rain softly pattering against a glass window from inside a cozy room, warm calm acoustic ambience"),
    ("amb_night_crickets", "amb", 14.0, "Calm warm summer evening outdoors, gentle soft crickets chirping rhythmically, quiet night breeze, peaceful atmosphere"),
    ("amb_train_cabin", "amb", 14.0, "Gentle rhythmic train rolling softly along tracks heard from inside a cozy quiet passenger carriage, soft muffled travel hum"),
    ("amb_airport_cabin", "amb", 14.0, "Soft warm muffled airplane cabin hum and gentle quiet terminal lounge murmur, relaxed travel atmosphere"),
    ("amb_seaside", "amb", 14.0, "Gentle Mediterranean sea waves softly lapping on a quiet sandy shore, light warm coastal breeze, serene"),
    ("amb_mountain_wind", "amb", 14.0, "Soft mountain breeze rustling gently through pine trees with distant quiet birdsong, open peaceful nature"),
    ("amb_library_room", "amb", 14.0, "Quiet cozy wooden library and study room tone, very subtle occasional distant paper rustle, warm academic stillness"),
    ("amb_market_street", "amb", 14.0, "Warm sunlit outdoor neighborhood market ambience, soft distant footsteps and gentle friendly bustle, no sharp noises"),
    ("amb_radio_studio", "amb", 14.0, "Subtle warm vintage analog radio static crackle and quiet wooden studio room tone, nostalgic lo-fi warmth"),
    ("amb_kitchen_home", "amb", 14.0, "Cozy home kitchen ambience, gentle soft simmering pot and faint warm domestic clinking, comforting background"),
    ("amb_festival_plaza", "amb", 14.0, "Warm distant evening town square gathering, gentle joyful crowd murmur and soft distant festive energy, smooth background"),

    # --- Acoustic Musical Underscores (subtle, slow, no drums, made for narration) ---
    ("mus_es_warm_guitar", "mus", 16.0, "Intimate solo Spanish nylon string classical guitar playing slow warm Mediterranean arpeggios, tender literary storytelling underscore, soft gentle dynamics, no percussion"),
    ("mus_es_playful_guitar", "mus", 16.0, "Lighthearted sunny Spanish acoustic guitar fingerpicking gentle waltz, charming whimsical travel story background, warm and subtle, no drums"),
    ("mus_es_accordion_waltz", "mus", 16.0, "Soft nostalgic acoustic accordion playing a slow tender warm European waltz melody, intimate street storytelling underscore, gentle and smooth"),
    ("mus_es_mystery_strings", "mus", 16.0, "Subtle pensive Spanish nylon guitar with soft warm cello sustained notes, curious literary mystery mood, delicate quiet underscore"),
    ("mus_zh_guzheng_morning", "mus", 16.0, "Delicate peaceful solo Chinese guzheng plucked strings, slow airy pentatonic morning melody, minimalist warm storytelling underscore, very gentle"),
    ("mus_zh_piano_nostalgia", "mus", 16.0, "Soft warm upright acoustic piano playing a tender slow minimalist pentatonic melody, intimate rainy afternoon nostalgia, gentle underscore"),
    ("mus_zh_dizi_evening", "mus", 16.0, "Soft contemplative Chinese bamboo flute dizi with very light plucked pipa accompaniment, warm twilight Beijing courtyard mood, gentle underscore"),
    ("mus_zh_whimsical_plucked", "mus", 16.0, "Playful light Chinese plucked pipa and soft yangqin notes, charming lighthearted neighborhood story background, airy and gentle"),

    # --- Punctual Situational SFX ---
    ("sfx_teacup", "sfx", 1.8, "Soft gentle ceramic teacup placed down on a wooden table, warm natural acoustic"),
    ("sfx_door_knock", "sfx", 2.0, "Two polite gentle knocks on a wooden apartment door, warm interior acoustic"),
    ("sfx_door_open", "sfx", 2.2, "Soft wooden apartment door opening gently with a subtle latch click"),
    ("sfx_phone_ring", "sfx", 2.5, "Warm classic telephone ringing twice softly in a cozy room"),
    ("sfx_message_chime", "sfx", 1.5, "Subtle gentle warm modern smartphone message notification chime"),
    ("sfx_cat_meow", "sfx", 1.8, "Soft friendly domestic cat meow, cute warm natural sound"),
    ("sfx_bike_bell", "sfx", 1.8, "Crisp vintage brass bicycle bell ringing twice gently on a quiet street"),
    ("sfx_page_turn", "sfx", 1.5, "Crisp gentle turning of a single paper book page, close warm studio"),
    ("sfx_pen_write", "sfx", 2.2, "Soft fountain pen writing smoothly on textured paper"),
    ("sfx_clock_chime", "sfx", 2.5, "Soft vintage wooden wall clock ticking gently with a soft chime"),
    ("sfx_footsteps_stone", "sfx", 2.5, "Short gentle footsteps walking calmly on cobblestone pavement"),
    ("sfx_radio_tune", "sfx", 2.2, "Short warm vintage analog FM radio dial tuning static sweep settling softly"),
    ("sfx_thunder_soft", "sfx", 3.0, "Soft distant low rolling thunder rumble during gentle rain"),
    ("sfx_airplane_chime", "sfx", 1.8, "Soft pleasant airplane cabin seatbelt sign chime"),
    ("sfx_train_whistle", "sfx", 2.5, "Soft distant train station departure chime and gentle air brake release"),
    ("sfx_piano_chord", "sfx", 2.5, "Warm resonant solo upright acoustic piano soft arpeggio chord"),
    ("sfx_accordion_swell", "sfx", 2.5, "Short expressive warm acoustic accordion breath and gentle chord swell"),
    ("sfx_camera_shutter", "sfx", 1.5, "Classic mechanical film camera shutter click, crisp and subtle"),
    ("sfx_applause_warm", "sfx", 2.8, "Warm small intimate room applause, friendly and gentle"),
    ("sfx_bell_shop", "sfx", 2.0, "Charming small brass shopkeeper door bell ringing softly"),
]

def get_credits():
    req = urllib.request.Request(
        "https://api.elevenlabs.io/v1/user/subscription",
        headers={"xi-api-key": API_KEY}
    )
    with urllib.request.urlopen(req, timeout=15) as r:
        d = json.loads(r.read().decode())
        return d["character_count"], d["character_limit"]

def gen_one(asset):
    aid, kind, dur, prompt = asset
    out_path = OUT_DIR / f"{aid}.mp3"
    if out_path.exists() and out_path.stat().st_size > 5000:
        return f"CACHED {aid} ({out_path.stat().st_size} B)"
    # Reuse already-generated teacup if present
    if aid == "sfx_teacup" and Path("/tmp/chispanol_media/sfx/teacup_set.mp3").exists():
        out_path.write_bytes(Path("/tmp/chispanol_media/sfx/teacup_set.mp3").read_bytes())
        return f"REUSED {aid}"

    payload = json.dumps({
        "text": prompt,
        "duration_seconds": dur,
        "prompt_influence": 0.45
    }).encode("utf-8")

    for attempt in range(3):
        try:
            req = urllib.request.Request(
                "https://api.elevenlabs.io/v1/sound-generation",
                data=payload,
                headers={
                    "xi-api-key": API_KEY,
                    "Content-Type": "application/json",
                    "Accept": "audio/mpeg",
                },
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=60) as resp:
                data = resp.read()
                out_path.write_bytes(data)
                return f"OK {aid} ({len(data)} B)"
        except Exception as e:
            if attempt == 2:
                return f"ERR {aid}: {e}"
            time.sleep(2 * (attempt + 1))

# Scene matching rules for automatic cue-sheet generation across all 726 stories
AMBIENT_RULES = [
    ("amb_rain_window", ["lluvia", "llueve", "paraguas", "tormenta", "雨", "下雨", "伞", "βροχ", "ομπρέλα"]),
    ("amb_airport_cabin", ["aeropuerto", "vuelo", "avión", "pasajero", "飞机", "机场", "航班", "αεροπλάν", "αεροδρόμ", "πτήση"]),
    ("amb_train_cabin", ["tren", "estación", "vagón", "metro", "billete", "火车", "地铁", "车站", "高铁", "τρένο", "μετρό", "βαγόν"]),
    ("amb_radio_studio", ["radio", "emisión", "micrófono", "frecuencia", "oyente", "107", "广播", "电台", "ραδιόφωνο", "εκπομπή"]),
    ("amb_seaside", ["playa", "ola", "farero", "puerto", "barco", "mar ", "el mar", "海", "海边", "船", "θάλασσα", "παραλία", "λιμάνι"]),
    ("amb_cafe", ["café", "bar ", "restaurante", "menú", "camarero", "mesa", "饭馆", "咖啡", "茶馆", "餐厅", "καφέ", "εστιατόριο", "σερβιτόρ"]),
    ("amb_kitchen_home", ["cocina", "tortilla", "paella", "receta", "mermelada", "饺子", "包子", "厨房", "做饭", "κουζίνα", "συνταγή"]),
    ("amb_festival_plaza", ["fiesta", "verbena", "procesión", "concierto", "premio", "热闹", "节日", "晚会", "γιορτή", "πανηγύρι", "συναυλία"]),
    ("amb_market_street", ["mercado", "rastro", "tienda", "escaparate", "anticuario", "商店", "超市", "市场", "αγορά", "κατάστημα", "σούπερ μάρκετ"]),
    ("amb_mountain_wind", ["montaña", "selva", "árbol", "cabra", "pueblo", "valle", "山", "公园", "树", "风", "βουνό", "χωριό", "δάσος"]),
    ("amb_night_crickets", ["noche", "madrugada", "luna", "dormir", "fantasma", "晚上", "夜晚", "月亮", "睡觉", "νύχτα", "φεγγάρι"]),
    ("amb_library_room", ["biblioteca", "libro", "archivo", "expediente", "tribunal", "examen", "clase", "图书馆", "教室", "办公室", "考试", "βιβλιοθήκη", "τάξη", "γραφείο"]),
]

SFX_SENTENCE_RULES = [
    ("sfx_thunder_soft", ["rayo", "trueno", "tormenta", "雷", "闪电", "κεραυν", "καταιγίδα"]),
    ("sfx_airplane_chime", ["avión", "vuelo", "aeropuerto", "飞机", "机场"]),
    ("sfx_train_whistle", ["tren", "estación", "火车", "地铁"]),
    ("sfx_phone_ring", ["teléfono", "llama", "llamada", "suena el", "电话", "打给", "喂"]),
    ("sfx_message_chime", ["mensaje", "móvil", "correo", "whatsapp", "手机", "微信", "短信"]),
    ("sfx_door_knock", ["llama a la puerta", "toca la puerta", "golpea", "敲门", "敲了"]),
    ("sfx_door_open", ["abre la puerta", "abro la puerta", "puerta", "开门", "门开了"]),
    ("sfx_cat_meow", ["gato", "gata", "maúlla", "猫", "小猫", "小白", "小希"]),
    ("sfx_bike_bell", ["bicicleta", "bici", "自行车", "骑车"]),
    ("sfx_piano_chord", ["piano", "toca el piano", "钢琴", "弹钢琴"]),
    ("sfx_accordion_swell", ["acordeón", "ακορντεόν"]),
    ("sfx_radio_tune", ["radio", "frecuencia", "emisión", "广播", "电台"]),
    ("sfx_teacup", ["té", "café", "taza", "vaso", "茶", "咖啡", "杯"]),
    ("sfx_clock_chime", ["reloj", "campana", "las doce", "las trece", "钟", "手表"]),
    ("sfx_camera_shutter", ["foto", "fotografía", "cámara", "照片", "拍照", "相机"]),
    ("sfx_applause_warm", ["aplauso", "aplauden", "premio", "concierto", "鼓掌", "掌声"]),
    ("sfx_bell_shop", ["tienda", "librería", "farmacia", "anticuario", "商店", "书店"]),
    ("sfx_page_turn", ["página", "cuaderno", "carta", "diario", "书", "信", "纸条", "日记"]),
    ("sfx_pen_write", ["escribe", "escribo", "firma", "nota", "写", "笔"]),
    ("sfx_footsteps_stone", ["camina", "pasos", "calle", "走路", "脚步"]),
]

def pick_music(lang, level_id, blob):
    if lang == "es":
        if "acordeón" in blob or level_id == "b1":
            return "mus_es_accordion_waltz"
        if any(w in blob for w in ["misterio", "sospechoso", "detective", "fantasma", "noche", "expediente", "secreto", "ausente"]):
            return "mus_es_mystery_strings"
        if any(w in blob for w in ["fiesta", "risa", "broma", "helado", "gato", "sombrero", "pueblo", "guerra del mus"]):
            return "mus_es_playful_guitar"
        return "mus_es_warm_guitar"
    else:
        if any(w in blob for w in ["钢琴", "雨", "老照片", "信", "回忆", "电影", "月亮"]):
            return "mus_zh_piano_nostalgia"
        if any(w in blob for w in ["胡同", "夜", "晚", "爷爷", "奶奶", "茶", "风", "书"]):
            return "mus_zh_dizi_evening"
        if any(w in blob for w in ["猫", "饺子", "包子", "笑", "游戏", "比赛", "热闹"]):
            return "mus_zh_whimsical_plucked"
        return "mus_zh_guzheng_morning"

def build_cue_sheets():
    cues = {}
    for jf in sorted(JSON_DIR.glob("*.json")):
        data = json.loads(jf.read_text(encoding="utf-8"))
        lang = data["lang"]
        lvl_id = data["id"]
        for st in data["stories"]:
            sid = st["id"]
            blob = (
                st.get("title", "") + " " +
                st.get("title_el", "") + " " +
                st.get("form", "") + " " +
                " ".join(s.get("text", "") + " " + s.get("el", "") for s in st.get("sentences", []))
            ).lower()

            # Pick ambient bed
            ambient = "amb_madrid_plaza" if lang == "es" else "amb_beijing_hutong"
            best_score = 0
            for amb_id, terms in AMBIENT_RULES:
                sc = sum(blob.count(t) for t in terms)
                if sc > best_score:
                    best_score = sc
                    ambient = amb_id

            # Pick music theme
            music = pick_music(lang, lvl_id, blob)

            # Pick up to 4 well-spaced punctual SFX aligned to sentence start timestamps
            events = []
            used_sfx = set()
            last_t = -8.0
            for se in st.get("sentences", []):
                toks = se.get("tokens") or []
                start_t = None
                for tk in toks:
                    if isinstance(tk.get("s"), (int, float)):
                        start_t = float(tk["s"])
                        break
                if start_t is None or start_t - last_t < 7.5:
                    continue
                stext = (se.get("text", "") + " " + se.get("el", "")).lower()
                for sfx_id, terms in SFX_SENTENCE_RULES:
                    if sfx_id in used_sfx:
                        continue
                    if any(t in stext for t in terms):
                        events.append({"t": round(max(0.2, start_t - 0.15), 2), "id": sfx_id, "vol": 0.42})
                        used_sfx.add(sfx_id)
                        last_t = start_t
                        break
                if len(events) >= 4:
                    break

            cues[sid] = {
                "amb": ambient,
                "ambVol": 0.16,
                "mus": music,
                "musVol": 0.14,
                "sfx": events,
            }

    REPO_DATA_DIR.mkdir(parents=True, exist_ok=True)
    manifest = {
        "assets": {aid: {"kind": kind, "dur": dur, "file": f"soundscapes/{aid}.mp3"} for aid, kind, dur, _ in ASSETS},
        "stories": cues,
    }
    out_file = REPO_DATA_DIR / "soundscapes.json"
    out_file.write_text(json.dumps(manifest, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Wrote cue sheets for {len(cues)} stories to {out_file} ({out_file.stat().st_size/1024:.1f} KB)")

def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    before, limit = get_credits()
    print(f"ElevenLabs credits before: {before}/{limit} (remaining: {limit - before})")

    # Generate with max 3 concurrent requests to stay polite to ElevenLabs rate limits
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as ex:
        for res in ex.map(gen_one, ASSETS):
            print(" ", res)

    after, limit = get_credits()
    print(f"ElevenLabs credits after: {after}/{limit} (used: {after - before}, remaining: {limit - after})")
    build_cue_sheets()

if __name__ == "__main__":
    main()
