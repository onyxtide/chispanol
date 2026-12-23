import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import type { User } from 'firebase/auth';
import type {
  BilingualWordEntry,
  CatalogLevel,
  PinyinMode,
  SavedWord,
  SoundscapeManifest,
  ThemeChoice,
  TranslationMode,
  UiLang,
  UserProgress,
} from '../types';
import { soundscapeEngine, type SoundscapeSettings } from '../audio/SoundscapeEngine';
import {
  isFirebaseConfigured,
  saveUserProgressCloud,
  signInWithGooglePopup,
  signOutUser,
  subscribeAuth,
  subscribeUserProgress,
} from '../firebase/client';

const STORAGE_PROGRESS = 'chispanol_progress_v1';
const STORAGE_PREFS = 'chispanol_prefs_v1';

interface UserPrefs {
  uiLang: UiLang;
  theme: ThemeChoice;
  textSize: 'sm' | 'md' | 'lg';
  transMode: TranslationMode;
  pinyinMode: PinyinMode;
  playbackRate: number;
  soundscape: SoundscapeSettings;
}

const DEFAULT_PREFS: UserPrefs = {
  uiLang: 'el',
  theme: 'system',
  textSize: 'md',
  transMode: 'hover',
  pinyinMode: 'all',
  playbackRate: 1.0,
  soundscape: {
    enabled: true,
    ambVol: 0.75,
    musVol: 0.65,
    sfxVol: 0.85,
  },
};

const EMPTY_PROGRESS: UserProgress = {
  readStories: [],
  completedExercises: [],
  savedWords: [],
  updatedAt: 0,
};

interface AppContextValue {
  prefs: UserPrefs;
  updatePrefs: (patch: Partial<UserPrefs>) => void;
  updateSoundscape: (patch: Partial<SoundscapeSettings>) => void;
  progress: UserProgress;
  markStoryVisited: (levelId: string, storyId: string) => void;
  toggleStoryRead: (storyId: string) => void;
  markExerciseComplete: (storyId: string) => void;
  toggleSaveWord: (word: Omit<SavedWord, 'savedAt'>) => void;
  isWordSaved: (key: string) => boolean;
  catalog: CatalogLevel[];
  soundscapes: SoundscapeManifest | null;
  words: BilingualWordEntry[] | null;
  loadWords: () => Promise<BilingualWordEntry[]>;
  user: User | null;
  firebaseReady: boolean;
  authPromptFallback: boolean;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  searchOpen: boolean;
  setSearchOpen: (v: boolean) => void;
  settingsOpen: boolean;
  setSettingsOpen: (v: boolean) => void;
  savedWordsOpen: boolean;
  setSavedWordsOpen: (v: boolean) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

function loadLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return { ...fallback, ...JSON.parse(raw) };
  } catch {
    return fallback;
  }
}

function applyColorSchemeMeta(theme: ThemeChoice) {
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute('content', theme === 'system' ? 'light dark' : theme);
  }
  try {
    if (theme === 'system') localStorage.removeItem('color-scheme');
    else localStorage.setItem('color-scheme', theme);
  } catch {}
}

function mergeProgress(local: UserProgress, cloud: UserProgress): UserProgress {
  const readSet = new Set([...(local.readStories || []), ...(cloud.readStories || [])]);
  const exSet = new Set([...(local.completedExercises || []), ...(cloud.completedExercises || [])]);
  const wordMap = new Map<string, SavedWord>();
  for (const w of [...(local.savedWords || []), ...(cloud.savedWords || [])]) {
    if (!wordMap.has(w.key) || (w.savedAt || 0) > (wordMap.get(w.key)!.savedAt || 0)) {
      wordMap.set(w.key, w);
    }
  }
  const latest = (cloud.updatedAt || 0) >= (local.updatedAt || 0) ? cloud : local;
  return {
    readStories: Array.from(readSet),
    completedExercises: Array.from(exSet),
    savedWords: Array.from(wordMap.values()).sort((a, b) => b.savedAt - a.savedAt),
    lastStoryId: latest.lastStoryId || local.lastStoryId || cloud.lastStoryId,
    lastLevelId: latest.lastLevelId || local.lastLevelId || cloud.lastLevelId,
    updatedAt: Math.max(local.updatedAt || 0, cloud.updatedAt || 0),
  };
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [prefs, setPrefs] = useState<UserPrefs>(() => {
    const p = loadLocal<UserPrefs>(STORAGE_PREFS, DEFAULT_PREFS);
    return { ...DEFAULT_PREFS, ...p, soundscape: { ...DEFAULT_PREFS.soundscape, ...(p.soundscape || {}) } };
  });

  const [progress, setProgress] = useState<UserProgress>(() =>
    loadLocal<UserProgress>(STORAGE_PROGRESS, EMPTY_PROGRESS)
  );
  const [catalog, setCatalog] = useState<CatalogLevel[]>([]);
  const [soundscapes, setSoundscapes] = useState<SoundscapeManifest | null>(null);
  const [words, setWords] = useState<BilingualWordEntry[] | null>(null);
  const wordsPromiseRef = useRef<Promise<BilingualWordEntry[]> | null>(null);

  const [user, setUser] = useState<User | null>(null);
  const [authPromptFallback, setAuthPromptFallback] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [savedWordsOpen, setSavedWordsOpen] = useState(false);

  const firebaseReady = isFirebaseConfigured();

  // Sync HTML lang, text size, color-scheme meta, and SoundscapeEngine settings
  useEffect(() => {
    document.documentElement.lang = prefs.uiLang;
    document.documentElement.dataset.textSize = prefs.textSize;
    applyColorSchemeMeta(prefs.theme);
    soundscapeEngine.setSettings(prefs.soundscape);
    try {
      localStorage.setItem(STORAGE_PREFS, JSON.stringify(prefs));
    } catch {}
  }, [prefs]);

  // Listen for cross-tab color-scheme updates (Modern Web Guidance)
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'color-scheme') {
        const val = e.newValue === 'light' || e.newValue === 'dark' ? e.newValue : 'system';
        setPrefs((prev) => (prev.theme === val ? prev : { ...prev, theme: val }));
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Global keyboard shortcut Cmd/Ctrl+K or '/' for dictionary search
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Load catalog and soundscapes manifest on boot
  useEffect(() => {
    fetch('/data/catalog.json')
      .then((r) => (r.ok ? r.json() : { levels: [] }))
      .then((d) => setCatalog(d.levels || []))
      .catch(() => {});

    fetch('/data/soundscapes.json')
      .then((r) => (r.ok ? r.json() : null))
      .then((m: SoundscapeManifest | null) => {
        setSoundscapes(m);
        soundscapeEngine.setManifest(m);
      })
      .catch(() => {});
  }, []);

  // Firebase Auth & Firestore listener
  useEffect(() => {
    let unsubCloud: (() => void) | null = null;
    const unsubAuth = subscribeAuth((u) => {
      setUser(u);
      unsubCloud?.();
      unsubCloud = null;
      if (u) {
        unsubCloud = subscribeUserProgress(u.uid, (cloud) => {
          if (cloud) {
            setProgress((local) => {
              const merged = mergeProgress(local, cloud);
              try { localStorage.setItem(STORAGE_PROGRESS, JSON.stringify(merged)); } catch {}
              return merged;
            });
          } else {
            // Seed cloud from local on first login
            setProgress((local) => {
              if (local.readStories.length || local.savedWords.length || local.completedExercises.length) {
                saveUserProgressCloud(u.uid, local);
              }
              return local;
            });
          }
        });
      }
    });
    return () => {
      unsubCloud?.();
      unsubAuth();
    };
  }, []);

  const persistProgress = useCallback(
    (updater: (prev: UserProgress) => UserProgress) => {
      setProgress((prev) => {
        const next = { ...updater(prev), updatedAt: Date.now() };
        try {
          localStorage.setItem(STORAGE_PROGRESS, JSON.stringify(next));
        } catch {}
        if (user) {
          saveUserProgressCloud(user.uid, next);
        }
        return next;
      });
    },
    [user]
  );

  const updatePrefs = useCallback((patch: Partial<UserPrefs>) => {
    setPrefs((prev) => ({ ...prev, ...patch }));
  }, []);

  const updateSoundscape = useCallback((patch: Partial<SoundscapeSettings>) => {
    setPrefs((prev) => ({ ...prev, soundscape: { ...prev.soundscape, ...patch } }));
  }, []);

  const markStoryVisited = useCallback(
    (levelId: string, storyId: string) => {
      persistProgress((prev) => ({ ...prev, lastLevelId: levelId, lastStoryId: storyId }));
    },
    [persistProgress]
  );

  const toggleStoryRead = useCallback(
    (storyId: string) => {
      persistProgress((prev) => {
        const has = prev.readStories.includes(storyId);
        return {
          ...prev,
          readStories: has
            ? prev.readStories.filter((id) => id !== storyId)
            : [...prev.readStories, storyId],
        };
      });
    },
    [persistProgress]
  );

  const markExerciseComplete = useCallback(
    (storyId: string) => {
      persistProgress((prev) => ({
        ...prev,
        readStories: prev.readStories.includes(storyId) ? prev.readStories : [...prev.readStories, storyId],
        completedExercises: prev.completedExercises.includes(storyId)
          ? prev.completedExercises
          : [...prev.completedExercises, storyId],
      }));
    },
    [persistProgress]
  );

  const toggleSaveWord = useCallback(
    (item: Omit<SavedWord, 'savedAt'>) => {
      persistProgress((prev) => {
        const exists = prev.savedWords.some((w) => w.key === item.key);
        return {
          ...prev,
          savedWords: exists
            ? prev.savedWords.filter((w) => w.key !== item.key)
            : [{ ...item, savedAt: Date.now() }, ...prev.savedWords],
        };
      });
    },
    [persistProgress]
  );

  const isWordSaved = useCallback(
    (key: string) => progress.savedWords.some((w) => w.key === key),
    [progress.savedWords]
  );

  const loadWords = useCallback(() => {
    if (words) return Promise.resolve(words);
    if (!wordsPromiseRef.current) {
      wordsPromiseRef.current = fetch('/data/words.json')
        .then((r) => (r.ok ? r.json() : []))
        .then((arr: BilingualWordEntry[]) => {
          setWords(arr);
          return arr;
        })
        .catch(() => {
          wordsPromiseRef.current = null;
          return [];
        });
    }
    return wordsPromiseRef.current;
  }, [words]);

  const signIn = useCallback(async () => {
    setAuthPromptFallback(false);
    const res = await signInWithGooglePopup();
    if (res.needsStandaloneWindow) {
      setAuthPromptFallback(true);
    }
  }, []);

  const signOut = useCallback(async () => {
    await signOutUser();
  }, []);

  return (
    <AppContext.Provider
      value={{
        prefs,
        updatePrefs,
        updateSoundscape,
        progress,
        markStoryVisited,
        toggleStoryRead,
        markExerciseComplete,
        toggleSaveWord,
        isWordSaved,
        catalog,
        soundscapes,
        words,
        loadWords,
        user,
        firebaseReady,
        authPromptFallback,
        signIn,
        signOut,
        searchOpen,
        setSearchOpen,
        settingsOpen,
        setSettingsOpen,
        savedWordsOpen,
        setSavedWordsOpen,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
