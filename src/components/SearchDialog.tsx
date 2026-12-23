import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, X } from 'lucide-react';
import { useApp } from '../state/AppContext';
import { getDict } from '../i18n';
import { LEVEL_CODES, flatSearch } from '../utils/textHelpers';
import type { BilingualWordEntry } from '../types';

export function searchBilingualWords(words: BilingualWordEntry[], rawQuery: string) {
  const k = flatSearch(rawQuery).replace(/\s+/g, ' ');
  if (!k) return [];
  const z = k.replace(/ /g, '');
  const hits: [number, BilingualWordEntry][] = [];

  for (const w of words) {
    const a = flatSearch(w[0]).replace(/\s+/g, ' ');
    const py = flatSearch(w[1]).replace(/ /g, '');
    const el = flatSearch(w[2]).replace(/\s+/g, ' ');
    const en = flatSearch(w[3]).replace(/\s+/g, ' ');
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
        <button type="button" className="mini-btn" onClick={() => setSearchOpen(false)} aria-label={t.close}>
          <X size={16} />
        </button>
      </div>
      <div className="dialog-body">
        <div style={{ position: 'relative' }}>
          <Search
            size={16}
            style={{
              position: 'absolute',
              left: 12,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--soft)',
              pointerEvents: 'none',
            }}
          />
          <input
            ref={inputRef}
            type="search"
            className="dialog-input"
            style={{ paddingLeft: 36 }}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.searchPlaceholder}
            autoComplete="off"
            spellCheck={false}
          />
        </div>
        <p style={{ fontSize: 14, color: 'var(--soft)' }} aria-live="polite">
          {loading
            ? prefs.uiLang === 'el'
              ? 'Φόρτωση λεξικού...'
              : 'Loading dictionary...'
            : !query.trim()
            ? t.searchMetaDefault
            : results.length === 0
            ? t.searchNoResults
            : prefs.uiLang === 'el'
            ? `Εμφάνιση ${Math.min(40, results.length)} από ${results.length} λέξεις`
            : `Showing ${Math.min(40, results.length)} of ${results.length} words`}
        </p>
        {results.length > 0 && (
          <ul style={{ maxHeight: '48vh', overflowY: 'auto', borderTop: '1px solid var(--hair)' }}>
            {results.slice(0, 40).map((w, idx) => {
              const [lvl, num] = w[4].split('-');
              const isZh = lvl.startsWith('h');
              return (
                <li key={`${w[0]}-${w[4]}-${idx}`}>
                  <a
                    href={`/story/${lvl}/${Number(num)}`}
                    className="word-hit-item"
                    onClick={(e) => {
                      e.preventDefault();
                      handleSelect(w[4]);
                    }}
                  >
                    <span>
                      <strong className={isZh ? 'zh' : 'es'} lang={isZh ? 'zh-Hans' : 'es'}>
                        {w[0]}
                      </strong>{' '}
                      {w[1] && (
                        <span style={{ fontFamily: 'var(--type)', fontSize: 13.5, color: 'var(--soft)' }}>
                          {w[1]}
                        </span>
                      )}
                      <span style={{ display: 'block', fontSize: 14, color: 'var(--ink)' }}>
                        {prefs.uiLang === 'en' ? w[3] || w[2] : w[2]}
                      </span>
                    </span>
                    <span style={{ fontFamily: 'var(--type)', fontSize: 12.5, color: 'var(--soft)', whiteSpace: 'nowrap' }}>
                      {LEVEL_CODES[lvl] || lvl.toUpperCase()} #{Number(num)}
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
