import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bookmark, BookmarkCheck, Volume2 } from 'lucide-react';
import { useApp } from '../state/AppContext';
import { getCharCard, getWordCard } from '../data/dictStore';
import { getDict } from '../i18n';
import { LEVEL_CODES, TENSE_LABELS, localizeText } from '../utils/textHelpers';
import type { CharCardEntry, StoryLang } from '../types';

export interface ActiveWordRequest {
  el: HTMLElement;
  key: string; // "zh:丑" or "es:informe"
  extra?: string; // ZH pinyin or ES tense code ("P","I","M","S","F","C")
  form: string; // Surface text
  fallbackEl?: string;
  fallbackEn?: string;
  storyId?: string;
  sentenceNum?: number;
  pinned: boolean;
  playSentence?: (sentNum: number) => void;
}

interface WordIndexCardProps {
  request: ActiveWordRequest | null;
  onClose: () => void;
  onHoverEnter: () => void;
  onHoverLeave: () => void;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function renderHanziText(text: string): React.ReactNode {
  const parts = text.split(/([\u2e80-\u2fdf\u3400-\u9fff]+)/g);
  return parts.map((part, i) =>
    /[\u2e80-\u2fdf\u3400-\u9fff]/.test(part) ? (
      <span key={i} className="z" lang="zh-Hans">
        {part}
      </span>
    ) : (
      part
    )
  );
}

function renderExampleHighlight(sentence: string, isZh: boolean, needle: string): React.ReactNode {
  if (!needle) return sentence;
  if (isZh) {
    const parts = sentence.split(needle);
    if (parts.length === 1) return sentence;
    return parts.map((p, i) => (
      <React.Fragment key={i}>
        {p}
        {i < parts.length - 1 && <mark>{needle}</mark>}
      </React.Fragment>
    ));
  }
  const re = new RegExp(`(^|[^\\p{L}])(${escapeRegExp(needle)})(?![\\p{L}])`, 'giu');
  const nodes: React.ReactNode[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let k = 0;
  while ((match = re.exec(sentence)) !== null) {
    if (match.index > lastIdx) nodes.push(sentence.slice(lastIdx, match.index));
    if (match[1]) nodes.push(match[1]);
    nodes.push(<mark key={k++}>{match[2]}</mark>);
    lastIdx = match.index + match[0].length;
  }
  if (lastIdx < sentence.length) nodes.push(sentence.slice(lastIdx));
  return nodes.length > 0 ? nodes : sentence;
}

export const WordIndexCard: React.FC<WordIndexCardProps> = ({
  request,
  onClose,
  onHoverEnter,
  onHoverLeave,
}) => {
  const { prefs, dictMeta, dictVersion, toggleSaveWord, isWordSaved } = useApp();
  const t = getDict(prefs.uiLang);
  const cardRef = useRef<HTMLDivElement>(null);
  const [animKey, setAnimKey] = useState(0);
  const [posStyle, setPosStyle] = useState<React.CSSProperties>({});

  // Re-trigger stroke animation and position whenever the target element changes
  useEffect(() => {
    if (!request) return;
    setAnimKey((k) => k + 1);
  }, [request?.el, request?.key, dictVersion]);

  useEffect(() => {
    const card = cardRef.current;
    if (!request || !card) return;

    const place = () => {
      if (window.innerWidth <= 720) {
        setPosStyle({});
        return;
      }
      const r = request.el.getClientRects()[0] || request.el.getBoundingClientRect();
      const w = card.offsetWidth || (request.key.startsWith('zh:') && request.form.length > 2 ? 540 : 416);
      const h = card.offsetHeight || 280;
      const gap = 11;
      const bar = 58;
      const up = r.top - gap - bar;
      const dn = window.innerHeight - r.bottom - gap - 10;
      const right = window.innerWidth - r.right - w - 22;
      const left = r.left - w - 22;
      const mid = (lo: number, v: number, hi: number) => Math.max(lo, Math.min(v, hi));

      let x = mid(12, r.left - 22, window.innerWidth - w - 12);
      let y = 0;
      let from = '0 14px';
      let maxHeight: number | undefined;

      if (h <= up) {
        y = r.top - gap - h;
        from = '0 14px';
      } else if (h <= dn) {
        y = r.bottom + gap;
        from = '0 -14px';
      } else if (Math.max(right, left) >= 0) {
        y = mid(bar, r.top - 90, window.innerHeight - h - 10);
        x = right >= 0 ? r.right + 10 : r.left - w - 10;
        from = right >= 0 ? '-14px 0' : '14px 0';
      } else {
        const over = up > dn;
        const room = Math.max(160, over ? up : dn);
        y = over ? r.top - gap - room : r.bottom + gap;
        from = over ? '0 14px' : '0 -14px';
        maxHeight = room;
      }

      setPosStyle({
        left: `${Math.round(x)}px`,
        top: `${Math.round(y)}px`,
        maxHeight: maxHeight ? `${Math.round(maxHeight)}px` : undefined,
        ['--from' as any]: from,
      });
    };

    // Place on next frame so dimensions reflect rendered content
    const raf = requestAnimationFrame(place);
    window.addEventListener('resize', place);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', place);
    };
  }, [request, animKey, dictVersion, prefs.uiLang]);

  if (!request) return null;

  const isZh = request.key.startsWith('zh:');
  const lang: StoryLang = isZh ? 'zh' : 'es';
  const rawKey = request.key.slice(3).split('|')[0];
  const w = getWordCard(request.key);
  const elGloss = w?.el || request.fallbackEl || '';
  const enGloss = w?.en || request.fallbackEn || elGloss;
  const shownGloss = localizeText(prefs.uiLang, elGloss, enGloss);

  const atStory = (id: string) => {
    const [b, n] = id.split('-');
    const code = (LEVEL_CODES[b] || b.toUpperCase()).replace(' ', '\u00a0');
    return `${code}, ${t.chapterWord}\u00a0${Number(n)}`;
  };

  const routeStory = (id: string) => {
    const [b, n] = id.split('-');
    return `/story/${b}/${Number(n)}`;
  };

  const saveKey = `${lang}:${rawKey}`;
  const saved = isWordSaved(saveKey);

  // Build Chinese animated SVG glyphs & character cards
  let totalStrokes = 0;
  const charsList = isZh ? [...rawKey] : [];
  if (isZh) {
    charsList.forEach((c) => {
      totalStrokes += (getCharCard(c)?.s || []).length;
    });
  }
  const strokeStepMs = Math.min(62, 1500 / Math.max(totalStrokes, 1));
  let strokeCursor = 0;

  const lnLabel = (code: string) => {
    const pair = dictMeta?.ln?.[code];
    return pair ? localizeText(prefs.uiLang, pair[0], pair[1]) : code;
  };
  const posLabel = (code: string) => {
    const pair = dictMeta?.pos?.[code];
    return pair ? localizeText(prefs.uiLang, pair[0], pair[1]) : '';
  };

  const esMeta = !isZh
    ? [
        w?.ps ? posLabel(w.ps) : '',
        w?.g === 'f'
          ? localizeText(prefs.uiLang, 'θηλυκό', 'feminine')
          : w?.g === 'm'
          ? localizeText(prefs.uiLang, 'αρσενικό', 'masculine')
          : '',
        request.extra && TENSE_LABELS[request.extra]
          ? localizeText(prefs.uiLang, TENSE_LABELS[request.extra][0], TENSE_LABELS[request.extra][1])
          : '',
      ]
        .filter(Boolean)
        .join(', ')
    : '';

  const esLemma = !isZh && rawKey.toLowerCase() !== request.form.toLowerCase() ? rawKey : '';
  const hasWide = isZh && charsList.length > 2;

  return (
    <div
      id="card"
      ref={cardRef}
      key={animKey}
      className={`card in${request.pinned ? ' pin' : ''}${hasWide ? ' wide' : ''}`}
      role="dialog"
      aria-label={request.form}
      style={posStyle}
      onPointerEnter={onHoverEnter}
      onPointerLeave={onHoverLeave}
    >
      <button type="button" className="x" aria-label={t.close} onClick={onClose}>
        ×
      </button>

      {/* Top Header */}
      {isZh ? (
        <div className="top" style={{ ['--step' as any]: `${strokeStepMs}ms` }}>
          <div className={`glyphs${charsList.length > 4 ? ' many' : ''}`}>
            {charsList.map((ch, ci) => {
              const g: CharCardEntry | undefined = getCharCard(ch);
              const from = strokeCursor;
              strokeCursor += (g?.s || []).length;
              if (!g || !g.s || g.s.length === 0) {
                return (
                  <svg key={`${ch}-${ci}`} viewBox="0 0 256 256" aria-hidden="true">
                    <text
                      x="128"
                      y="212"
                      fontSize="214"
                      textAnchor="middle"
                      style={{ fontFamily: 'var(--kai)', fill: 'var(--ink)' }}
                    >
                      {ch}
                    </text>
                  </svg>
                );
              }
              return (
                <svg key={`${ch}-${ci}`} viewBox="0 0 256 256" role="img" aria-label={ch}>
                  {g.s.map((s, si) => {
                    const clipId = `kc-${animKey}-${ci}-${si}`;
                    const kls = s[0] === 's' ? 'k-s' : s[0] === 'p' ? 'k-p' : 'k-ink';
                    const idxStyle = { ['--i' as any]: from + si };
                    return (
                      <React.Fragment key={si}>
                        <clipPath id={clipId}>
                          <path d={s[1]} />
                        </clipPath>
                        {s[2] && (
                          <polyline
                            className={`br ${kls}`}
                            pathLength={1}
                            points={s[2]}
                            clipPath={`url(#${clipId})`}
                            style={idxStyle}
                          />
                        )}
                        <path className={`st ${kls}`} d={s[1]} style={idxStyle} />
                      </React.Fragment>
                    );
                  })}
                </svg>
              );
            })}
          </div>
          <span className="say">{request.extra || w?.p || ''}</span>
          <span className="lv">
            {w?.h ? `HSK ${w.h === '7' ? localizeText(prefs.uiLang, '7 ως 9', '7 to 9') : w.h}` : ''}
          </span>
          <p className="gl">{shownGloss}</p>
        </div>
      ) : (
        <div className="top">
          <p className="big" lang="es">
            {request.form}
          </p>
          <span className="say">
            {esLemma && (
              <b lang="es" style={{ marginRight: 6 }}>
                {esLemma}
              </b>
            )}
            {w?.ipa || ''}
          </span>
          <span className="lv">{esMeta}</span>
          <p className="gl">{shownGloss}</p>
        </div>
      )}

      {/* Dictionary / Classifier / Cross-language gloss */}
      {(() => {
        const lines: React.ReactNode[] = [];
        if (w?.d && w.d.length > 0) {
          lines.push(
            <p key="d">
              <b>{localizeText(prefs.uiLang, isZh ? 'Αγγλικό λεξικό' : 'Αγγλικά', 'Dictionary')}</b>{' '}
              {w.d.join('; ')}
            </p>
          );
        }
        if (isZh && w?.cl) {
          const [clChar, clPy] = w.cl.split(' ');
          lines.push(
            <p key="cl">
              <b>{localizeText(prefs.uiLang, 'Μετριέται με', 'Counted with')}</b>{' '}
              <span lang="zh-Hans" className="z">
                {clChar}
              </span>{' '}
              {clPy || ''}
            </p>
          );
        }
        if (prefs.uiLang === 'en' && elGloss) {
          lines.push(
            <p key="el">
              <b>Greek</b> {elGloss}
            </p>
          );
        } else if (prefs.uiLang === 'el' && enGloss && !w?.d?.length && enGloss !== elGloss) {
          lines.push(
            <p key="en">
              <b>Αγγλικά</b> {enGloss}
            </p>
          );
        }
        return lines.length > 0 ? <section className="dict">{lines}</section> : null;
      })()}

      {/* Per-character breakdown (Chinese) */}
      {isZh && (() => {
        const items = charsList
          .map((ch, idx) => {
            const g = getCharCard(ch);
            if (!g || !g.el) return null;
            const old = w?.t ? [...w.t][idx] : g.o || '';
            const solo =
              charsList.length === 1 &&
              localizeText(prefs.uiLang, g.el, g.en) === shownGloss;
            return (
              <div key={`${ch}-${idx}`} className="ch">
                <b lang="zh-Hans">{ch}</b>
                <div className="r">
                  <i>{g.p}</i>
                  {solo ? '' : localizeText(prefs.uiLang, g.el, g.en)}{' '}
                  {old && old !== ch && (
                    <span className="old">
                      {localizeText(prefs.uiLang, 'παλιά', 'once')}{' '}
                      <span lang="zh-Hant">{old}</span>
                    </span>
                  )}
                </div>
                {g.q && g.q.length > 0 && (
                  <div className="bits">
                    {g.o && g.o !== ch && (
                      <span style={{ border: 0 }}>
                        <b lang="zh-Hant">{g.o}</b>
                      </span>
                    )}
                    {g.q.map((q, qi) =>
                      q[1] === 's' ? (
                        <span key={qi} className="s">
                          <b lang="zh-Hans">{q[0]}</b>
                          {localizeText(prefs.uiLang, q[2], q[3])}
                        </span>
                      ) : (
                        <span key={qi} className="p">
                          <b lang="zh-Hans">{q[0]}</b>
                          {localizeText(prefs.uiLang, 'ήχος', 'sound')} {q[2]}
                        </span>
                      )
                    )}
                  </div>
                )}
                {(g.nl || g.ne) && (
                  <p className="nt">{renderHanziText(localizeText(prefs.uiLang, g.nl || g.ne || '', g.ne || g.nl || ''))}</p>
                )}
              </div>
            );
          })
          .filter(Boolean);
        return items.length > 0 ? <section className="chs">{items}</section> : null;
      })()}

      {/* Etymology chain (Spanish) */}
      {!isZh && w?.r && (
        <section>
          <ol className="root">
            {w.r[0].map((r, ri) =>
              r[0] === 'es' ? (
                <li key={ri}>
                  <b lang="es">{localizeText(prefs.uiLang, r[1], r[2])}</b>
                </li>
              ) : (
                <li key={ri} className={r[0]}>
                  <b>{r[1]}</b>{' '}
                  {localizeText(prefs.uiLang, r[3], r[4]) && (
                    <>
                      {localizeText(prefs.uiLang, '«', '“')}
                      {localizeText(prefs.uiLang, r[3], r[4])}
                      {localizeText(prefs.uiLang, '»', '”')}{' '}
                    </>
                  )}
                  <small>{lnLabel(r[0])}</small>
                </li>
              )
            )}
          </ol>
          {localizeText(prefs.uiLang, w.r[1], w.r[2]) && (
            <p className="nt" style={{ marginTop: 7 }}>
              {localizeText(prefs.uiLang, w.r[1], w.r[2])}
            </p>
          )}
        </section>
      )}

      {/* Corpus Example Sentence */}
      {w?.x && (
        <section className="ex">
          <span className="o" lang={isZh ? 'zh-Hans' : 'es'}>
            {renderExampleHighlight(w.x[1], isZh, isZh ? rawKey : (w.x[4] || rawKey))}
          </span>
          <p>{localizeText(prefs.uiLang, w.x[2], w.x[3])}</p>
          <Link to={routeStory(w.x[0])} onClick={onClose}>
            {atStory(w.x[0])}
          </Link>
        </section>
      )}

      {/* Action buttons: Play sentence (inside StoryPage) & Save to My Words */}
      <section className="card-actions">
        {request.playSentence && request.sentenceNum !== undefined && (
          <button
            type="button"
            className="card-btn"
            onClick={() => request.playSentence?.(request.sentenceNum!)}
          >
            <Volume2 size={14} />
            <span>{t.playSentence}</span>
          </button>
        )}
        <button
          type="button"
          className={`card-btn${saved ? ' saved' : ''}`}
          onClick={() =>
            toggleSaveWord({
              key: saveKey,
              word: rawKey,
              lang,
              py: isZh ? request.extra || w?.p : undefined,
              lemma: !isZh ? rawKey : undefined,
              el: elGloss,
              en: enGloss,
              storyId: request.storyId || w?.f || '',
            })
          }
        >
          {saved ? <BookmarkCheck size={14} /> : <Bookmark size={14} />}
          <span>{saved ? t.savedWord : t.saveWord}</span>
        </button>
      </section>

      {/* Corpus stats + Sources */}
      <p className="src" style={{ padding: '8px 20px 4px' }}>
        {w ? (
          w.s > 1 ? (
            <>
              {w.n} {localizeText(prefs.uiLang, 'φορές σε', 'times in')} {w.s}{' '}
              {localizeText(prefs.uiLang, 'ιστορίες, πρώτη στο', 'stories, first in')}{' '}
              <Link to={routeStory(w.f)} onClick={onClose}>
                {atStory(w.f)}
              </Link>
              .{' '}
            </>
          ) : (
            <>{localizeText(prefs.uiLang, 'Τη συναντάς μόνο εδώ. ', 'You meet it only here. ')}</>
          )
        ) : null}
        <br />
        {isZh ? 'CC-CEDICT, Make Me a Hanzi, HSK 3.0, ' : ''}
        <a
          href={`https://en.wiktionary.org/wiki/${encodeURIComponent(isZh ? w?.t || rawKey : rawKey)}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          Wiktionary
        </a>
      </p>
    </div>
  );
};
