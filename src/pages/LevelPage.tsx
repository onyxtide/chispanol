import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Check, CheckCircle2, Download, Headphones } from 'lucide-react';
import { useApp } from '../state/AppContext';
import { getDict } from '../i18n';
import { levelCoverUrl, storyAudioUrl, storyImageUrl } from '../config';
import type { LevelData } from '../types';

export const LevelPage: React.FC = () => {
  const { levelId = 'a1' } = useParams();
  const { prefs, progress } = useApp();
  const t = getDict(prefs.uiLang);

  const [level, setLevel] = useState<LevelData | null>(null);
  const [error, setError] = useState(false);
  const [dlState, setDlState] = useState<'idle' | 'working' | 'done'>('idle');
  const [dlProgress, setDlProgress] = useState(0);

  useEffect(() => {
    window.scrollTo(0, 0);
    setLevel(null);
    setError(false);
    fetch(`/data/levels/${levelId}.json`)
      .then((r) => {
        if (!r.ok) throw new Error('Not found');
        return r.json();
      })
      .then((d: LevelData) => setLevel(d))
      .catch(() => setError(true));
  }, [levelId]);

  const handleDownloadOffline = async () => {
    if (!level || !('caches' in window)) return;
    setDlState('working');
    setDlProgress(0);
    try {
      const cache = await caches.open('chispanol-offline-v1');
      await cache.add(`/data/levels/${level.id}.json`).catch(() => {});
      const total = level.stories.length;
      for (let i = 0; i < total; i++) {
        const st = level.stories[i];
        await Promise.all([
          cache.add(storyAudioUrl(level.id, st.n)).catch(() => {}),
          cache.add(storyImageUrl(level.id, st.n)).catch(() => {}),
        ]);
        setDlProgress(Math.round(((i + 1) / total) * 100));
      }
      setDlState('done');
    } catch {
      setDlState('idle');
    }
  };

  if (error) {
    return (
      <main className="wrap" style={{ padding: '60px 20px', textAlign: 'center' }}>
        <Link to="/" className="back-link">
          <ArrowLeft size={16} /> {t.backToLibrary}
        </Link>
        <h2 style={{ marginTop: 24 }}>Level not found</h2>
      </main>
    );
  }

  if (!level) {
    return (
      <main className="wrap" style={{ padding: '60px 20px', textAlign: 'center', color: 'var(--ink-faint)' }}>
        Loading…
      </main>
    );
  }

  const TENSE_LABELS: Record<string, { el: string; en: string }> = {
    M: { el: 'Προστακτική (Imperativo)', en: 'Imperative (Imperativo)' },
    P: { el: 'Αόριστος (Indefinido)', en: 'Preterite (Indefinido)' },
    I: { el: 'Παρατατικός (Imperfecto)', en: 'Imperfect (Imperfecto)' },
    F: { el: 'Μέλλοντας (Futuro)', en: 'Future (Futuro)' },
    C: { el: 'Δυνητική (Condicional)', en: 'Conditional (Condicional)' },
    S: { el: 'Υποτακτική (Subjuntivo)', en: 'Subjunctive (Subjuntivo)' },
  };

  const title = prefs.uiLang === 'en' && level.title_en ? level.title_en : level.title;
  const intro = prefs.uiLang === 'en' && level.intro_en ? level.intro_en : level.intro;
  const tenses = (level.tenses || []).map(
    (code) => TENSE_LABELS[code]?.[prefs.uiLang] || code
  );

  const units =
    level.units && level.units.length > 0
      ? level.units
      : [{ t: t.chapter, t_en: t.chapter, s: '', s_en: '' }];

  return (
    <main style={{ paddingBottom: 70 }}>
      <section className="level-hero">
        <div className="wrap">
          <div className="crumb-row">
            <Link to="/" className="back-link">
              <ArrowLeft size={16} /> {t.backToLibrary}
            </Link>

            <button
              type="button"
              className="btn-secondary"
              disabled={dlState === 'working'}
              onClick={handleDownloadOffline}
            >
              {dlState === 'done' ? (
                <>
                  <CheckCircle2 size={16} /> {t.offlineReady}
                </>
              ) : dlState === 'working' ? (
                <>
                  <Download size={16} /> {t.downloading} {dlProgress}%
                </>
              ) : (
                <>
                  <Download size={16} /> {t.downloadOffline}
                </>
              )}
            </button>
          </div>

          <div className="level-header-grid">
            <div className="level-plate">
              <img src={levelCoverUrl(level.id)} alt={title} width={720} height={411} />
            </div>
            <div className="level-info">
              <span className={`book-stamp ${level.lang}`} style={{ position: 'static', display: 'inline-block' }}>
                {level.stories[0]?.level || level.id.toUpperCase()}
              </span>
              <h1>{title}</h1>
              <p>{intro}</p>
              {tenses.length > 0 && (
                <div className="tense-chips" aria-label={t.tensesCovered}>
                  {tenses.map((ts, idx) => (
                    <span key={idx} className="tense-chip">
                      {ts}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      <div className="wrap">
        {units.map((u, uIdx) => {
          const unitStories =
            level.units && level.units.length > 0
              ? level.stories.filter((st) => st.unit === uIdx + 1)
              : level.stories;
          if (unitStories.length === 0) return null;
          const unitHeading = prefs.uiLang === 'en' && u.t_en ? u.t_en : u.t;
          const unitSub = prefs.uiLang === 'en' && u.s_en ? u.s_en : u.s;
          const firstN = unitStories[0].n;
          const lastN = unitStories[unitStories.length - 1].n;
          return (
            <section key={uIdx} className="unit-section">
              <h2 className="unit-title">
                <span>
                  {prefs.uiLang === 'en' ? `Unit ${uIdx + 1}` : `Ενότητα ${uIdx + 1}`} · {unitHeading}
                </span>
                <span style={{ fontSize: '0.84rem', color: 'var(--ink-faint)', fontFamily: 'var(--font-sans)' }}>
                  #{firstN}–{lastN}
                </span>
              </h2>
              {unitSub && (
                <p style={{ margin: '-8px 0 16px', color: 'var(--ink-soft)', fontSize: '0.94rem' }}>
                  {unitSub}
                </p>
              )}
              <div className="chapters-grid">
                {unitStories.map((st) => {
                  const isRead = progress.readStories.includes(st.id);
                  const isExDone = progress.completedExercises.includes(st.id);
                  const durSec = Math.floor(st.duration || 0);
                  const durText = `${Math.floor(durSec / 60)}:${String(durSec % 60).padStart(2, '0')}`;
                  const subtitle = prefs.uiLang === 'en' && st.title_en ? st.title_en : st.title_el;
                  const formLabel = prefs.uiLang === 'en' && st.form_en ? st.form_en : st.form;

                  return (
                    <Link key={st.id} to={`/story/${level.id}/${st.n}`} className="chapter-card">
                      <img
                        src={storyImageUrl(level.id, st.n)}
                        alt=""
                        className="chapter-thumb"
                        loading="lazy"
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).src = levelCoverUrl(level.id);
                        }}
                      />
                      <div>
                        <div className="chapter-num">
                          #{String(st.n).padStart(2, '0')} · {formLabel}
                        </div>
                        <div className={`chapter-title ${level.lang === 'zh' ? 'cjk' : ''}`}>
                          {st.title}
                        </div>
                        <div className="chapter-sub">{subtitle}</div>
                      </div>
                      <div className="chapter-badges">
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <Headphones size={13} /> {durText}
                        </span>
                        {(isRead || isExDone) && (
                          <span className="status-dot" title={isExDone ? t.completed : t.read}>
                            <Check size={14} />
                          </span>
                        )}
                      </div>
                    </Link>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </main>
  );
};
