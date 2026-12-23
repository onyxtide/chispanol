import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Layers, List, Trash2, X } from 'lucide-react';
import { useApp } from '../state/AppContext';
import { getDict } from '../i18n';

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
        <div style={{ display: 'flex', gap: 6 }}>
          {list.length > 0 && (
            <>
              <button
                type="button"
                className={`chip-btn ${mode === 'list' ? 'active' : ''}`}
                onClick={() => setMode('list')}
              >
                <List size={14} /> {t.listMode}
              </button>
              <button
                type="button"
                className={`chip-btn ${mode === 'cards' ? 'active' : ''}`}
                onClick={() => {
                  setMode('cards');
                  setFlipped(false);
                }}
              >
                <Layers size={14} /> {t.flashcardsMode}
              </button>
            </>
          )}
          <button type="button" className="icon-btn compact" onClick={() => setSavedWordsOpen(false)} aria-label={t.close}>
            <X size={18} />
          </button>
        </div>
      </div>

      <div className="dialog-body">
        {list.length === 0 ? (
          <p style={{ color: 'var(--ink-soft)', textAlign: 'center', padding: '26px 10px' }}>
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
              <span className={`word-pill ${activeCard.lang}`}>{activeCard.storyId.toUpperCase()}</span>
              <div className={`word-drawer-term ${activeCard.lang === 'zh' ? 'cjk' : ''}`}>
                {activeCard.word}
              </div>
              {activeCard.py && <div className="word-py">{activeCard.py}</div>}
              {flipped ? (
                <div style={{ marginTop: 8, fontSize: '1.12rem', fontWeight: 600 }}>
                  {prefs.uiLang === 'en' ? activeCard.en || activeCard.el : activeCard.el}
                </div>
              ) : (
                <div style={{ marginTop: 8, fontSize: '0.84rem', color: 'var(--ink-faint)' }}>
                  {t.flipCard}
                </div>
              )}
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.85rem', color: 'var(--ink-faint)' }}>
                {(cardIdx % list.length) + 1} / {list.length}
              </span>
              <button
                type="button"
                className="btn-primary"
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
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {list.map((w) => {
              const [lvl, num] = w.storyId.split('-');
              return (
                <div key={w.key} className="vocab-item">
                  <div>
                    <div className="word-head">
                      <strong className={w.lang === 'zh' ? 'cjk' : ''}>{w.word}</strong>
                      {w.py && <span className="word-py">{w.py}</span>}
                    </div>
                    <div className="word-gloss">
                      {prefs.uiLang === 'en' ? w.en || w.el : w.el}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <button
                      type="button"
                      className="chip-btn"
                      onClick={() => {
                        setSavedWordsOpen(false);
                        navigate(`/story/${lvl}/${Number(num)}`);
                      }}
                    >
                      {w.storyId.toUpperCase()}
                    </button>
                    <button
                      type="button"
                      className="icon-btn compact"
                      aria-label="Remove"
                      onClick={() => toggleSaveWord(w)}
                    >
                      <Trash2 size={15} />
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
