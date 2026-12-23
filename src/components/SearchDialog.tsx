import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, X } from 'lucide-react';
import { useApp } from '../state/AppContext';
import { getDict } from '../i18n';
import type { BilingualWordEntry } from '../types';

const LEVEL_LABELS: Record<string, string> = {
  h1: 'HSK 1', h2: 'HSK 2', h3: 'HSK 3', h4: 'HSK 4', h5: 'HSK 5',
  h6: 'HSK 6', h7: 'HSK 7', h8: 'HSK 8', h9: 'HSK 9',
  a1: 'A1', a2: 'A2', b1: 'B1', b2: 'B2', c1: 'C1', c2: 'C2',
};

export function normSearch(str: string): string {
  return (str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ς/g, 'σ')
    .replace(/[’'\s]+/g, ' ')
    .trim();
}

export function searchBilingualWords(words: BilingualWordEntry[], rawQuery: string) {
  const k = normSearch(rawQuery);
  if (!k) return [];
  const z = k.replace(/ /g, '');
  const hits: [number, BilingualWordEntry][] = [];

  for (const w of words) {
    const a = normSearch(w[0]);
    const py = normSearch(w[1]).replace(/ /g, '');
    const el = normSearch(w[2]);
    const en = normSearch(w[3]);
    let score = 0;

    if (a === k || py === z) score = 1;
    else if (a.replace(/^(el\/la|el|la|los|las|un|una) /, '') === k) score = 1;
    else if (en === k || en.replace(/^(to |the |a |an )/, '') === k) score = 2;
    else if (el.split(/[,;·] ?/).some((x) => x.replace(/^(ο|η|το|οι|τα) /, '') === k)) score = 2;
    else if (a.startsWith(k) || (z.length > 1 && py.startsWith(z))) score = 3;
    else if (en.startsWith(k) || el.startsWith(k)) score = 4;
    else if (a.includes(k) || (k.length > 2 && (en.includes(k) || el.includes(k)))) score = 5;

    if (score) hits.push([score, w]);
  }
  hits.sort((a, b) => a[0] - b[0]);
  return hits.map((h) => h[1]);
}

export const SearchDialog: React.FC = () => {
  const { prefs, searchOpen, setSearchOpen, words, loadWords } = useApp();
  const t = getDict(prefs.uiLang);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (searchOpen && !dlg.open) {
      dlg.showModal();
      setTimeout(() => inputRef.current?.focus(), 20);
      if (!words) {
        setLoading(true);
        loadWords().finally(() => setLoading(false));
      }
    } else if (!searchOpen && dlg.open) {
      dlg.close();
    }
  }, [searchOpen, words, loadWords]);

  const results = useMemo(() => {
    if (!words || !query.trim()) return [];
    return searchBilingualWords(words, query);
  }, [words, query]);

  const handleSelect = (storyId: string) => {
    const [lvl, num] = storyId.split('-');
    setSearchOpen(false);
    navigate(`/story/${lvl}/${Number(num)}`);
  };

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as any)}
      aria-labelledby="search-dialog-title"
      onClose={() => setSearchOpen(false)}
      onClick={(e) => {
        if (e.target === dialogRef.current) setSearchOpen(false);
      }}
    >
      <div className="dialog-head">
        <h1 id="search-dialog-title">{t.searchTitle}</h1>
        <button type="button" className="icon-btn compact" onClick={() => setSearchOpen(false)} aria-label={t.close}>
          <X size={18} />
        </button>
      </div>
      <div className="dialog-body">
        <div className="search-input-wrap">
          <Search size={18} />
          <input
            ref={inputRef}
            type="search"
            className="search-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.searchPlaceholder}
            autoComplete="off"
            spellCheck={false}
          />
        </div>
        <p className="finder-meta" aria-live="polite">
          {loading
            ? 'Loading dictionary…'
            : !query.trim()
            ? t.searchMetaDefault
            : results.length === 0
            ? t.searchNoResults
            : t.searchShowing(Math.min(40, results.length), results.length)}
        </p>
        {results.length > 0 && (
          <ul className="finder-results" style={{ maxHeight: '48vh' }}>
            {results.slice(0, 40).map((w, idx) => {
              const [lvl, num] = w[4].split('-');
              const isZh = lvl.startsWith('h');
              return (
                <li key={`${w[0]}-${w[4]}-${idx}`}>
                  <a
                    href={`/story/${lvl}/${Number(num)}`}
                    onClick={(e) => {
                      e.preventDefault();
                      handleSelect(w[4]);
                    }}
                  >
                    <span className="word-head">
                      <strong>{w[0]}</strong>
                      {w[1] && <span className="word-py">{w[1]}</span>}
                    </span>
                    <span className="word-gloss">
                      {prefs.uiLang === 'en' ? w[3] || w[2] : w[2]}
                    </span>
                    <span className={`word-pill ${isZh ? 'zh' : 'es'}`}>
                      {LEVEL_LABELS[lvl] || lvl.toUpperCase()} · #{Number(num)}
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </dialog>
  );
};
