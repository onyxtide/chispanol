# Chispañol (`chispanol.com`)

**726 illustrated graded stories across 15 levels** — **Spanish (`A1`–`C2`)** & **Chinese (`HSK 1`–`9`)** — with synchronized word-by-word narration, live ElevenLabs Web Audio soundscapes, 9 interactive exercise types, bilingual **Greek & English** support, optional Firebase cloud sync, and a Capacitor native Android app.

## Features

- **15 Books · 726 Chapters:** 380 Spanish stories (A1–C2) and 346 Mandarin Chinese stories (HSK 1–9) with 726 watercolor illustrations and 25+ hours of voice narration.
- **Full Bilingual Support (`ΕΛ` / `EN`):** Instant switching across the entire UI, sentence translations, tap-on-word glosses, vocabulary, grammar notes, exercises, and global 18,800+ word dictionary search (searchable by Hanzi, Pinyin, Spanish, English, or Greek).
- **Live ElevenLabs Soundscape Mixer:** 42 curated ambient beds, acoustic Spanish & Chinese underscores, and sentence-timestamped punctual SFX layered in real time via Web Audio API with independent Ambience / Music / SFX volume sliders and instant clean-voice toggle.
- **9 Interactive Exercise Formats:** Fill-in-the-blank (`type`), word matching (`match`), multiple choice (`choice`), story ordering (`order`), audio dictation (`dict`), translation comparison (`open`), word-tile sentence builder (`build`), error spotting (`fix`), and listening comprehension (`listen`).
- **Offline & Android Ready:** Service Worker + Cache API offline downloads per level, MediaSession lock-screen controls, and a Capacitor 7 Android project (`android/`, `com.chispanol.app`).
- **Cloud Progress Sync (Optional):** Works immediately without sign-in (`localStorage`) with optional Google Sign-In via Firebase Auth & Firestore.

## Architecture

- **Frontend:** React 19 + TypeScript + Vite 7 (`src/`)
- **Media CDN:** Cloudflare R2 (`media.chispanol.com` — 726 MP3s, 726 WebPs, 42 ElevenLabs soundscapes)
- **Web Hosting & Sync:** Firebase Hosting (`chispanol-f30f1` → `chispanol.com`), Firebase Auth, Firestore (`firestore.rules`)
- **Android App:** Capacitor 7 (`android/`)

## Development

```bash
npm install
npm run dev
```

## Production Build & Android Sync

```bash
npm run build
npx cap sync android
```

To generate a debug or release Android APK/AAB:

```bash
cd android
./gradlew assembleDebug    # outputs android/app/build/outputs/apk/debug/app-debug.apk
./gradlew bundleRelease    # Play Store .aab (requires signing config)
```

## Deploy to Firebase Hosting

```bash
npx -y firebase-tools@latest deploy --only hosting --project chispanol-f30f1
```
