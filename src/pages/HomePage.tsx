import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, BookOpen, Search, Sparkles } from 'lucide-react';
import { useApp } from '../state/AppContext';
import { getDict } from '../i18n';
import { levelCoverUrl } from '../config';
import { searchBilingualWords } from '../components/SearchDialog';
import type { CatalogLevel } from '../types';

const LEVEL_LABELS: Record<string, string> = {
  h1: 'HSK 1', h2: 'HSK 2', h3: 'HSK 3', h4: 'HSK 4', h5: 'HSK 5',
  h6: 'HSK 6', h7: 'HSK 7', h8: 'HSK 8', h9: 'HSK 9',
  a1: 'A1', a2: 'A2', b1: 'B1', b2: 'B2', c1: 'C1', c2: 'C2',
};

export const HomePage: React.FC = () => {
  const { prefs, progress, catalog, words, loadWords } = useApp();
  const t = getDict(prefs.uiLang);
  const navigate = useNavigate();

  const [langFilter, setLangFilter] = useState<'all' | 'zh' | 'es'>('all');
  const [query, setQuery] = useState('');
  const [loadingWords, setLoadingWords] = useState(false);

  const zhLevels = useMemo(() => catalog.filter((l) => l.lang === 'zh'), [catalog]);
  const esLevels = useMemo(() => catalog.filter((l) => l.lang === 'es'), [catalog]);

  const inlineResults = useMemo(() => {
    if (!words || !query.trim()) return [];
    return searchBilingualWords(words, query);
  }, [words, query]);

  const countReadInLevel = (levelId: string) =>
    progress.readStories.filter((id) => id.startsWith(`${levelId}-`)).length;

  const continueTarget = useMemo(() => {
    if (progress.lastStoryId) {
      const [lvl, num] = progress.lastStoryId.split('-');
      return {
        to: `/story/${lvl}/${Number(num)}`,
        label: `${LEVEL_LABELS[lvl] || lvl.toUpperCase()} · ${t.chapter} ${Number(num)}`,
      };
    }
    if (progress.lastLevelId) {
      return {
        to: `/level/${progress.lastLevelId}`,
        label: LEVEL_LABELS[progress.lastLevelId] || progress.lastLevelId.toUpperCase(),
      };
    }
    return null;
  }, [progress.lastStoryId, progress.lastLevelId, t.chapter]);

  const renderCard = (lv: CatalogLevel) => {
    const readCount = countReadInLevel(lv.id);
    const pct = lv.count > 0 ? Math.round((readCount / lv.count) * 100) : 0;
    const isRecent = progress.lastLevelId === lv.id;
    return (
      <Link
        key={lv.id}
        to={`/level/${lv.id}`}
        className={`book-card ${isRecent ? 'recent' : ''}`}
      >
        <div className="book-cover-wrap">
          <img
            src={levelCoverUrl(lv.id)}
            alt={prefs.uiLang === 'en' ? lv.title_en : lv.title_el}
            width={720}
            height={411}
            loading="lazy"
          />
          <span className={`book-stamp ${lv.lang}`}>{lv.code}</span>
        </div>
        <div className="book-body">
          <div className="book-title">{prefs.uiLang === 'en' ? lv.title_en : lv.title_el}</div>
          <div className="book-meta">
            {lv.count} {t.storiesLabel} · {lv.minutes} {t.minutesShort}
          </div>
          <div className="book-prog">
            <div className="prog-track">
              <div className={`prog-fill ${lv.lang}`} style={{ width: `${pct}%` }} />
            </div>
            <div className="prog-caption">
              <span>
                {readCount}/{lv.count} {t.read.toLowerCase()}
              </span>
              {pct > 0 && <span>{pct}%</span>}
            </div>
          </div>
        </div>
      </Link>
    );
  };

  return (
    <main>
      <section className="hero">
        <div className="wrap hero-grid">
          <div>
            <div className="eyebrow">
              <span className="eyebrow-dot" />
              {t.heroEyebrow}
            </div>
            <h1>{t.heroTitle}</h1>
            <p className="hero-lead">{t.heroLead}</p>

            {continueTarget && (
              <Link to={continueTarget.to} className="continue-ribbon">
                <BookOpen size={18} />
                <span>
                  {t.continueReading}: {continueTarget.label}
                </span>
                <ArrowRight size={17} />
              </Link>
            )}

            <div className="hero-stats">
              <span>
                <strong>726</strong> {t.storiesLabel}
              </span>
              <span>
                <strong>25+</strong> {t.hoursAudio}
              </span>
              <span>
                <Sparkles size={14} style={{ verticalAlign: -2, marginRight: 4 }} />
                <strong>ElevenLabs</strong> Live Soundscapes
              </span>
              {progress.readStories.length > 0 && (
                <span>
                  <strong>{progress.readStories.length}</strong> {t.chaptersRead}
                </span>
              )}
            </div>
          </div>

          <div className="finder-card">
            <label htmlFor="home-word-search">{t.searchTitle}</label>
            <div className="search-input-wrap">
              <Search size={18} />
              <input
                id="home-word-search"
                type="search"
                className="search-input"
                value={query}
                onFocus={() => {
                  if (!words) {
                    setLoadingWords(true);
                    loadWords().finally(() => setLoadingWords(false));
                  }
                }}
                onChange={(e) => {
                  setQuery(e.target.value);
                  if (!words && !loadingWords) {
                    setLoadingWords(true);
                    loadWords().finally(() => setLoadingWords(false));
                  }
                }}
                placeholder={t.searchPlaceholder}
                autoComplete="off"
                spellCheck={false}
              />
            </div>
            <p className="finder-meta" aria-live="polite">
              {loadingWords && query
                ? 'Loading…'
                : !query.trim()
                ? t.searchMetaDefault
                : inlineResults.length === 0
                ? t.searchNoResults
                : t.searchShowing(Math.min(25, inlineResults.length), inlineResults.length)}
            </p>
            {inlineResults.length > 0 && (
              <ul className="finder-results">
                {inlineResults.slice(0, 25).map((w, idx) => {
                  const [lvl, num] = w[4].split('-');
                  const isZh = lvl.startsWith('h');
                  return (
                    <li key={`${w[0]}-${w[4]}-${idx}`}>
                      <a
                        href={`/story/${lvl}/${Number(num)}`}
                        onClick={(e) => {
                          e.preventDefault();
                          navigate(`/story/${lvl}/${Number(num)}`);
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
        </div>
      </section>

      <div className="wrap">
        <div className="filter-bar" role="tablist" aria-label="Language filter">
          <button
            type="button"
            className={`filter-pill ${langFilter === 'all' ? 'active' : ''}`}
            onClick={() => setLangFilter('all')}
          >
            {t.allLanguages} (15)
          </button>
          <button
            type="button"
            className={`filter-pill zh ${langFilter === 'zh' ? 'active' : ''}`}
            onClick={() => setLangFilter('zh')}
          >
            中文 · {t.chinese} (HSK 1–9)
          </button>
          <button
            type="button"
            className={`filter-pill es ${langFilter === 'es' ? 'active' : ''}`}
            onClick={() => setLangFilter('es')}
          >
            Español · {t.spanish} (A1–C2)
          </button>
        </div>
      </div>

      {(langFilter === 'all' || langFilter === 'zh') && (
        <section className="bookcase" id="chinese">
          <div className="wrap">
            <div className="bookcase-panel zh">
              <div className="bookcase-layout">
                <div className="bookcase-aside">
                  <span className="bookcase-tag">中文 · HSK 1 – 9</span>
                  <h2>{t.chinese}</h2>
                  <p>{t.zhBlurb}</p>
                  <p className="bookcase-num">{t.zhStats}</p>
                </div>
                <div className="books-grid">{zhLevels.map(renderCard)}</div>
              </div>
            </div>
          </div>
        </section>
      )}

      {(langFilter === 'all' || langFilter === 'es') && (
        <section className="bookcase" id="spanish" style={{ paddingTop: langFilter === 'all' ? 0 : 38 }}>
          <div className="wrap">
            <div className="bookcase-panel es">
              <div className="bookcase-layout">
                <div className="bookcase-aside">
                  <span className="bookcase-tag">Español · A1 – C2</span>
                  <h2>{t.spanish}</h2>
                  <p>{t.esBlurb}</p>
                  <p className="bookcase-num">{t.esStats}</p>
                </div>
                <div className="books-grid">{esLevels.map(renderCard)}</div>
              </div>
            </div>
          </div>
        </section>
      )}
    </main>
  );
};
