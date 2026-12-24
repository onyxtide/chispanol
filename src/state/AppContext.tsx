import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import type { User } from 'firebase/auth';
import type {
  BilingualWordEntry,
  CatalogLevel,
  DictMeta,
  PinyinMode,
  SavedWord,
  ShowMode,
  SoundscapeManifest,
  ThemeChoice,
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
import { getDictMeta, loadMetaAndFront, subscribeDict } from '../data/dictStore';
import { localDataUrl } from '../config';

const STORAGE_PROGRESS = 'chispanol_progress_v1';
const STORAGE_PREFS = 'chispanol_prefs_v2';

export interface UserPrefs {
  uiLang: UiLang;
  theme: ThemeChoice;
  textSize: 'sm' | 'md' | 'lg';
  showMode: ShowMode;
  pinyinMode: PinyinMode;
  playbackRate: number;
  soundscape: SoundscapeSettings;
}

const DEFAULT_PREFS: UserPrefs = {
  uiLang: 'el',
  theme: 'system',
  textSize: 'md',
  showMode: 'b',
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
  dictMeta: DictMeta | null;
  dictVersion: number;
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
  isNight: boolean;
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

function getSystemDark(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function applyThemeAndLang(theme: ThemeChoice, uiLang: UiLang): boolean {
  const html = document.documentElement;
  html.lang = uiLang;
  const isDark = theme === 'dark' || (theme === 'system' && getSystemDark());
  html.classList.toggle('night', isDark);

  const meta = document.querySelector('meta[name="color-scheme"]');
  if (theme === 'system') {
    html.removeAttribute('data-theme');
    if (meta) meta.setAttribute('content', 'light dark');
    try {
      localStorage.removeItem('chis-theme');
      localStorage.removeItem('color-scheme');
    } catch {}
  } else {
    html.setAttribute('data-theme', theme);
    if (meta) meta.setAttribute('content', theme);
    try {
      localStorage.setItem('chis-theme', theme);
      localStorage.setItem('color-scheme', theme);
    } catch {}
  }
  try {
    localStorage.setItem('chis-lang', uiLang);
  } catch {}
  return isDark;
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
    let initialLang = p.uiLang;
    let initialTheme = p.theme;
    try {
      const legacyLang = localStorage.getItem('chis-lang');
      if (legacyLang === 'el' || legacyLang === 'en') initialLang = legacyLang;
      const legacyTheme = localStorage.getItem('chis-theme');
      if (legacyTheme === 'light' || legacyTheme === 'dark') initialTheme = legacyTheme;
    } catch {}
    return {
      ...DEFAULT_PREFS,
      ...p,
      uiLang: initialLang,
      theme: initialTheme,
      soundscape: { ...DEFAULT_PREFS.soundscape, ...(p.soundscape || {}) },
    };
  });

  const [isNight, setIsNight] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('night') : false
  );
  const [progress, setProgress] = useState<UserProgress>(() =>
    loadLocal<UserProgress>(STORAGE_PROGRESS, EMPTY_PROGRESS)
  );
  const [catalog, setCatalog] = useState<CatalogLevel[]>([]);
  const [dictMeta, setDictMeta] = useState<DictMeta | null>(getDictMeta());
  const [dictVersion, setDictVersion] = useState(0);
  const [soundscapes, setSoundscapes] = useState<SoundscapeManifest | null>(null);
  const [words, setWords] = useState<BilingualWordEntry[] | null>(null);
  const wordsPromiseRef = useRef<Promise<BilingualWordEntry[]> | null>(null);

  const [user, setUser] = useState<User | null>(null);
  const [authPromptFallback, setAuthPromptFallback] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [savedWordsOpen, setSavedWordsOpen] = useState(false);

  const firebaseReady = isFirebaseConfigured();

  // Sync HTML lang, textSize, night/light theme, and soundscape settings
  useEffect(() => {
    const dark = applyThemeAndLang(prefs.theme, prefs.uiLang);
    setIsNight(dark);
    document.documentElement.dataset.textSize = prefs.textSize;
    soundscapeEngine.setSettings(prefs.soundscape);
    try {
      localStorage.setItem(STORAGE_PREFS, JSON.stringify(prefs));
    } catch {}
  }, [prefs]);

  // Listen to OS color-scheme changes when on system mode
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => {
      if (prefs.theme === 'system') {
        document.documentElement.classList.toggle('night', e.matches);
        setIsNight(e.matches);
      }
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [prefs.theme]);

  // Listen for cross-tab theme updates
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'chis-theme' || e.key === 'color-scheme') {
        const val = e.newValue === 'light' || e.newValue === 'dark' ? e.newValue : 'system';
        setPrefs((prev) => (prev.theme === val ? prev : { ...prev, theme: val }));
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Global keyboard shortcut Cmd/Ctrl+K for dictionary search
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

  // Subscribe to dict store updates
  useEffect(() => {
    const unsub = subscribeDict(() => {
      setDictMeta(getDictMeta());
      setDictVersion((v) => v + 1);
    });
    loadMetaAndFront();
    return unsub;
  }, []);

  // Load catalog and soundscapes manifest
  useEffect(() => {
    fetch(localDataUrl('/data/catalog.json'), { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : { levels: [] }))
      .then((d) => setCatalog(d.levels || []))
      .catch(() => {});

    fetch(localDataUrl('/data/soundscapes.json'), { cache: 'no-cache' })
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
              try {
                localStorage.setItem(STORAGE_PROGRESS, JSON.stringify(merged));
              } catch {}
              return merged;
            });
          } else {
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
      wordsPromiseRef.current = fetch(localDataUrl('/data/words.json'), { cache: 'no-cache' })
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
        dictMeta,
        dictVersion,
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
        isNight,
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
