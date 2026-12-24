import React, { useMemo, useState } from 'react';
import { CheckCircle2, RotateCcw, Volume2 } from 'lucide-react';
import type { Story, UiLang } from '../types';
import { getDict } from '../i18n';

interface ExerciseEngineProps {
  story: Story;
  uiLang: UiLang;
  onPlaySentence: (sentenceIndex1Based: number, cleanVoice?: boolean) => void;
  onComplete: () => void;
}

function normAnswer(s: string): string {
  return (s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[.,!?;:¡¿«»"'“”‘’。，！？、：；/\s]+/g, '')
    .trim();
}

function shuffleDeterministic<T>(arr: T[], seedStr: string): T[] {
  const out = [...arr];
  let seed = 0;
  for (let i = 0; i < seedStr.length; i++) seed = (seed * 31 + seedStr.charCodeAt(i)) >>> 0;
  for (let i = out.length - 1; i > 0; i--) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export const ExerciseEngine: React.FC<ExerciseEngineProps> = ({
  story,
  uiLang,
  onPlaySentence,
  onComplete,
}) => {
  const ex = story.exercise;
  const t = getDict(uiLang);
  const [checked, setChecked] = useState(false);
  const [showSolution, setShowSolution] = useState(false);

  // Per-kind state
  const [inputs, setInputs] = useState<Record<number, string>>({});
  const [picks, setPicks] = useState<Record<number, number>>({});
  const [matchLeft, setMatchLeft] = useState<number | null>(null);
  const [matchedPairs, setMatchedPairs] = useState<Record<number, number>>({});
  const [orderList, setOrderList] = useState<string[]>(() =>
    ex?.k === 'order' && ex.s ? shuffleDeterministic(ex.s, story.id) : []
  );
  const [buildChosen, setBuildChosen] = useState<Record<number, number[]>>({});
  const [fixPicked, setFixPicked] = useState<Record<number, string>>({});

  const matchRightShuffled = useMemo(() => {
    if (ex?.k !== 'match') return [];
    const pairs = uiLang === 'en' && ex.p_en ? ex.p_en : ex.p || [];
    return shuffleDeterministic(
      pairs.map((p, idx) => ({ idx, label: p[1] })),
      story.id + 'match'
    );
  }, [ex, uiLang, story.id]);

  const buildBanks = useMemo(() => {
    if (ex?.k !== 'build') return [];
    const qs = uiLang === 'en' && ex.q_en ? ex.q_en : ex.q || [];
    return qs.map((item: [string, string], qIdx: number) => {
      const sentence = item[0];
      const parts = sentence.includes('/')
        ? sentence.split('/').map((s) => s.trim()).filter(Boolean)
        : story.lang === 'zh'
        ? sentence.replace(/\s+/g, '').split('')
        : sentence.split(/\s+/).filter(Boolean);
      return shuffleDeterministic(
        parts.map((w, i) => ({ i, w })),
        `${story.id}-b-${qIdx}`
      );
    });
  }, [ex, uiLang, story.id, story.lang]);

  if (!ex) return null;

  const title = uiLang === 'en' && ex.t_en ? ex.t_en : ex.t;
  const instr = uiLang === 'en' && ex.i_en ? ex.i_en : ex.i;

  const resetAll = () => {
    setChecked(false);
    setShowSolution(false);
    setInputs({});
    setPicks({});
    setMatchLeft(null);
    setMatchedPairs({});
    setBuildChosen({});
    setFixPicked({});
    if (ex.k === 'order' && ex.s) {
      setOrderList(shuffleDeterministic(ex.s, story.id + Math.random()));
    }
  };

  // Compute score on check
  const evaluate = (): { right: number; total: number } => {
    if (ex.k === 'type') {
      const qs: [string, string][] = ex.q || [];
      let right = 0;
      qs.forEach((q, i) => {
        if (normAnswer(inputs[i] || '') === normAnswer(q[1])) right++;
      });
      return { right, total: qs.length };
    }
    if (ex.k === 'choice' || ex.k === 'listen') {
      const qs = (uiLang === 'en' && ex.q_en ? ex.q_en : ex.q) || [];
      let right = 0;
      qs.forEach((q: any, i: number) => {
        if (picks[i] === q[2]) right++;
      });
      return { right, total: qs.length };
    }
    if (ex.k === 'match') {
      const pairs = (uiLang === 'en' && ex.p_en ? ex.p_en : ex.p) || [];
      let right = 0;
      pairs.forEach((_, i) => {
        if (matchedPairs[i] === i) right++;
      });
      return { right, total: pairs.length };
    }
    if (ex.k === 'order') {
      const orig = ex.s || [];
      let right = 0;
      orig.forEach((s, i) => {
        if (orderList[i] === s) right++;
      });
      return { right, total: orig.length };
    }
    if (ex.k === 'dict') {
      const nums: number[] = ex.q || [];
      let right = 0;
      nums.forEach((sentNum, i) => {
        const expected = story.sentences.find((s) => s.n === sentNum)?.text || '';
        if (normAnswer(inputs[i] || '') === normAnswer(expected)) right++;
      });
      return { right, total: nums.length };
    }
    if (ex.k === 'open') {
      const qs = (uiLang === 'en' && ex.q_en ? ex.q_en : ex.q) || [];
      let right = 0;
      qs.forEach((_: any, i: number) => {
        if ((inputs[i] || '').trim().length >= 3) right++;
      });
      return { right, total: qs.length };
    }
    if (ex.k === 'build') {
      const qs = (uiLang === 'en' && ex.q_en ? ex.q_en : ex.q) || [];
      let right = 0;
      qs.forEach((item: [string, string], i: number) => {
        const bank = buildBanks[i] || [];
        const chosen = (buildChosen[i] || []).map((bi) => bank[bi]?.w || '').join(story.lang === 'zh' ? '' : ' ');
        if (normAnswer(chosen) === normAnswer(item[0])) right++;
      });
      return { right, total: qs.length };
    }
    if (ex.k === 'fix') {
      const qs: [string, string, string][] = ex.q || [];
      let right = 0;
      qs.forEach((q, i) => {
        if (normAnswer(fixPicked[i] || '') === normAnswer(q[1])) right++;
      });
      return { right, total: qs.length };
    }
    return { right: 0, total: 0 };
  };

  const handleCheck = () => {
    setChecked(true);
    const { right, total } = evaluate();
    if (total > 0 && right >= Math.ceil(total * 0.7)) {
      onComplete();
    }
  };

  const result = checked ? evaluate() : null;

  return (
    <div className="study-box">
      <div style={{ marginBottom: 14, borderBottom: '1px solid var(--hair)', paddingBottom: 10 }}>
        <h3 style={{ font: '800 22px/1.15 var(--head)' }}>{title}</h3>
        <p style={{ marginTop: 4, color: 'var(--soft)', fontSize: 15 }}>{instr}</p>
      </div>

      {/* 1. TYPE (Fill in the blank) */}
      {ex.k === 'type' &&
        (ex.q || []).map((q: [string, string], idx: number) => {
          const isOk = checked && normAnswer(inputs[idx] || '') === normAnswer(q[1]);
          return (
            <div key={idx} className={`ex-item ${checked ? (isOk ? 'correct' : 'wrong') : ''}`}>
              <div className={story.lang === 'zh' ? 'cjk' : ''}>{q[0]}</div>
              <input
                type="text"
                className="ex-input"
                value={inputs[idx] || ''}
                onChange={(e) => setInputs((p) => ({ ...p, [idx]: e.target.value }))}
                placeholder="…"
              />
              {(checked || showSolution) && !isOk && (
                <div style={{ marginTop: 6, fontSize: '0.88rem', color: 'var(--ok)', fontWeight: 600 }}>
                  {q[1]}
                </div>
              )}
            </div>
          );
        })}

      {/* 2. CHOICE (True/False & Multiple Choice) */}
      {ex.k === 'choice' &&
        ((uiLang === 'en' && ex.q_en ? ex.q_en : ex.q) || []).map(
          (q: [string, string[], number], idx: number) => {
            const isOk = checked && picks[idx] === q[2];
            return (
              <div key={idx} className={`ex-item ${checked ? (isOk ? 'correct' : 'wrong') : ''}`}>
                <div className={story.lang === 'zh' ? 'cjk' : ''} style={{ fontWeight: 600 }}>
                  {q[0]}
                </div>
                <div className="ex-choices">
                  {q[1].map((opt, oi) => (
                    <button
                      key={oi}
                      type="button"
                      className={`ex-choice-btn ${picks[idx] === oi ? 'picked' : ''}`}
                      onClick={() => setPicks((p) => ({ ...p, [idx]: oi }))}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
                {(checked || showSolution) && !isOk && (
                  <div style={{ marginTop: 6, fontSize: '0.88rem', color: 'var(--ok)', fontWeight: 600 }}>
                    {q[1][q[2]]}
                  </div>
                )}
              </div>
            );
          }
        )}

      {/* 3. LISTEN (Audio clip + pick meaning) */}
      {ex.k === 'listen' &&
        ((uiLang === 'en' && ex.q_en ? ex.q_en : ex.q) || []).map(
          (q: [number, string[], number], idx: number) => {
            const isOk = checked && picks[idx] === q[2];
            return (
              <div key={idx} className={`ex-item ${checked ? (isOk ? 'correct' : 'wrong') : ''}`}>
                <button
                  type="button"
                  className="plain"
                  onClick={() => onPlaySentence(q[0], true)}
                >
                  <Volume2 size={16} /> {t.listenClip} #{idx + 1}
                </button>
                <div className="ex-choices" style={{ flexDirection: 'column' }}>
                  {q[1].map((opt, oi) => (
                    <button
                      key={oi}
                      type="button"
                      className={`ex-choice-btn ${picks[idx] === oi ? 'picked' : ''}`}
                      onClick={() => setPicks((p) => ({ ...p, [idx]: oi }))}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
                {(checked || showSolution) && !isOk && (
                  <div style={{ marginTop: 6, fontSize: '0.88rem', color: 'var(--ok)', fontWeight: 600 }}>
                    {q[1][q[2]]}
                  </div>
                )}
              </div>
            );
          }
        )}

      {/* 4. MATCH (Pairs) */}
      {ex.k === 'match' && (
        <div className="ex-match-grid">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {((uiLang === 'en' && ex.p_en ? ex.p_en : ex.p) || []).map((pair, idx) => {
              const pairedRight = matchedPairs[idx];
              const isOk = checked && pairedRight === idx;
              return (
                <button
                  key={idx}
                  type="button"
                  className={`ex-choice-btn ${matchLeft === idx ? 'picked' : ''}`}
                  style={
                    checked
                      ? { borderColor: isOk ? 'var(--ok)' : 'var(--err)' }
                      : pairedRight !== undefined
                      ? { background: 'var(--mark)', borderColor: 'var(--sound)' }
                      : undefined
                  }
                  onClick={() => setMatchLeft(idx)}
                >
                  <span className={story.lang === 'zh' ? 'cjk' : ''}>{pair[0]}</span>
                  {pairedRight !== undefined && (
                    <span style={{ display: 'block', fontSize: '0.78rem', color: 'var(--soft)' }}>
                      {((uiLang === 'en' && ex.p_en ? ex.p_en : ex.p) || [])[pairedRight]?.[1]}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {matchRightShuffled.map((item) => {
              const used = Object.values(matchedPairs).includes(item.idx);
              return (
                <button
                  key={item.idx}
                  type="button"
                  className="ex-choice-btn"
                  style={used ? { opacity: 0.5 } : undefined}
                  onClick={() => {
                    if (matchLeft !== null) {
                      setMatchedPairs((prev) => ({ ...prev, [matchLeft]: item.idx }));
                      setMatchLeft(null);
                    }
                  }}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 5. ORDER (Reorder sentences) */}
      {ex.k === 'order' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {orderList.map((sent, idx) => {
            const isOk = checked && ex.s?.[idx] === sent;
            return (
              <div
                key={idx}
                className={`ex-item ${checked ? (isOk ? 'correct' : 'wrong') : ''}`}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 0 }}
              >
                <span className={story.lang === 'zh' ? 'cjk' : ''}>
                  <strong>{idx + 1}.</strong> {sent}
                </span>
                <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                  <button
                    type="button"
                    className="mini-btn"
                    disabled={idx === 0}
                    onClick={() => {
                      const next = [...orderList];
                      [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                      setOrderList(next);
                    }}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="mini-btn"
                    disabled={idx === orderList.length - 1}
                    onClick={() => {
                      const next = [...orderList];
                      [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                      setOrderList(next);
                    }}
                  >
                    ↓
                  </button>
                </div>
              </div>
            );
          })}
          {showSolution && ex.s && (
            <div className="ex-item correct" style={{ marginTop: 10 }}>
              {ex.s.map((s, i) => (
                <div key={i}>{i + 1}. {s}</div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 6. DICT (Dictation) */}
      {ex.k === 'dict' &&
        (ex.q || []).map((sentNum: number, idx: number) => {
          const expected = story.sentences.find((s) => s.n === sentNum)?.text || '';
          const isOk = checked && normAnswer(inputs[idx] || '') === normAnswer(expected);
          return (
            <div key={idx} className={`ex-item ${checked ? (isOk ? 'correct' : 'wrong') : ''}`}>
              <button
                type="button"
                className="plain"
                onClick={() => onPlaySentence(sentNum, true)}
              >
                <Volume2 size={16} /> {t.listenClip} #{idx + 1}
              </button>
              <input
                type="text"
                className="ex-input"
                value={inputs[idx] || ''}
                onChange={(e) => setInputs((p) => ({ ...p, [idx]: e.target.value }))}
                placeholder="…"
              />
              {(checked || showSolution) && !isOk && (
                <div style={{ marginTop: 6, fontSize: '0.9rem', color: 'var(--ok)', fontWeight: 600 }}>
                  {expected}
                </div>
              )}
            </div>
          );
        })}

      {/* 7. OPEN (Translate & Compare) */}
      {ex.k === 'open' &&
        ((uiLang === 'en' && ex.q_en ? ex.q_en : ex.q) || []).map(
          (q: [string, string], idx: number) => (
            <div key={idx} className="ex-item">
              <div style={{ fontWeight: 600 }}>{q[0]}</div>
              <input
                type="text"
                className="ex-input"
                value={inputs[idx] || ''}
                onChange={(e) => setInputs((p) => ({ ...p, [idx]: e.target.value }))}
                placeholder="…"
              />
              {(checked || showSolution) && (
                <div style={{ marginTop: 8, fontSize: '0.92rem', color: 'var(--ok)', fontWeight: 600 }}>
                  {t.compareAnswer}: {q[1]}
                </div>
              )}
            </div>
          )
        )}

      {/* 8. BUILD (Tap tiles in order) */}
      {ex.k === 'build' &&
        ((uiLang === 'en' && ex.q_en ? ex.q_en : ex.q) || []).map(
          (q: [string, string], idx: number) => {
            const bank = buildBanks[idx] || [];
            const chosenIndices = buildChosen[idx] || [];
            const builtStr = chosenIndices
              .map((bi) => bank[bi]?.w || '')
              .join(story.lang === 'zh' ? '' : ' ');
            const isOk = checked && normAnswer(builtStr) === normAnswer(q[0]);

            return (
              <div key={idx} className={`ex-item ${checked ? (isOk ? 'correct' : 'wrong') : ''}`}>
                <div style={{ fontSize: '0.92rem', color: 'var(--soft)' }}>{q[1]}</div>
                <div
                  style={{
                    minHeight: 42,
                    marginTop: 8,
                    padding: '8px 12px',
                    borderRadius: 2,
                    background: 'var(--news)',
                    border: '1.5px dashed var(--ink)',
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 6,
                  }}
                >
                  {chosenIndices.map((bi, pos) => (
                    <button
                      key={`${bi}-${pos}`}
                      type="button"
                      className="ex-tile"
                      onClick={() =>
                        setBuildChosen((p) => ({
                          ...p,
                          [idx]: (p[idx] || []).filter((_, pi) => pi !== pos),
                        }))
                      }
                    >
                      {bank[bi]?.w}
                    </button>
                  ))}
                </div>
                <div className="ex-tile-bank">
                  {bank.map((tile, bi) => {
                    const used = chosenIndices.includes(bi);
                    return (
                      <button
                        key={bi}
                        type="button"
                        disabled={used}
                        className={`ex-tile ${used ? 'used' : ''}`}
                        onClick={() =>
                          setBuildChosen((p) => ({ ...p, [idx]: [...(p[idx] || []), bi] }))
                        }
                      >
                        {tile.w}
                      </button>
                    );
                  })}
                </div>
                {(checked || showSolution) && !isOk && (
                  <div style={{ marginTop: 6, fontSize: '0.9rem', color: 'var(--ok)', fontWeight: 600 }}>
                    {q[0].includes('/') ? q[0].replace(/\//g, story.lang === 'zh' ? '' : ' ') : q[0]}
                  </div>
                )}
              </div>
            );
          }
        )}

      {/* 9. FIX (Tap the wrong word) */}
      {ex.k === 'fix' &&
        (ex.q || []).map((q: [string, string, string], idx: number) => {
          const words = story.lang === 'zh' ? q[0].split('') : q[0].split(/\s+/);
          const isOk = checked && normAnswer(fixPicked[idx] || '') === normAnswer(q[1]);
          return (
            <div key={idx} className={`ex-item ${checked ? (isOk ? 'correct' : 'wrong') : ''}`}>
              <div className="ex-tile-bank" style={{ marginTop: 0 }}>
                {words.map((w, wi) => (
                  <button
                    key={wi}
                    type="button"
                    className={`ex-choice-btn ${fixPicked[idx] === w ? 'picked' : ''}`}
                    style={{ padding: '5px 10px' }}
                    onClick={() => setFixPicked((p) => ({ ...p, [idx]: w }))}
                  >
                    {w}
                  </button>
                ))}
              </div>
              {(checked || showSolution) && (
                <div style={{ marginTop: 8, fontSize: '0.88rem', color: 'var(--ok)', fontWeight: 600 }}>
                  {q[1]} {'\u2192'} <strong>{q[2]}</strong>
                </div>
              )}
            </div>
          );
        })}

      <div className="ex-actions">
        <button type="button" className="plain solid" onClick={handleCheck}>
          <CheckCircle2 size={16} /> {t.checkAnswers}
        </button>
        <button type="button" className="plain" onClick={() => setShowSolution((s) => !s)}>
          {t.showSolution}
        </button>
        <button type="button" className="plain" onClick={resetAll}>
          <RotateCcw size={15} /> {t.tryAgain}
        </button>
        {result && (
          <span style={{ fontWeight: 700, color: result.right === result.total ? 'var(--ok)' : 'var(--ink)' }}>
            {t.scoreLabel}: {result.right}/{result.total}
            {result.right === result.total ? `: ${t.exerciseComplete}` : ''}
          </span>
        )}
      </div>
    </div>
  );
};
