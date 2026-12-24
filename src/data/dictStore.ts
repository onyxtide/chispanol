import { dictShardUrl, localDataUrl } from '../config';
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

/**
 * Defensive coordinate normalizer: if any cached CharCardEntry still carries legacy
 * 256x256 Y-down coordinates (x' = x/4, y' = (900 - y)/4), convert it back to
 * Make Me a Hanzi 1024x1024 Y-up coordinates so strokes never appear upside-down or miniature.
 */
function normalizeCharEntry(entry: CharCardEntry): CharCardEntry {
  if (!entry?.s?.length) return entry;
  let maxVal = 0;
  for (const st of entry.s) {
    const nums = st[1]?.match(/-?\d+(?:\.\d+)?/g);
    if (nums) {
      for (const n of nums) {
        const v = Math.abs(Number(n));
        if (v > maxVal) maxVal = v;
      }
    }
  }
  if (maxVal === 0 || maxVal > 300) return entry;

  const fixedStrokes: [string, string, string][] = entry.s.map(([role, d, med]) => {
    let idx = 0;
    const fixedD = d.replace(/-?\d+(?:\.\d+)?/g, (m) => {
      const val = Number(m);
      const out = idx % 2 === 0 ? Math.round(val * 4) : Math.round(900 - val * 4);
      idx++;
      return String(out);
    });
    const fixedMed = (med || '').replace(/(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/g, (_, mx, my) => {
      return `${Math.round(Number(mx) * 4)} ${Math.round(900 - Number(my) * 4)}`;
    });
    return [role, fixedD, fixedMed];
  });
  return { ...entry, s: fixedStrokes };
}

function normalizeCharMap(raw: Record<string, CharCardEntry> | undefined): Record<string, CharCardEntry> {
  if (!raw) return {};
  const out: Record<string, CharCardEntry> = {};
  for (const [k, v] of Object.entries(raw)) {
    out[k] = normalizeCharEntry(v);
  }
  return out;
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
        fetch(localDataUrl('/data/dict/meta.json')),
        fetch(localDataUrl('/data/dict/front.json')),
      ]);
      if (metaRes.ok) {
        state.meta = (await metaRes.json()) as DictMeta;
      }
      if (frontRes.ok) {
        const front = (await frontRes.json()) as {
          words?: Record<string, WordCardEntry>;
          chars?: Record<string, CharCardEntry>;
        };
        state.words = { ...state.words, ...(front.words || {}) };
        state.chars = { ...state.chars, ...normalizeCharMap(front.chars) };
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
            const shard = normalizeCharMap((await r.json()) as Record<string, CharCardEntry>);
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
  const cache = await caches.open('chispanol-offline-v5');
  const urls = [
    localDataUrl('/data/dict/meta.json'),
    localDataUrl('/data/dict/front.json'),
    dictShardUrl(`words-${lang}.json`),
  ];
  if (lang === 'zh') {
    for (let i = 0; i < 4; i++) urls.push(dictShardUrl(`chars-zh-${i}.json`));
  }
  await Promise.all(urls.map((u) => cache.add(u).catch(() => {})));
}
