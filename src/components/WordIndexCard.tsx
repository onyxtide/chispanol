import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bookmark, BookmarkCheck, Volume2 } from 'lucide-react';
import HanziWriter from 'hanzi-writer';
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
  onPin: () => void;
  onHoverEnter: () => void;
  onHoverLeave: () => void;
  onWritingChange: (writing: boolean) => void;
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

function parseMedians(s: string): number[][] {
  const pairs = s.match(/-?\d+ -?\d+/g) || [];
  return pairs.map((p) => p.split(' ').map(Number));
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const WordIndexCard: React.FC<WordIndexCardProps> = ({
  request,
  onClose,
  onPin,
  onHoverEnter,
  onHoverLeave,
  onWritingChange,
}) => {
  const { prefs, dictMeta, dictVersion, toggleSaveWord, isWordSaved, isNight } = useApp();
  const t = getDict(prefs.uiLang);
  const lang = prefs.uiLang;

  const cardRef = useRef<HTMLDivElement>(null);
  const inkRef = useRef<HTMLDivElement>(null);
  const writerRef = useRef<HanziWriter | null>(null);
  const turnRef = useRef<number>(0);

  const [animKey, setAnimKey] = useState(0);
  const [posStyle, setPosStyle] = useState<React.CSSProperties>({});
  const [writeChar, setWriteChar] = useState<string | null>(null);
  const [wrStatus, setWrStatus] = useState('');
  const [activeStep, setActiveStep] = useState(-1);
  const [isQuiz, setIsQuiz] = useState(false);

  const isWriting = writeChar !== null;

  useEffect(() => {
    onWritingChange(isWriting);
  }, [isWriting, onWritingChange]);

  // Reset writing side whenever the target word changes or card closes
  useEffect(() => {
    turnRef.current++;
    writerRef.current?.cancelQuiz();
    writerRef.current = null;
    setWriteChar(null);
    setIsQuiz(false);
    setActiveStep(-1);
    setWrStatus('');
    if (request) {
      setAnimKey((k) => k + 1);
    }
  }, [request?.el, request?.key]);

  // Escape flips back from writing side to word front before closing
  useEffect(() => {
    if (!isWriting) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        turnRef.current++;
        writerRef.current?.cancelQuiz();
        writerRef.current = null;
        setWriteChar(null);
        setIsQuiz(false);
        setActiveStep(-1);
      }
    };
    window.addEventListener('keydown', onEsc, true);
    return () => window.removeEventListener('keydown', onEsc, true);
  }, [isWriting]);

  // Smart positioning for front side & clamping when flipped to writing side
  useEffect(() => {
    const card = cardRef.current;
    if (!request || !card) return;

    const place = () => {
      if (window.innerWidth <= 720) {
        setPosStyle({});
        return;
      }
      if (writeChar) {
        const r = card.getBoundingClientRect();
        const left = Math.max(12, Math.min(r.left, window.innerWidth - (card.offsetWidth || 430) - 12));
        const top = Math.max(52, Math.min(r.top || 52, window.innerHeight - (card.offsetHeight || 420) - 10));
        setPosStyle({ left: `${Math.round(left)}px`, top: `${Math.round(top)}px` });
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

    const raf = requestAnimationFrame(place);
    window.addEventListener('resize', place);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', place);
    };
  }, [request, animKey, dictVersion, prefs.uiLang, writeChar]);

  const getWriterLayer = () => {
    const groups = inkRef.current?.querySelectorAll('svg > g > g');
    return groups && groups.length > 1 ? groups[1] : null;
  };

  const animateFrom = useCallback(
    async (from = 0) => {
      const pen = writerRef.current;
      if (!pen || !writeChar) return;
      const g = getCharCard(writeChar);
      const n = g?.s?.length || 0;
      if (!n) return;

      const mine = ++turnRef.current;
      pen.cancelQuiz();
      setIsQuiz(false);
      await pen.hideCharacter({ duration: 0 });
      if (mine !== turnRef.current) return;

      const layer = getWriterLayer();
      if (layer) {
        Array.from(layer.children).forEach((el, idx) => {
          el.classList.toggle('done', idx < from);
        });
      }

      for (let i = from; i < n; i++) {
        setActiveStep(i);
        setWrStatus(
          localizeText(lang, `Γραμμή ${i + 1} από ${n}`, `Stroke ${i + 1} of ${n}`)
        );
        await pen.animateStroke(i);
        if (mine !== turnRef.current) return;
        await pause(130);
        if (mine !== turnRef.current) return;
      }

      setActiveStep(-1);
      setWrStatus(
        n === 1
          ? localizeText(lang, 'Μία γραμμή όλο κι όλο. Σειρά σου.', 'Just one stroke. Your turn.')
          : localizeText(lang, `${n} γραμμές. Σειρά σου.`, `${n} strokes. Your turn.`)
      );
    },
    [writeChar, lang]
  );

  const startQuiz = useCallback(() => {
    const pen = writerRef.current;
    if (!pen || !writeChar) return;
    const g = getCharCard(writeChar);
    const n = g?.s?.length || 0;
    if (!n) return;

    turnRef.current++;
    const layer = getWriterLayer();
    if (layer) {
      Array.from(layer.children).forEach((el) => el.classList.remove('done'));
    }
    setIsQuiz(true);
    setActiveStep(0);
    setWrStatus(
      localizeText(
        lang,
        'Γράψε την πρώτη γραμμή μέσα στο τετράγωνο.',
        'Draw the first stroke inside the square.'
      )
    );

    pen.quiz({
      leniency: 1.25,
      showHintAfterMisses: 2,
      onCorrectStroke: (d) => {
        if (d.strokesRemaining) {
          setActiveStep(d.strokeNum + 1);
          setWrStatus(
            localizeText(
              lang,
              `Σωστά. Γραμμή ${d.strokeNum + 2} από ${n}.`,
              `Right. Stroke ${d.strokeNum + 2} of ${n}.`
            )
          );
        }
      },
      onMistake: (d) => {
        setWrStatus(
          d.mistakesOnStroke > 1
            ? localizeText(
                lang,
                'Κοίτα τη γραμμή που ανάβει και ξαναδοκίμασε.',
                'Watch the stroke that lights up and try again.'
              )
            : localizeText(lang, 'Όχι ακόμα. Ξαναδοκίμασε.', 'Not yet. Try again.')
        );
      },
      onComplete: (d) => {
        setActiveStep(-1);
        setIsQuiz(false);
        setWrStatus(
          d.totalMistakes
            ? localizeText(
                lang,
                `Το έγραψες. Λάθη: ${d.totalMistakes}.`,
                `You wrote it. Mistakes: ${d.totalMistakes}.`
              )
            : localizeText(
                lang,
                'Το έγραψες, χωρίς κανένα λάθος.',
                'You wrote it, without a single mistake.'
              )
        );
      },
    });
  }, [writeChar, lang]);

  // Mount & configure HanziWriter when flipped to a character
  useEffect(() => {
    if (!writeChar || !inkRef.current) return;
    const g = getCharCard(writeChar);
    if (!g?.s?.length) return;

    const mine = ++turnRef.current;
    const target = inkRef.current;
    target.innerHTML = '';

    const css = getComputedStyle(document.documentElement);
    const inkColor = css.getPropertyValue('--ink').trim() || '#181c1a';
    const soundColor = css.getPropertyValue('--sound').trim() || '#96640a';
    const size = window.innerWidth <= 384 ? 197 : 229;

    const pen = HanziWriter.create(target, writeChar, {
      width: size,
      height: size,
      padding: 12,
      showCharacter: false,
      showOutline: true,
      strokeColor: inkColor,
      outlineColor: inkColor,
      drawingColor: inkColor,
      highlightColor: soundColor,
      drawingWidth: 26,
      strokeAnimationSpeed: 1.15,
      strokeHighlightSpeed: 1.4,
      charDataLoader: (_char, onComplete) => {
        onComplete({
          strokes: g.s!.map((st) => st[1]),
          medians: g.s!.map((st) => parseMedians(st[2])),
        });
      },
    });
    writerRef.current = pen;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    (async () => {
      await pen.getCharacterData();
      await pause(0);
      if (mine !== turnRef.current) return;

      // Color outline in --ghost and strokes by semantic (jade) / phonetic (ochre) / ink
      const groups = target.querySelectorAll('svg > g > g');
      if (groups[0]) {
        Array.from(groups[0].children).forEach((p) => {
          (p as SVGElement).style.stroke = 'var(--ghost)';
        });
      }
      if (groups[1]) {
        Array.from(groups[1].children).forEach((p, idx) => {
          const role = g.s?.[idx]?.[0];
          (p as SVGElement).style.stroke =
            role === 's' ? 'var(--zh)' : role === 'p' ? 'var(--sound)' : 'var(--ink)';
        });
      }

      if (reducedMotion) {
        setWrStatus(
          localizeText(
            lang,
            `${g.s!.length} γραμμές. Πάτα «Δείξε το ξανά» για να το δεις.`,
            `${g.s!.length} strokes. Press “Show me again” to watch.`
          )
        );
      } else {
        await pause(240);
        if (mine === turnRef.current) {
          animateFrom(0);
        }
      }
    })();

    return () => {
      turnRef.current++;
      pen.cancelQuiz();
      if (writerRef.current === pen) writerRef.current = null;
      target.innerHTML = '';
    };
  }, [writeChar, isNight, lang, animateFrom]);

  if (!request) return null;

  const isZh = request.key.startsWith('zh:');
  const storyLang: StoryLang = isZh ? 'zh' : 'es';
  const rawKey = request.key.slice(3).split('|')[0];
  const w = getWordCard(request.key);
  const elGloss = w?.el || request.fallbackEl || '';
  const enGloss = w?.en || request.fallbackEn || elGloss;
  const shownGloss = localizeText(lang, elGloss, enGloss);

  const atStory = (id: string) => {
    const [b, n] = id.split('-');
    const code = (LEVEL_CODES[b] || b.toUpperCase()).replace(' ', '\u00a0');
    return `${code}, ${t.chapterWord}\u00a0${Number(n)}`;
  };

  const routeStory = (id: string) => {
    const [b, n] = id.split('-');
    return `/story/${b}/${Number(n)}`;
  };

  const saveKey = `${storyLang}:${rawKey}`;
  const saved = isWordSaved(saveKey);

  const charsList = isZh ? [...rawKey] : [];
  const writableChars = isZh
    ? Array.from(new Set(charsList)).filter((c) => Boolean(getCharCard(c)?.s?.length))
    : [];

  let totalStrokes = 0;
  if (isZh) {
    charsList.forEach((c) => {
      totalStrokes += (getCharCard(c)?.s || []).length;
    });
  }
  const strokeStepMs = Math.min(62, 1500 / Math.max(totalStrokes, 1));
  let strokeCursor = 0;

  const openWriter = (ch: string) => {
    if (!getCharCard(ch)?.s?.length) return;
    onPin();
    setWriteChar(ch);
  };

  // Back side: Hanzi Writer interactive practice card
  if (writeChar) {
    const g = getCharCard(writeChar);
    const strokes = g?.s || [];
    return (
      <div
        id="card"
        ref={cardRef}
        className="card pin back"
        role="dialog"
        aria-label={`${localizeText(lang, 'Πώς γράφεται το', 'How to write')} ${writeChar}`}
        style={posStyle}
        onPointerEnter={onHoverEnter}
        onPointerLeave={onHoverLeave}
      >
        <button type="button" className="x" aria-label={t.close} onClick={onClose}>
          ×
        </button>

        <div className="wr">
          <button
            type="button"
            className="turn"
            onClick={() => {
              turnRef.current++;
              writerRef.current?.cancelQuiz();
              writerRef.current = null;
              setWriteChar(null);
              setIsQuiz(false);
              setActiveStep(-1);
            }}
          >
            {t.backToWord}
          </button>

          <div className="wr-main">
            <div className={`pad${isQuiz ? ' try' : ''}`}>
              <svg className="rice" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                <path
                  vectorEffect="non-scaling-stroke"
                  d="M50 0V100M0 50H100M0 0L100 100M100 0L0 100"
                />
              </svg>
              <div className="ink" ref={inkRef} />
            </div>

            <div className="wr-side">
              {writableChars.length > 1 && (
                <div className="wr-chars">
                  {writableChars.map((ch) => (
                    <button
                      key={ch}
                      type="button"
                      lang="zh-Hans"
                      aria-pressed={ch === writeChar}
                      onClick={() => setWriteChar(ch)}
                    >
                      {ch}
                    </button>
                  ))}
                </div>
              )}
              <p className="r">{g?.p || ''}</p>
              <p className="mean">{localizeText(lang, g?.el || '', g?.en || g?.el || '')}</p>
              <button type="button" className="plain" onClick={() => animateFrom(0)}>
                {t.showMeAgain}
              </button>
              <button
                type="button"
                className="plain"
                aria-pressed={isQuiz}
                onClick={startQuiz}
              >
                {t.writeItYourself}
              </button>
            </div>
          </div>

          <p className="wr-say" aria-live="polite">
            {wrStatus}
          </p>

          <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
            <defs>
              {strokes.map((st, idx) => (
                <path key={idx} id={`wr-step-${idx}`} d={st[1]} />
              ))}
            </defs>
          </svg>
          <div className="steps" role="group" aria-label={t.strokeOrder}>
            {strokes.map((_, idx) => (
              <button
                key={idx}
                type="button"
                className={activeStep === idx ? 'on' : undefined}
                aria-label={`${t.strokeWord} ${idx + 1}`}
                onClick={() => animateFrom(idx)}
              >
                <svg viewBox="0 0 1024 1024" aria-hidden="true">
                  <g transform="matrix(1 0 0 -1 0 900)">
                    {strokes.slice(0, idx + 1).map((__, k) => (
                      <use
                        key={k}
                        href={`#wr-step-${k}`}
                        className={k === idx ? 'now' : undefined}
                      />
                    ))}
                  </g>
                </svg>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const lnLabel = (code: string) => {
    const pair = dictMeta?.ln?.[code];
    return pair ? localizeText(lang, pair[0], pair[1]) : code;
  };
  const posLabel = (code: string) => {
    const pair = dictMeta?.pos?.[code];
    return pair ? localizeText(lang, pair[0], pair[1]) : '';
  };

  const esMeta = !isZh
    ? [
        w?.ps ? posLabel(w.ps) : '',
        w?.g === 'f'
          ? localizeText(lang, 'θηλυκό', 'feminine')
          : w?.g === 'm'
          ? localizeText(lang, 'αρσενικό', 'masculine')
          : '',
        request.extra && TENSE_LABELS[request.extra]
          ? localizeText(lang, TENSE_LABELS[request.extra][0], TENSE_LABELS[request.extra][1])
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
                  <svg key={`${ch}-${ci}`} viewBox="0 0 1024 1024" aria-hidden="true">
                    <text
                      x="512"
                      y="848"
                      fontSize="856"
                      textAnchor="middle"
                      style={{ fontFamily: 'var(--kai)', fill: 'var(--ink)' }}
                    >
                      {ch}
                    </text>
                  </svg>
                );
              }
              return (
                <button
                  key={`${ch}-${ci}`}
                  type="button"
                  className="sq"
                  aria-label={`${localizeText(lang, 'Πώς γράφεται το', 'How to write')} ${ch}`}
                  onClick={() => openWriter(ch)}
                >
                  <svg viewBox="0 0 1024 1024" aria-hidden="true">
                    <g transform="matrix(1 0 0 -1 0 900)">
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
                    </g>
                  </svg>
                </button>
              );
            })}
            {writableChars.length > 0 && (
              <button
                type="button"
                className="how"
                onClick={() => openWriter(writableChars[0])}
              >
                {t.howToWrite}
              </button>
            )}
          </div>
          <span className="say">{request.extra || w?.p || ''}</span>
          <span className="lv">
            {w?.h ? `HSK ${w.h === '7' ? localizeText(lang, '7 ως 9', '7 to 9') : w.h}` : ''}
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
              <b>{localizeText(lang, isZh ? 'Αγγλικό λεξικό' : 'Αγγλικά', 'Dictionary')}</b>{' '}
              {w.d.join('; ')}
            </p>
          );
        }
        if (isZh && w?.cl) {
          const [clChar, clPy] = w.cl.split(' ');
          lines.push(
            <p key="cl">
              <b>{localizeText(lang, 'Μετριέται με', 'Counted with')}</b>{' '}
              <span lang="zh-Hans" className="z">
                {clChar}
              </span>{' '}
              {clPy || ''}
            </p>
          );
        }
        if (lang === 'en' && elGloss) {
          lines.push(
            <p key="el">
              <b>Greek</b> {elGloss}
            </p>
          );
        } else if (lang === 'el' && enGloss && !w?.d?.length && enGloss !== elGloss) {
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
              localizeText(lang, g.el, g.en) === shownGloss;
            return (
              <div key={`${ch}-${idx}`} className="ch">
                <b lang="zh-Hans">{ch}</b>
                <div className="r">
                  <i>{g.p}</i>
                  {solo ? '' : localizeText(lang, g.el, g.en)}{' '}
                  {old && old !== ch && (
                    <span className="old">
                      {localizeText(lang, 'παλιά', 'once')}{' '}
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
                          {localizeText(lang, q[2], q[3])}
                        </span>
                      ) : (
                        <span key={qi} className="p">
                          <b lang="zh-Hans">{q[0]}</b>
                          {localizeText(lang, 'ήχος', 'sound')} {q[2]}
                        </span>
                      )
                    )}
                  </div>
                )}
                {(g.nl || g.ne) && (
                  <p className="nt">
                    {renderHanziText(localizeText(lang, g.nl || g.ne || '', g.ne || g.nl || ''))}
                  </p>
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
                  <b lang="es">{localizeText(lang, r[1], r[2])}</b>
                </li>
              ) : (
                <li key={ri} className={r[0]}>
                  <b>{r[1]}</b>{' '}
                  {localizeText(lang, r[3], r[4]) && (
                    <>
                      {localizeText(lang, '«', '“')}
                      {localizeText(lang, r[3], r[4])}
                      {localizeText(lang, '»', '”')}{' '}
                    </>
                  )}
                  <small>{lnLabel(r[0])}</small>
                </li>
              )
            )}
          </ol>
          {localizeText(lang, w.r[1], w.r[2]) && (
            <p className="nt" style={{ marginTop: 7 }}>
              {localizeText(lang, w.r[1], w.r[2])}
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
          <p>{localizeText(lang, w.x[2], w.x[3])}</p>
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
              lang: storyLang,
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
              {w.n} {localizeText(lang, 'φορές σε', 'times in')} {w.s}{' '}
              {localizeText(lang, 'ιστορίες, πρώτη στο', 'stories, first in')}{' '}
              <Link to={routeStory(w.f)} onClick={onClose}>
                {atStory(w.f)}
              </Link>
              .{' '}
            </>
          ) : (
            <>{localizeText(lang, 'Τη συναντάς μόνο εδώ. ', 'You meet it only here. ')}</>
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
