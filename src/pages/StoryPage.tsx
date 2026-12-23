import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Headphones,
  HelpCircle,
  Pause,
  Play,
  RotateCcw,
  Sliders,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import { getDict } from '../i18n';
import { levelCoverUrl, storyAudioUrl, storyImageUrl } from '../config';
import { soundscapeEngine } from '../audio/SoundscapeEngine';
import { ExerciseEngine } from '../components/ExerciseEngine';
import type { LevelData, Sentence, Story, Token } from '../types';

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const StoryPage: React.FC = () => {
  const { levelId = 'a1', storyNum = '1' } = useParams();
  const num = Number(storyNum) || 1;
  const {
    prefs,
    updatePrefs,
    updateSoundscape,
    progress,
    soundscapes,
    markStoryVisited,
    toggleStoryRead,
    markExerciseComplete,
    toggleSaveWord,
    isWordSaved,
  } = useApp();
  const t = getDict(prefs.uiLang);

  const [level, setLevel] = useState<LevelData | null>(null);
  const [activeTab, setActiveTab] = useState<'story' | 'vocab' | 'grammar' | 'questions' | 'exercise'>('story');
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [mixerOpen, setMixerOpen] = useState(false);
  const [selectedToken, setSelectedToken] = useState<{ token: Token; sentence: Sentence } | null>(null);
  const [revealedTrans, setRevealedTrans] = useState<Record<number, boolean>>({});
  const [revealedAnswers, setRevealedAnswers] = useState<Record<number, boolean>>({});

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const stopAtRef = useRef<number | null>(null);
  const rafRef = useRef<number>(0);

  useEffect(() => {
    fetch(`/data/levels/${levelId}.json`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: LevelData | null) => setLevel(d))
      .catch(() => setLevel(null));
  }, [levelId]);

  const story: Story | undefined = useMemo(
    () => level?.stories.find((s) => s.n === num),
    [level, num]
  );

  const prevStory = useMemo(() => level?.stories.find((s) => s.n === num - 1), [level, num]);
  const nextStory = useMemo(() => level?.stories.find((s) => s.n === num + 1), [level, num]);

  const cue = story ? soundscapes?.stories?.[story.id] : undefined;

  // Reset state when chapter changes
  useEffect(() => {
    window.scrollTo(0, 0);
    setIsPlaying(false);
    setCurrentTime(0);
    setSelectedToken(null);
    setRevealedTrans({});
    setRevealedAnswers({});
    setActiveTab('story');
    stopAtRef.current = null;
    soundscapeEngine.stopAll();
    if (story) {
      setDuration(story.duration || 0);
      markStoryVisited(levelId, story.id);
      soundscapeEngine.prepareStory(story.id);
    }
    return () => {
      soundscapeEngine.stopAll();
      cancelAnimationFrame(rafRef.current);
    };
  }, [levelId, story?.id]);

  // Apply playbackRate to <audio>
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = prefs.playbackRate;
    }
  }, [prefs.playbackRate]);

  // MediaSession lock-screen / Android notification metadata
  useEffect(() => {
    if (!story || !('mediaSession' in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: story.title,
      artist: `Chispañol · ${story.level}`,
      album: level ? (prefs.uiLang === 'en' && level.title_en ? level.title_en : level.title) : story.level,
      artwork: [
        { src: storyImageUrl(levelId, story.n), sizes: '560x320', type: 'image/webp' },
        { src: levelCoverUrl(levelId), sizes: '720x411', type: 'image/webp' },
      ],
    });
    navigator.mediaSession.setActionHandler('play', () => audioRef.current?.play());
    navigator.mediaSession.setActionHandler('pause', () => audioRef.current?.pause());
  }, [story, level, levelId, prefs.uiLang]);

  // 60fps Karaoke & Soundscape SFX tick loop
  useEffect(() => {
    if (!isPlaying) return;
    const loop = () => {
      const a = audioRef.current;
      if (a) {
        const ct = a.currentTime;
        setCurrentTime(ct);
        soundscapeEngine.tick(ct);
        if (stopAtRef.current !== null && ct >= stopAtRef.current) {
          stopAtRef.current = null;
          a.pause();
          soundscapeEngine.setExerciseDuck(false);
        }
      }
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafRef.current);
  }, [isPlaying]);

  const togglePlay = async () => {
    const a = audioRef.current;
    if (!a) return;
    stopAtRef.current = null;
    soundscapeEngine.setExerciseDuck(false);
    if (a.paused) {
      a.playbackRate = prefs.playbackRate;
      try {
        await a.play();
      } catch {}
    } else {
      a.pause();
    }
  };

  const handleSeek = (nextTime: number) => {
    const a = audioRef.current;
    if (!a) return;
    a.currentTime = nextTime;
    setCurrentTime(nextTime);
    soundscapeEngine.onSeek(nextTime);
  };

  const playSentenceByNum = useCallback(
    (sentNum: number, cleanVoice = false) => {
      if (!story || !audioRef.current) return;
      const se = story.sentences.find((s) => s.n === sentNum);
      if (!se || !se.tokens?.length) return;
      const times = se.tokens
        .filter((tk) => typeof tk.s === 'number' && typeof tk.e === 'number')
        .map((tk) => [tk.s!, tk.e!]);
      if (!times.length) return;
      const start = Math.max(0, times[0][0] - 0.05);
      const end = times[times.length - 1][1] + 0.12;
      soundscapeEngine.setExerciseDuck(cleanVoice);
      const a = audioRef.current;
      a.currentTime = start;
      a.playbackRate = prefs.playbackRate;
      stopAtRef.current = end;
      soundscapeEngine.onSeek(start);
      a.play().catch(() => {});
    },
    [story, prefs.playbackRate]
  );

  // Determine active sentence & token for karaoke highlight
  const activeSentenceNum = useMemo(() => {
    if (!story || currentTime <= 0.01) return null;
    for (const se of story.sentences) {
      const timed = (se.tokens || []).filter((tk) => typeof tk.s === 'number' && typeof tk.e === 'number');
      if (!timed.length) continue;
      if (currentTime >= timed[0].s! - 0.08 && currentTime <= timed[timed.length - 1].e! + 0.15) {
        return se.n;
      }
    }
    return null;
  }, [story, currentTime]);

  if (!level || !story) {
    return (
      <main className="wrap-narrow" style={{ padding: '60px 20px', textAlign: 'center', color: 'var(--ink-faint)' }}>
        Loading story…
      </main>
    );
  }

  const isRead = progress.readStories.includes(story.id);
  const transTitle = prefs.uiLang === 'en' && story.title_en ? story.title_en : story.title_el;
  const metaLine = prefs.uiLang === 'en' && story.meta_en ? story.meta_en : story.meta;
  const formLabel = prefs.uiLang === 'en' && story.form_en ? story.form_en : story.form;
  const openPrompt = prefs.uiLang === 'en' && story.open_en ? story.open_en : story.open;

  const sceneSummary = cue
    ? `${t.sceneLabels[cue.amb] || cue.amb} · ${t.sceneLabels[cue.mus] || cue.mus}`
    : t.soundscape;

  const speeds = [0.75, 0.9, 1.0, 1.15, 1.25];
  const cycleSpeed = () => {
    const idx = speeds.indexOf(prefs.playbackRate);
    const next = speeds[(idx + 1) % speeds.length];
    updatePrefs({ playbackRate: next });
  };

  return (
    <main className="story-shell">
      <div className="wrap-narrow">
        <div className="crumb-row">
          <Link to={`/level/${levelId}`} className="back-link">
            <ArrowLeft size={16} /> {t.backToLevel} ({story.level})
          </Link>
          <button
            type="button"
            className={`chip-btn ${isRead ? 'active' : ''}`}
            onClick={() => toggleStoryRead(story.id)}
          >
            <CheckCircle2 size={15} /> {isRead ? t.markedRead : t.markRead}
          </button>
        </div>

        <header className="story-header">
          <span className={`story-kicker ${story.lang}`}>
            {story.level} · #{String(story.n).padStart(2, '0')} · {formLabel}
          </span>
          <h1 className={story.lang === 'zh' ? 'cjk' : ''}>{story.title}</h1>
          {story.title_py && <div className="story-py-title">{story.title_py}</div>}
          <div className="story-trans-title">{transTitle}</div>
          <div style={{ marginTop: 8, fontSize: '0.84rem', color: 'var(--ink-faint)' }}>{metaLine}</div>
        </header>

        <figure className="story-plate">
          <img
            src={storyImageUrl(levelId, story.n)}
            alt={transTitle}
            width={560}
            height={320}
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).src = levelCoverUrl(levelId);
            }}
          />
        </figure>

        {/* Hidden HTML5 Narration Element */}
        <audio
          ref={audioRef}
          src={storyAudioUrl(levelId, story.n)}
          crossOrigin="anonymous"
          preload="metadata"
          onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || story.duration)}
          onPlay={() => {
            setIsPlaying(true);
            soundscapeEngine.start();
          }}
          onPause={() => {
            setIsPlaying(false);
            soundscapeEngine.pause();
          }}
          onEnded={() => {
            setIsPlaying(false);
            soundscapeEngine.pause();
            if (!progress.readStories.includes(story.id)) {
              toggleStoryRead(story.id);
            }
          }}
        />

        {/* Sticky Studio Audio & ElevenLabs Soundscape Player */}
        <section className="studio-player" aria-label="Audio & Soundscape Player">
          <div className="player-main">
            <button
              type="button"
              className={`play-btn ${story.lang}`}
              onClick={togglePlay}
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? <Pause size={21} /> : <Play size={21} style={{ marginLeft: 2 }} />}
            </button>

            <div className="scrubber-col">
              <div className="scrubber-row">
                <input
                  type="range"
                  min={0}
                  max={duration || story.duration || 1}
                  step={0.05}
                  value={currentTime}
                  onChange={(e) => handleSeek(Number(e.target.value))}
                  aria-label="Playback position"
                />
                <span className="time-code">
                  {formatTime(currentTime)} / {formatTime(duration || story.duration)}
                </span>
              </div>

              <div className="player-subrow">
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="chip-btn"
                    onClick={() => handleSeek(Math.max(0, currentTime - 5))}
                    title="-5s"
                  >
                    <RotateCcw size={13} /> -5s
                  </button>
                  <button type="button" className="chip-btn" onClick={cycleSpeed}>
                    {prefs.playbackRate}x
                  </button>
                  <button
                    type="button"
                    className={`chip-btn ${prefs.soundscape.enabled ? 'active' : ''}`}
                    onClick={() => updateSoundscape({ enabled: !prefs.soundscape.enabled })}
                    title={sceneSummary}
                  >
                    {prefs.soundscape.enabled ? <Sparkles size={13} /> : <VolumeX size={13} />}
                    <span>{prefs.soundscape.enabled ? sceneSummary : t.soundscapeOff}</span>
                  </button>
                </div>

                <button
                  type="button"
                  className="chip-btn"
                  onClick={() => setMixerOpen((o) => !o)}
                  aria-expanded={mixerOpen}
                >
                  <Sliders size={13} />
                  <span>Mixer</span>
                  {mixerOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                </button>
              </div>
            </div>
          </div>

          {mixerOpen && (
            <div className="mixer-drawer">
              <div className="mixer-channel">
                <label htmlFor="mix-amb">
                  <span>{t.ambience}</span>
                  <span>{Math.round(prefs.soundscape.ambVol * 100)}%</span>
                </label>
                <input
                  id="mix-amb"
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={prefs.soundscape.ambVol}
                  onChange={(e) => updateSoundscape({ ambVol: Number(e.target.value), enabled: true })}
                />
              </div>
              <div className="mixer-channel">
                <label htmlFor="mix-mus">
                  <span>{t.music}</span>
                  <span>{Math.round(prefs.soundscape.musVol * 100)}%</span>
                </label>
                <input
                  id="mix-mus"
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={prefs.soundscape.musVol}
                  onChange={(e) => updateSoundscape({ musVol: Number(e.target.value), enabled: true })}
                />
              </div>
              <div className="mixer-channel">
                <label htmlFor="mix-sfx">
                  <span>
                    {t.sfx} ({cue?.sfx?.length || 0})
                  </span>
                  <span>{Math.round(prefs.soundscape.sfxVol * 100)}%</span>
                </label>
                <input
                  id="mix-sfx"
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={prefs.soundscape.sfxVol}
                  onChange={(e) => updateSoundscape({ sfxVol: Number(e.target.value), enabled: true })}
                />
              </div>
            </div>
          )}
        </section>

        {/* Study Section Tabs */}
        <div className="study-tabs" role="tablist">
          <button
            type="button"
            className={`study-tab ${activeTab === 'story' ? 'active' : ''}`}
            onClick={() => setActiveTab('story')}
          >
            <BookOpen size={15} /> {t.tabStory}
          </button>
          <button
            type="button"
            className={`study-tab ${activeTab === 'vocab' ? 'active' : ''}`}
            onClick={() => setActiveTab('vocab')}
          >
            <Bookmark size={15} /> {t.tabVocab} ({story.vocab?.length || 0})
          </button>
          <button
            type="button"
            className={`study-tab ${activeTab === 'grammar' ? 'active' : ''}`}
            onClick={() => setActiveTab('grammar')}
          >
            <Sparkles size={15} /> {t.tabGrammar} ({story.grammar?.length || 0})
          </button>
          <button
            type="button"
            className={`study-tab ${activeTab === 'questions' ? 'active' : ''}`}
            onClick={() => setActiveTab('questions')}
          >
            <HelpCircle size={15} /> {t.tabQuestions}
          </button>
          {story.exercise && (
            <button
              type="button"
              className={`study-tab ${activeTab === 'exercise' ? 'active' : ''}`}
              onClick={() => setActiveTab('exercise')}
            >
              <CheckCircle2 size={15} /> {t.tabExercise}
            </button>
          )}
        </div>

        {/* TAB 1: Interactive Synchronized Story Text */}
        {activeTab === 'story' && (
          <>
            <div className="reader-toolbar">
              <div className="seg-group">
                <span className="seg-label">{t.translation}:</span>
                {(['off', 'hover', 'below'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    className={`chip-btn ${prefs.transMode === mode ? 'active' : ''}`}
                    onClick={() => updatePrefs({ transMode: mode })}
                  >
                    {mode === 'off' ? t.transOff : mode === 'hover' ? t.transHover : t.transBelow}
                  </button>
                ))}
              </div>

              {story.lang === 'zh' && (
                <div className="seg-group">
                  <span className="seg-label">{t.pinyin}:</span>
                  {(['all', 'tap', 'off'] as const).map((pm) => (
                    <button
                      key={pm}
                      type="button"
                      className={`chip-btn ${prefs.pinyinMode === pm ? 'active' : ''}`}
                      onClick={() => updatePrefs({ pinyinMode: pm })}
                    >
                      {pm === 'all' ? t.pinyinAll : pm === 'tap' ? t.pinyinTap : t.pinyinOff}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <article className="story-paper">
              {story.sentences.map((se) => {
                const isSentActive = activeSentenceNum === se.n;
                const sentTrans = prefs.uiLang === 'en' && se.en ? se.en : se.el;
                const showTrans =
                  prefs.transMode === 'below' ||
                  (prefs.transMode === 'hover' && revealedTrans[se.n]);

                return (
                  <div
                    key={se.n}
                    className={`sentence-block ${isSentActive ? 'active-sent' : ''}`}
                  >
                    <div className="sentence-top">
                      <button
                        type="button"
                        className="sent-play-mini"
                        onClick={() => playSentenceByNum(se.n, false)}
                        aria-label={`${t.playSentence} ${se.n}`}
                        title={t.playSentence}
                      >
                        <Headphones size={13} />
                      </button>

                      <div className={`tokens-line ${story.lang === 'zh' ? 'cjk' : ''}`}>
                        {(se.tokens || []).map((tk, ti) => {
                          const hasGloss = Boolean(tk.gloss || tk.gloss_en || tk.py);
                          const isKaraoke =
                            isPlaying &&
                            typeof tk.s === 'number' &&
                            typeof tk.e === 'number' &&
                            currentTime >= tk.s - 0.03 &&
                            currentTime <= tk.e + 0.06;
                          const isSelected = selectedToken?.token === tk;
                          const showPy =
                            story.lang === 'zh' &&
                            tk.py &&
                            (prefs.pinyinMode === 'all' || (prefs.pinyinMode === 'tap' && isSelected));

                          if (!hasGloss) {
                            return (
                              <span key={ti} className="tok-punct">
                                {tk.t}
                                {story.lang === 'es' ? ' ' : ''}
                              </span>
                            );
                          }

                          return (
                            <React.Fragment key={ti}>
                              <button
                                type="button"
                                className={`tok clickable ${isKaraoke ? 'karaoke' : ''} ${
                                  isSelected ? 'selected' : ''
                                }`}
                                onClick={() =>
                                  setSelectedToken((cur) =>
                                    cur?.token === tk ? null : { token: tk, sentence: se }
                                  )
                                }
                              >
                                {showPy && <span className="tok-py">{tk.py}</span>}
                                <span>{tk.t}</span>
                              </button>
                              {story.lang === 'es' ? ' ' : ''}
                            </React.Fragment>
                          );
                        })}

                        {prefs.transMode === 'hover' && (
                          <button
                            type="button"
                            className="sent-trans-toggle"
                            onClick={() =>
                              setRevealedTrans((p) => ({ ...p, [se.n]: !p[se.n] }))
                            }
                            aria-label={t.translation}
                          >
                            {revealedTrans[se.n] ? '▾' : '···'}
                          </button>
                        )}
                      </div>
                    </div>

                    {showTrans && <p className="sent-trans">{sentTrans}</p>}
                  </div>
                );
              })}
            </article>
          </>
        )}

        {/* TAB 2: Vocabulary */}
        {activeTab === 'vocab' && (
          <div className="study-card">
            <div className="vocab-grid">
              {(story.vocab || []).map((v, idx) => {
                const key = `${story.lang}:${v.w}`;
                const saved = isWordSaved(key);
                return (
                  <div key={idx} className="vocab-item">
                    <div>
                      <div className="word-head">
                        <strong className={story.lang === 'zh' ? 'cjk' : ''}>{v.w}</strong>
                        {v.py && <span className="word-py">{v.py}</span>}
                      </div>
                      <div className="word-gloss">
                        {prefs.uiLang === 'en' ? v.en || v.el : v.el}
                      </div>
                    </div>
                    <button
                      type="button"
                      className={`icon-btn compact ${saved ? 'active' : ''}`}
                      aria-label={saved ? t.savedWord : t.saveWord}
                      onClick={() =>
                        toggleSaveWord({
                          key,
                          word: v.w,
                          lang: story.lang,
                          py: v.py,
                          el: v.el,
                          en: v.en || v.el,
                          storyId: story.id,
                        })
                      }
                    >
                      {saved ? <BookmarkCheck size={16} /> : <Bookmark size={16} />}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 3: Grammar */}
        {activeTab === 'grammar' && (
          <div className="study-card">
            <div className="grammar-list">
              {(story.grammar || []).map((g, idx) => (
                <div key={idx} className="grammar-item">
                  <div className="grammar-pattern">
                    {prefs.uiLang === 'en' && g.p_en ? g.p_en : g.p}
                  </div>
                  <p>{prefs.uiLang === 'en' && g.en ? g.en : g.el}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 4: Comprehension Questions & Open Prompt */}
        {activeTab === 'questions' && (
          <div className="study-card">
            <div className="qa-list">
              {(story.questions || []).map((q, idx) => (
                <div key={idx} className="qa-item">
                  <div className={story.lang === 'zh' ? 'cjk' : ''} style={{ fontWeight: 700, fontSize: '1.08rem' }}>
                    {q.q}
                  </div>
                  {q.q_py && <div className="word-py">{q.q_py}</div>}
                  <div style={{ color: 'var(--ink-soft)', marginTop: 4 }}>
                    {prefs.uiLang === 'en' && q.q_en ? q.q_en : q.q_el}
                  </div>
                  <div style={{ marginTop: 10 }}>
                    <button
                      type="button"
                      className="chip-btn"
                      onClick={() => setRevealedAnswers((p) => ({ ...p, [idx]: !p[idx] }))}
                    >
                      {revealedAnswers[idx] ? t.hideAnswer : t.showAnswer}
                    </button>
                    {revealedAnswers[idx] && (
                      <div style={{ marginTop: 8, color: 'var(--ok)', fontWeight: 600 }}>
                        <span className={story.lang === 'zh' ? 'cjk' : ''}>{q.a}</span>
                        {q.a_py && <span className="word-py" style={{ marginLeft: 8 }}>{q.a_py}</span>}
                      </div>
                    )}
                  </div>
                </div>
              ))}

              {openPrompt && (
                <div className="qa-item" style={{ background: 'var(--saffron-wash)', borderColor: 'var(--saffron)' }}>
                  <div style={{ fontWeight: 800, fontSize: '0.82rem', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>
                    {t.openPromptTitle}
                  </div>
                  <p>{openPrompt}</p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 5: Interactive Exercise */}
        {activeTab === 'exercise' && (
          <ExerciseEngine
            key={story.id}
            story={story}
            uiLang={prefs.uiLang}
            onPlaySentence={playSentenceByNum}
            onComplete={() => markExerciseComplete(story.id)}
          />
        )}

        {/* Previous / Next Chapter Navigation */}
        <nav className="chapter-footer" aria-label="Chapter navigation">
          {prevStory ? (
            <Link to={`/story/${levelId}/${prevStory.n}`} className="btn-secondary">
              <ArrowLeft size={16} /> #{String(prevStory.n).padStart(2, '0')} {prevStory.title}
            </Link>
          ) : (
            <span />
          )}
          {nextStory && (
            <Link to={`/story/${levelId}/${nextStory.n}`} className="btn-primary">
              #{String(nextStory.n).padStart(2, '0')} {nextStory.title} <ArrowRight size={16} />
            </Link>
          )}
        </nav>
      </div>

      {/* Floating Word Inspection Card */}
      {selectedToken && (
        <div className="word-drawer" role="region" aria-label="Word definition">
          <div className="word-drawer-top">
            <div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
                <span className={`word-drawer-term ${story.lang === 'zh' ? 'cjk' : ''}`}>
                  {selectedToken.token.t}
                </span>
                {selectedToken.token.py && (
                  <span style={{ color: 'var(--zh-accent)', fontWeight: 600 }}>
                    {selectedToken.token.py}
                  </span>
                )}
                {selectedToken.token.lemma &&
                  selectedToken.token.lemma.toLowerCase() !==
                    selectedToken.token.t.replace(/[.,!?;:¡¿«»]/g, '').toLowerCase() && (
                    <span className="word-py">→ {selectedToken.token.lemma}</span>
                  )}
              </div>
              <div style={{ marginTop: 4, fontSize: '1.02rem', fontWeight: 600 }}>
                {prefs.uiLang === 'en'
                  ? selectedToken.token.gloss_en || selectedToken.token.gloss
                  : selectedToken.token.gloss}
              </div>
              {prefs.uiLang === 'en' && selectedToken.token.gloss && selectedToken.token.gloss_en && (
                <div style={{ fontSize: '0.82rem', color: 'var(--ink-faint)', marginTop: 2 }}>
                  ΕΛ: {selectedToken.token.gloss}
                </div>
              )}
              {prefs.uiLang === 'el' && selectedToken.token.gloss_en && (
                <div style={{ fontSize: '0.82rem', color: 'var(--ink-faint)', marginTop: 2 }}>
                  EN: {selectedToken.token.gloss_en}
                </div>
              )}
            </div>
            <button
              type="button"
              className="icon-btn compact"
              onClick={() => setSelectedToken(null)}
              aria-label={t.close}
            >
              <X size={16} />
            </button>
          </div>

          <div className="word-drawer-actions">
            <button
              type="button"
              className="chip-btn"
              onClick={() => playSentenceByNum(selectedToken.sentence.n, false)}
            >
              <Volume2 size={14} /> {t.playSentence}
            </button>
            {(() => {
              const cleanW = selectedToken.token.lemma || selectedToken.token.t.replace(/[.,!?;:¡¿«»]/g, '');
              const key = `${story.lang}:${cleanW}`;
              const saved = isWordSaved(key);
              return (
                <button
                  type="button"
                  className={`chip-btn ${saved ? 'active' : ''}`}
                  onClick={() =>
                    toggleSaveWord({
                      key,
                      word: cleanW,
                      lang: story.lang,
                      py: selectedToken.token.py,
                      lemma: selectedToken.token.lemma,
                      el: selectedToken.token.gloss || '',
                      en: selectedToken.token.gloss_en || selectedToken.token.gloss || '',
                      storyId: story.id,
                    })
                  }
                >
                  {saved ? <BookmarkCheck size={14} /> : <Bookmark size={14} />}
                  <span>{saved ? t.savedWord : t.saveWord}</span>
                </button>
              );
            })()}
          </div>
        </div>
      )}
    </main>
  );
};
