import { dictShardUrl } from '../config';
import type { CharCardEntry, DictMeta, WordCardEntry } from '../types';

export interface LoadedDictState {
  meta: DictMeta | null;
  words: Record<string, WordCardEntry>;
  chars: Record<string, CharCardEntry>;
}

const state: LoadedDictState = {
  meta: null,
  words: {},
  chars: {},
};

const promises = new Map<string, Promise<void>>();
let listeners: Array<() => void> = [];

function notify() {
  for (const fn of listeners) fn();
}

export function subscribeDict(fn: () => void): () => void {
  listeners.push(fn);
  return () => {
    listeners = listeners.filter((x) => x !== fn);
  };
}

export function getDictMeta(): DictMeta | null {
  return state.meta;
}

export function getWordCard(key: string): WordCardEntry | undefined {
  if (state.words[key]) return state.words[key];
  // Fallback lookup by lowercased Spanish key or without variant suffix
  const base = key.split('|')[0];
  if (state.words[base]) return state.words[base];
  if (key.startsWith('es:')) {
    const low = `es:${base.slice(3).toLowerCase()}`;
    if (state.words[low]) return state.words[low];
  }
  return undefined;
}

export function getCharCard(ch: string): CharCardEntry | undefined {
  return state.chars[ch];
}

export function hasAnyFrontWords(): boolean {
  return Object.keys(state.words).length > 0;
}

export function loadMetaAndFront(): Promise<void> {
  if (promises.has('front')) return promises.get('front')!;
  const p = (async () => {
    try {
      const [metaRes, frontRes] = await Promise.all([
        fetch('/data/dict/meta.json'),
        fetch('/data/dict/front.json'),
      ]);
      if (metaRes.ok) {
        state.meta = (await metaRes.json()) as DictMeta;
      }
      if (frontRes.ok) {
        const front = (await frontRes.json()) as {
          words?: Record<string, WordCardEntry>;
          chars?: Record<string, CharCardEntry>;
        };
        // Curated entries stay authoritative over full-shard duplicates
        state.words = { ...state.words, ...(front.words || {}) };
        state.chars = { ...state.chars, ...(front.chars || {}) };
      }
      notify();
    } catch {
      promises.delete('front');
    }
  })();
  promises.set('front', p);
  return p;
}

export function loadLanguageDict(lang: 'es' | 'zh'): Promise<void> {
  const key = `lang:${lang}`;
  if (promises.has(key)) return promises.get(key)!;
  const p = (async () => {
    try {
      await loadMetaAndFront();
      const wRes = await fetch(dictShardUrl(`words-${lang}.json`));
      if (wRes.ok) {
        const map = (await wRes.json()) as Record<string, WordCardEntry>;
        // Merge curated front entries on top so hand-written notes win
        const curatedBackup: Record<string, WordCardEntry> = {};
        for (const [k, v] of Object.entries(state.words)) {
          if (k.startsWith(`${lang}:`)) curatedBackup[k] = v;
        }
        state.words = { ...state.words, ...map, ...curatedBackup };
        notify();
      }
      if (lang === 'zh') {
        const charLoads = [0, 1, 2, 3].map(async (i) => {
          const r = await fetch(dictShardUrl(`chars-zh-${i}.json`));
          if (r.ok) {
            const shard = (await r.json()) as Record<string, CharCardEntry>;
            const curChars = { ...state.chars };
            for (const [ck, cv] of Object.entries(shard)) {
              if (!curChars[ck]) curChars[ck] = cv;
            }
            state.chars = curChars;
          }
        });
        await Promise.all(charLoads);
        notify();
      }
    } catch {
      promises.delete(key);
    }
  })();
  promises.set(key, p);
  return p;
}

export async function prefetchDictForOffline(lang: 'es' | 'zh'): Promise<void> {
  if (!('caches' in window)) return;
  const cache = await caches.open('chispanol-offline-v3');
  const urls = [
    '/data/dict/meta.json',
    '/data/dict/front.json',
    dictShardUrl(`words-${lang}.json`),
  ];
  if (lang === 'zh') {
    for (let i = 0; i < 4; i++) urls.push(dictShardUrl(`chars-zh-${i}.json`));
  }
  await Promise.all(urls.map((u) => cache.add(u).catch(() => {})));
}
