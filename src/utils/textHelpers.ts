import type { CSSProperties } from 'react';
import type { PaperKind, UiLang } from '../types';

export const WHO_MAP: Record<string, [string, string]> = {
  '安娜': ['Άννα', 'Anna'],
  '王星': ['Γουάνγκ Σινγκ', 'Wang Xing'],
  '李奶奶': ['Γιαγιά Λι', 'Grandma Li'],
  '刘奶奶': ['Γιαγιά Λιου', 'Grandma Liu'],
  'Señora': ['Κυρία', 'Lady'],
  'Señor': ['Κύριος', 'Gentleman'],
  'Nikos': ['Νίκος', 'Nikos'],
};

export const TENSE_LABELS: Record<string, [string, string]> = {
  P: ['παρακείμενος', 'present perfect'],
  I: ['αόριστος', 'preterite'],
  M: ['παρατατικός', 'imperfect'],
  S: ['υποτακτική', 'subjunctive'],
  F: ['μέλλοντας', 'future'],
  C: ['δυνητική', 'conditional'],
};

export const LEVEL_CODES: Record<string, string> = {
  a1: 'A1', a2: 'A2', b1: 'B1', b2: 'B2', c1: 'C1', c2: 'C2',
  h1: 'HSK 1', h2: 'HSK 2', h3: 'HSK 3', h4: 'HSK 4', h5: 'HSK 5',
  h6: 'HSK 6', h7: 'HSK 7', h8: 'HSK 8', h9: 'HSK 9',
};

export const LEVEL_CLOTH: Record<string, string> = {
  a1: '#9c5019', a2: '#a94c26', b1: '#8a2e18', b2: '#a33f2b', c1: '#64271c', c2: '#8a5f12',
  h1: '#2f7371', h2: '#266a71', h3: '#1e645e', h4: '#2a5872', h5: '#0f505b',
  h6: '#386349', h7: '#24414d', h8: '#47715f', h9: '#173b3c',
};

export const LEVEL_HEIGHT: Record<string, number> = {
  a1: 26, a2: 8, b1: 0, b2: 14, c1: 4, c2: 20,
  h1: 30, h2: 22, h3: 10, h4: 18, h5: 4, h6: 14, h7: 0, h8: 9, h9: 2,
};

const START_CLUSTERS = new Set(
  'βγ βδ βλ βρ γδ γκ γλ γν γρ δρ θλ θν θρ κβ κλ κν κρ κτ μν μπ ντ πλ πν πρ πτ σβ σγ σθ σκ σλ σμ σν σπ στ σφ σχ τζ τμ τρ τσ φθ φλ φρ φτ χθ χλ χν χρ χτ'.split(' ')
);

/** Greek soft hyphenation for justified newspaper columns */
export function hyphenateGreek(s: string, lang: UiLang): string {
  if (lang !== 'el') return s;
  return s.replace(/[Α-ΩΆ-Ώα-ωά-ώϊϋΐΰ]{7,}/g, (w) => {
    const u = w.match(/α[ιίυύ]|ε[ιίυύ]|ο[ιίυύ]|υ[ιί]|η[υύ]|[αεηιουωάέήίόύώϊϋΐΰΑΕΗΙΟΥΩΆΈΉΊΌΎΏ]|[^αεηιουωάέήίόύώϊϋΐΰΑΕΗΙΟΥΩΆΈΉΊΌΎΏ]+/g);
    if (!u) return w;
    const isVowel = (x: string) => /^[αεηιουωάέήίόύώϊϋΐΰΑΕΗΙΟΥΩΆΈΉΊΌΎΏ]/.test(x);
    let out = '';
    let done = 0;
    u.forEach((x, i) => {
      if (!isVowel(x) && i && i < u.length - 1) {
        const k = x.length < 2 || START_CLUSTERS.has(x.slice(0, 2)) ? 0 : 1;
        out += x.slice(0, k);
        done += k;
        if (done > 1 && w.length - done > 2) out += '\u00ad';
        out += x.slice(k);
        done += x.length - k;
      } else {
        out += x;
        done += x.length;
      }
    });
    return out;
  });
}

/** Straight quotes for typewriter paper */
export function typewriterQuotes(s: string): string {
  return (s || '').replace(/[“”]/g, '"').replace(/[‘’]/g, "'");
}

/** Adjust Greek guillemets to typographic double quotes in English */
export function localizeText(lang: UiLang, el: string, en: string): string {
  if (lang === 'el') return el;
  return String(en || el).includes('«') ? en.replace(/«/g, '“').replace(/»/g, '”') : en || el;
}

/** Flatten accents for forgiving search */
export function flatSearch(s: string): string {
  return (s || '')
    .replace(/’/g, "'")
    .replace(/ς/g, 'σ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/** CSS background-position for 10-column sprite sheets (.tile.sh-{id}) */
export function spriteCellStyle(levelId: string, storyNum: number, totalCount: number): CSSProperties {
  const k = Math.max(0, storyNum - 1);
  const rows = Math.ceil(totalCount / 10);
  const x = ((k % 10) / 9) * 100;
  const y = rows > 1 ? (Math.floor(k / 10) / (rows - 1)) * 100 : 0;
  return {
    backgroundPosition: `${x}% ${y}%`,
  };
}

export function paperLabel(kind: PaperKind, lang: UiLang): string {
  if (kind === 't') return lang === 'el' ? 'Δακτυλόγραφο' : 'Typescript';
  if (kind === 'n') return lang === 'el' ? 'Εφημερίδα' : 'Newspaper';
  return lang === 'el' ? 'Βιβλίο' : 'Book';
}

export function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const s = Math.floor(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function formatTodayDate(lang: UiLang): string {
  const formatted = new Intl.DateTimeFormat(lang === 'el' ? 'el-GR' : 'en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());
  return formatted.charAt(0).toLocaleUpperCase(lang) + formatted.slice(1);
}
