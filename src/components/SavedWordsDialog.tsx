import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Layers, List, Trash2, X } from 'lucide-react';
import { useApp } from '../state/AppContext';
import { getDict } from '../i18n';
import { LEVEL_CODES } from '../utils/textHelpers';

export const SavedWordsDialog: React.FC = () => {
  const { prefs, progress, savedWordsOpen, setSavedWordsOpen, toggleSaveWord } = useApp();
  const t = getDict(prefs.uiLang);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<'list' | 'cards'>('list');
  const [cardIdx, setCardIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (savedWordsOpen && !dlg.open) {
      setFlipped(false);
      setCardIdx(0);
      dlg.showModal();
    } else if (!savedWordsOpen && dlg.open) {
      dlg.close();
    }
  }, [savedWordsOpen]);

  const list = progress.savedWords;
  const activeCard = list[cardIdx % Math.max(1, list.length)];

  const fmtStory = (id: string) => {
    const [b, n] = id.split('-');
    return `${LEVEL_CODES[b] || b.toUpperCase()} #${Number(n)}`;
  };

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as any)}
      aria-labelledby="words-dialog-title"
      onClose={() => setSavedWordsOpen(false)}
      onClick={(e) => {
        if (e.target === dialogRef.current) setSavedWordsOpen(false);
      }}
    >
      <div className="dialog-head">
        <h1 id="words-dialog-title">
          {t.myWords} ({list.length})
        </h1>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {list.length > 0 && (
            <div className="switch">
              <button
                type="button"
                aria-pressed={mode === 'list'}
                onClick={() => setMode('list')}
                style={{ minHeight: 34, padding: '3px 9px', fontSize: 13.5, display: 'inline-flex', alignItems: 'center', gap: 5 }}
              >
                <List size={14} /> {t.listMode}
              </button>
              <button
                type="button"
                aria-pressed={mode === 'cards'}
                onClick={() => {
                  setMode('cards');
                  setFlipped(false);
                }}
                style={{ minHeight: 34, padding: '3px 9px', fontSize: 13.5, display: 'inline-flex', alignItems: 'center', gap: 5 }}
              >
                <Layers size={14} /> {t.flashcardsMode}
              </button>
            </div>
          )}
          <button type="button" className="mini-btn" onClick={() => setSavedWordsOpen(false)} aria-label={t.close}>
            <X size={16} />
          </button>
        </div>
      </div>

      <div className="dialog-body">
        {list.length === 0 ? (
          <p style={{ color: 'var(--soft)', textAlign: 'center', padding: '26px 10px' }}>
            {t.emptySavedWords}
          </p>
        ) : mode === 'cards' && activeCard ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div
              className="flashcard"
              role="button"
              tabIndex={0}
              onClick={() => setFlipped((f) => !f)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setFlipped((f) => !f);
                }
              }}
            >
              <span style={{ fontFamily: 'var(--type)', fontSize: 13, color: 'var(--soft)' }}>
                {fmtStory(activeCard.storyId)}
              </span>
              <div
                className={activeCard.lang === 'zh' ? 'zh' : 'es'}
                lang={activeCard.lang === 'zh' ? 'zh-Hans' : 'es'}
                style={{
                  fontFamily: activeCard.lang === 'zh' ? 'var(--kai)' : 'var(--book)',
                  fontSize: activeCard.lang === 'zh' ? 48 : 38,
                  lineHeight: 1.15,
                }}
              >
                {activeCard.word}
              </div>
              {activeCard.py && (
                <div style={{ fontFamily: 'var(--type)', fontSize: 16, color: 'var(--soft)' }}>
                  {activeCard.py}
                </div>
              )}
              {flipped ? (
                <div style={{ marginTop: 8, fontSize: 19, fontWeight: 600 }}>
                  {prefs.uiLang === 'en' ? activeCard.en || activeCard.el : activeCard.el}
                </div>
              ) : (
                <div style={{ marginTop: 8, fontSize: 14, color: 'var(--soft)' }}>
                  {t.flipCard}
                </div>
              )}
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 14, color: 'var(--soft)', fontFamily: 'var(--type)' }}>
                {(cardIdx % list.length) + 1} / {list.length}
              </span>
              <button
                type="button"
                className="plain solid"
                onClick={() => {
                  setCardIdx((i) => (i + 1) % list.length);
                  setFlipped(false);
                }}
              >
                {t.nextCard} <ArrowRight size={15} />
              </button>
            </div>
          </div>
        ) : (
          <div style={{ borderTop: '1px solid var(--hair)' }}>
            {list.map((w) => {
              const [lvl, num] = w.storyId.split('-');
              return (
                <div key={w.key} className="vocab-row">
                  <div>
                    <div>
                      <strong
                        className={w.lang === 'zh' ? 'zh' : 'es'}
                        lang={w.lang === 'zh' ? 'zh-Hans' : 'es'}
                        style={{ fontSize: w.lang === 'zh' ? 20 : 17, fontFamily: w.lang === 'zh' ? 'var(--kai)' : 'var(--book)' }}
                      >
                        {w.word}
                      </strong>{' '}
                      {w.py && (
                        <span style={{ fontFamily: 'var(--type)', fontSize: 13.5, color: 'var(--soft)' }}>
                          {w.py}
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 14.5 }}>
                      {prefs.uiLang === 'en' ? w.en || w.el : w.el}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <button
                      type="button"
                      className="mini-btn"
                      onClick={() => {
                        setSavedWordsOpen(false);
                        navigate(`/story/${lvl}/${Number(num)}`);
                      }}
                    >
                      {fmtStory(w.storyId)}
                    </button>
                    <button
                      type="button"
                      className="mini-btn"
                      aria-label="Remove"
                      onClick={() => toggleSaveWord(w)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </dialog>
  );
};
