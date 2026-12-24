import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Download } from 'lucide-react';
import { useApp } from '../state/AppContext';
import { getDict } from '../i18n';
import { levelCoverUrl, localDataUrl, storyAudioUrl, storyImageUrl } from '../config';
import { prefetchDictForOffline } from '../data/dictStore';
import {
  LEVEL_CLOTH,
  LEVEL_CODES,
  TENSE_LABELS,
  localizeText,
  spriteCellStyle,
} from '../utils/textHelpers';
import type { LevelData } from '../types';

export const LevelPage: React.FC = () => {
  const { levelId = 'a1' } = useParams();
  const { prefs, progress, catalog } = useApp();
  const t = getDict(prefs.uiLang);

  const [level, setLevel] = useState<LevelData | null>(null);
  const [error, setError] = useState(false);
  const [dlState, setDlState] = useState<'idle' | 'working' | 'done'>('idle');
  const [dlProgress, setDlProgress] = useState(0);

  useEffect(() => {
    window.scrollTo(0, 0);
    setLevel(null);
    setError(false);
    setDlState('idle');
    setDlProgress(0);
    fetch(localDataUrl(`/data/levels/${levelId}.json`), { cache: 'no-cache' })
      .then((r) => {
        if (!r.ok) throw new Error('Not found');
        return r.json();
      })
      .then((d: LevelData) => setLevel(d))
      .catch(() => setError(true));
  }, [levelId]);

  useEffect(() => {
    if (!level) return;
    const bookName = localizeText(prefs.uiLang, level.title, level.title_en || level.title);
    const code = LEVEL_CODES[level.id] || level.id.toUpperCase();
    document.title = `${bookName} (${code}) · Chispañol`;
  }, [level, prefs.uiLang]);

  const handleDownloadOffline = async () => {
    if (!level || !('caches' in window)) return;
    setDlState('working');
    setDlProgress(0);
    try {
      const cache = await caches.open('chispanol-offline-v5');
      await Promise.all([
        cache.add(localDataUrl(`/data/levels/${level.id}.json`)).catch(() => {}),
        prefetchDictForOffline(level.lang).catch(() => {}),
      ]);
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
      <main className="reading">
        <div className="wrap" style={{ paddingBlock: 48 }}>
          <Link to="/" className="plain">
            <ArrowLeft size={16} /> {t.backHome}
          </Link>
          <h1 style={{ font: '800 32px/1.1 var(--head)', marginTop: 24 }}>
            {localizeText(prefs.uiLang, 'Το βιβλίο δεν βρέθηκε.', 'Book not found.')}
          </h1>
        </div>
      </main>
    );
  }

  if (!level) {
    return (
      <main className="reading">
        <div className="wrap" style={{ paddingBlock: 48, color: 'var(--soft)' }}>
          {localizeText(prefs.uiLang, 'Φόρτωση...', 'Loading...')}
        </div>
      </main>
    );
  }

  const catMeta = catalog.find((c) => c.id === level.id);
  const code = LEVEL_CODES[level.id] || level.id.toUpperCase();
  const isZh = level.lang === 'zh';
  const inkHex = isZh ? '#0f5f69' : '#a93a1d';
  const cloth = LEVEL_CLOTH[level.id] || '#8c2f18';
  const title = localizeText(prefs.uiLang, level.title, level.title_en || level.title);
  const blurb = catMeta
    ? localizeText(prefs.uiLang, catMeta.blurb_el || level.intro, catMeta.blurb_en || level.intro_en || level.intro)
    : localizeText(prefs.uiLang, level.intro, level.intro_en || level.intro);
  const readCount = level.stories.filter((s) => progress.readStories.includes(s.id)).length;
  const totalMinutes = catMeta?.minutes || Math.round(level.stories.reduce((acc, s) => acc + (s.duration || 0), 0) / 60);

  const tenses = (level.tenses || []).map((tc) =>
    TENSE_LABELS[tc] ? localizeText(prefs.uiLang, TENSE_LABELS[tc][0], TENSE_LABELS[tc][1]) : tc
  );

  const units =
    level.units && level.units.length > 0
      ? level.units
      : [{ t: localizeText(prefs.uiLang, 'Κεφάλαια', 'Chapters'), t_en: 'Chapters', s: '', s_en: '' }];

  return (
    <main className="reading" style={{ paddingBottom: 0 }}>
      <div className="wrap">
        <div className="crumbs">
          <Link to="/" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, textDecoration: 'none' }}>
            <ArrowLeft size={16} /> {t.backHome}
          </Link>

          <button
            type="button"
            className="plain"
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
      </div>

      <div className="crack" />
      <div className="under pulled">
        <div className="wrap">
          <div className="about">
            <div>
              <p
                style={{
                  fontFamily: 'var(--type)',
                  fontSize: 14,
                  letterSpacing: '0.06em',
                  color: cloth,
                  marginBottom: 8,
                }}
              >
                {isZh ? t.tongueZh : t.tongueEs} · {code}
              </p>
              <h1>{title}</h1>
              <p className="blurb">{blurb}</p>
              <p className="facts">
                {level.stories.length} {t.storiesWord}, {totalMinutes} {t.minutesNarration}.{' '}
                {readCount > 0 ? `${readCount} ${t.readWord}.` : ''}
              </p>
              {tenses.length > 0 && (
                <p className="facts" style={{ marginTop: 8 }}>
                  <strong>{t.tensesCovered}:</strong> {tenses.join(', ')}.
                </p>
              )}
            </div>
            <img
              className="art"
              src={levelCoverUrl(level.id)}
              alt={title}
              width={720}
              height={411}
            />
          </div>

          {units.map((u, uIdx) => {
            const unitStories =
              level.units && level.units.length > 0
                ? level.stories.filter((st) => st.unit === uIdx + 1)
                : level.stories;
            if (unitStories.length === 0) return null;
            const unitHeading = localizeText(prefs.uiLang, u.t, u.t_en || u.t);
            const unitSub = localizeText(prefs.uiLang, u.s || '', u.s_en || u.s || '');
            return (
              <section key={uIdx} className="unit">
                <h2>{unitHeading}</h2>
                {unitSub && <p>{unitSub}</p>}
                <div className="stamps" style={{ ['--k' as any]: inkHex }}>
                  {unitStories.map((st) => {
                    const isRead = progress.readStories.includes(st.id);
                    const subTitle = localizeText(prefs.uiLang, st.title_el, st.title_en || st.title_el);
                    return (
                      <Link key={st.id} to={`/story/${level.id}/${st.n}`} className="stampbox">
                        <span className="stamp">
                          <u
                            className={`tile sh-${level.id}`}
                            style={spriteCellStyle(level.id, st.n, level.stories.length)}
                          />
                          <em>{code}</em>
                          <b>{st.n}</b>
                          {isRead && <span className="done-dot" title={t.markedRead} />}
                        </span>
                        <span className="nm">{subTitle}</span>
                      </Link>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </main>
  );
};
