import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Check,
  Headphones,
  Pause,
  Play,
  RotateCcw,
  Sliders,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import { useWordCard } from '../state/WordCardContext';
import { getDict } from '../i18n';
import { levelCoverUrl, localDataUrl, storyAudioUrl, storyImageUrl } from '../config';
import { loadLanguageDict } from '../data/dictStore';
import { soundscapeEngine } from '../audio/SoundscapeEngine';
import { ExerciseEngine } from '../components/ExerciseEngine';
import {
  LEVEL_CLOTH,
  LEVEL_CODES,
  formatTime,
  hyphenateGreek,
  localizeText,
  paperLabel,
  spriteCellStyle,
  typewriterQuotes,
} from '../utils/textHelpers';
import type { LevelData, PaperKind, Sentence, Story, Token } from '../types';

const SPEED_OPTIONS = [0.5, 0.75, 0.9, 1, 1.15, 1.25, 1.5];

const LEAD_PUNCT_RE = /^([¡¿«“"'(\[]+)/;
const TRAIL_PUNCT_RE = /([.,!?;:»”"')\]。，！？、：；…]+)$/;

function splitTokenPunct(raw: string): { pre: string; word: string; post: string } {
  let s = raw;
  let pre = '';
  let post = '';
  const lm = s.match(LEAD_PUNCT_RE);
  if (lm) {
    pre = lm[1];
    s = s.slice(pre.length);
  }
  const tm = s.match(TRAIL_PUNCT_RE);
  if (tm) {
    post = tm[1];
    s = s.slice(0, s.length - post.length);
  }
  return { pre, word: s, post };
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
  const { registerPlaySentence, hideWordCard } = useWordCard();
  const t = getDict(prefs.uiLang);

  const [level, setLevel] = useState<LevelData | null>(null);
  const [paperOverride, setPaperOverride] = useState<PaperKind | null>(null);
  const [activeTab, setActiveTab] = useState<'story' | 'vocab' | 'grammar' | 'questions' | 'exercise'>('story');
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [mixerOpen, setMixerOpen] = useState(false);
  const [revealedAnswers, setRevealedAnswers] = useState<Record<number, boolean>>({});

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const stopAtRef = useRef<number | null>(null);
  const rafRef = useRef<number>(0);

  useEffect(() => {
    setLevel(null);
    fetch(localDataUrl(`/data/levels/${levelId}.json`), { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: LevelData | null) => setLevel(d))
      .catch(() => setLevel(null));
  }, [levelId]);

  const story: Story | undefined = useMemo(
    () => level?.stories.find((s) => s.n === num),
    [level, num]
  );

  useEffect(() => {
    if (!story) return;
    const chTitle = localizeText(prefs.uiLang, story.title_el, story.title_en || story.title_el);
    document.title = `${story.title} · ${chTitle} · Chispañol`;
  }, [story, prefs.uiLang]);

  // Lazy-load full R2 dictionary shards for this story's language
  useEffect(() => {
    if (level?.lang) {
      loadLanguageDict(level.lang);
    }
  }, [level?.lang]);

  const prevStory = useMemo(() => level?.stories.find((s) => s.n === num - 1), [level, num]);
  const nextStory = useMemo(() => level?.stories.find((s) => s.n === num + 1), [level, num]);
  const cue = story ? soundscapes?.stories?.[story.id] : undefined;

  // Reset per-chapter state
  useEffect(() => {
    window.scrollTo(0, 0);
    hideWordCard();
    setPaperOverride(null);
    setIsPlaying(false);
    setCurrentTime(0);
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
  }, [levelId, story?.id, hideWordCard, markStoryVisited]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = prefs.playbackRate;
    }
  }, [prefs.playbackRate]);

  // Lock-screen / Android MediaSession metadata
  useEffect(() => {
    if (!story || !('mediaSession' in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: story.title,
      artist: `Chispañol, ${story.level}`,
      album: level ? localizeText(prefs.uiLang, level.title, level.title_en || level.title) : story.level,
      artwork: [
        { src: storyImageUrl(levelId, story.n), sizes: '1024x585', type: 'image/webp' },
        { src: levelCoverUrl(levelId), sizes: '720x411', type: 'image/webp' },
      ],
    });
    navigator.mediaSession.setActionHandler('play', () => audioRef.current?.play());
    navigator.mediaSession.setActionHandler('pause', () => audioRef.current?.pause());
  }, [story, level, levelId, prefs.uiLang]);

  // 60fps karaoke & SFX loop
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
      const timed = se.tokens
        .filter((tk) => typeof tk.s === 'number' && typeof tk.e === 'number')
        .map((tk) => [tk.s!, tk.e!]);
      if (!timed.length) return;
      const start = Math.max(0, timed[0][0] - 0.05);
      const end = timed[timed.length - 1][1] + 0.12;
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

  // Allow pinned WordIndexCard to trigger sentence playback
  useEffect(() => {
    registerPlaySentence((sn) => playSentenceByNum(sn, false));
    return () => registerPlaySentence(null);
  }, [registerPlaySentence, playSentenceByNum]);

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
      <main className="reading">
        <div className="wrap" style={{ paddingBlock: 48, color: 'var(--soft)' }}>
          {localizeText(prefs.uiLang, 'Φόρτωση...', 'Loading...')}
        </div>
      </main>
    );
  }

  const isZh = story.lang === 'zh';
  const langAttr = isZh ? 'zh-Hans' : 'es';
  const activePaper: PaperKind = paperOverride || story.paper || 'b';
  const code = LEVEL_CODES[levelId] || story.level;
  const bookTitle = localizeText(prefs.uiLang, level.title, level.title_en || level.title);
  const transTitle = localizeText(prefs.uiLang, story.title_el, story.title_en || story.title_el);
  const formLabel = localizeText(prefs.uiLang, story.form, story.form_en || story.form);
  const metaLine = localizeText(prefs.uiLang, story.meta, story.meta_en || story.meta);
  const openPrompt = localizeText(prefs.uiLang, story.open || '', story.open_en || story.open || '');
  const isRead = progress.readStories.includes(story.id);
  const sceneSummary = cue
    ? `${t.sceneLabels[cue.amb] || cue.amb}, ${t.sceneLabels[cue.mus] || cue.mus}`
    : t.soundscapeOn;

  const renderTokens = (se: Sentence) => {
    const toks = se.tokens || [];
    if (toks.length === 0) return se.text;
    return toks.map((tk: Token, ti: number) => {
      const { pre, word, post } = isZh ? { pre: '', word: tk.t, post: '' } : splitTokenPunct(tk.t);
      const isGlossable = Boolean(word && (tk.gloss || tk.gloss_en || tk.py || tk.lemma));
      const isKaraoke =
        isPlaying &&
        typeof tk.s === 'number' &&
        typeof tk.e === 'number' &&
        currentTime >= tk.s - 0.03 &&
        currentTime <= tk.e + 0.06;
      const dictKey = isZh ? `zh:${word}` : `es:${(tk.lemma || word).toLowerCase()}`;
      const extra = isZh ? tk.py || '' : tk.tense || '';
      const addSpace = !isZh && ti < toks.length - 1;
      const showPy = isZh && Boolean(tk.py) && prefs.pinyinMode === 'all';

      if (!isGlossable) {
        return (
          <React.Fragment key={ti}>
            <span className={isKaraoke ? 'w karaoke' : undefined}>{tk.t}</span>
            {addSpace ? ' ' : ''}
          </React.Fragment>
        );
      }

      const wNode = (
        <span
          className={`w${isKaraoke ? ' karaoke' : ''}`}
          role="button"
          tabIndex={ti === 0 ? 0 : -1}
          data-k={dictKey}
          data-x={extra}
          data-form={word}
          data-el={tk.gloss || ''}
          data-en={tk.gloss_en || tk.gloss || ''}
          data-sid={story.id}
          data-sn={se.n}
        >
          {word}
        </span>
      );

      return (
        <React.Fragment key={ti}>
          {pre}
          {showPy ? (
            <span className="tok-rub">
              <span className="py">{tk.py}</span>
              {wNode}
            </span>
          ) : (
            wNode
          )}
          {post}
          {addSpace ? ' ' : ''}
        </React.Fragment>
      );
    });
  };

  const renderTranslatedText = (se: Sentence, forPaper: PaperKind) => {
    const raw = localizeText(prefs.uiLang, se.el, se.en || se.el);
    if (forPaper === 't') return typewriterQuotes(raw);
    if (forPaper === 'n') return hyphenateGreek(raw, prefs.uiLang);
    return raw;
  };

  const firstOrigStartsWithLetter = Boolean(
    story.sentences[0] && /^\p{L}/u.test(story.sentences[0].text || '')
  );
  const firstTransStartsWithLetter = Boolean(
    story.sentences[0] &&
      /^\p{L}/u.test(localizeText(prefs.uiLang, story.sentences[0].el, story.sentences[0].en || story.sentences[0].el))
  );

  const imgUrl = storyImageUrl(levelId, story.n);
  const byline = `${formLabel}. ${bookTitle}, ${t.chapterWord}\u00a0${story.n}. ${metaLine}`;

  const renderSentPlayAfter = (sentNum: number) => (
    <button
      type="button"
      className="sent-play after"
      aria-label={`${t.playSentence} ${sentNum}`}
      title={t.playSentence}
      onClick={() => playSentenceByNum(sentNum, false)}
    >
      <Headphones size={12} />
    </button>
  );

  const renderSheet = () => {
    if (activePaper === 't') {
      return (
        <article className="sheet typed" data-show={prefs.showMode}>
          <figure>
            <img
              className="art"
              src={imgUrl}
              alt={transTitle}
              width={1024}
              height={585}
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).src = levelCoverUrl(levelId);
              }}
            />
          </figure>
          <p className="orig" lang={langAttr}>
            {story.title}
          </p>
          <h2>{transTitle}</h2>
          <p className="by">{byline}</p>
          <div className="lines">
            {story.sentences.map((se) => {
              const isAct = activeSentenceNum === se.n;
              return (
                <div key={se.n} className={`sent-row${isAct ? ' playing' : ''}`}>
                  <span className="o s" lang={langAttr} data-s={se.n}>
                    <button
                      type="button"
                      className="sent-play"
                      aria-label={`${t.playSentence} ${se.n}`}
                      title={t.playSentence}
                      onClick={() => playSentenceByNum(se.n, false)}
                    >
                      <Headphones size={12} />
                    </button>
                    <span className="in">{renderTokens(se)}</span>
                  </span>
                  <span className="t s" data-s={se.n}>
                    {prefs.showMode === 't' && (
                      <button
                        type="button"
                        className="sent-play"
                        aria-label={`${t.playSentence} ${se.n}`}
                        title={t.playSentence}
                        onClick={() => playSentenceByNum(se.n, false)}
                      >
                        <Headphones size={12} />
                      </button>
                    )}
                    <span className="in">{renderTranslatedText(se, 't')}</span>
                  </span>
                </div>
              );
            })}
          </div>
        </article>
      );
    }

    if (activePaper === 'n') {
      return (
        <article className="sheet news" data-show={prefs.showMode}>
          <h2 className="news-h xl">{transTitle}</h2>
          <p className="orig" lang={langAttr}>
            {story.title}
          </p>
          <p className="by">{byline}</p>
          <figure>
            <img
              className="art"
              src={imgUrl}
              alt={transTitle}
              width={1024}
              height={585}
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).src = levelCoverUrl(levelId);
              }}
            />
          </figure>
          <div className="cols o" lang={langAttr}>
            {story.sentences.map((se) => {
              const isAct = activeSentenceNum === se.n;
              return (
                <p key={se.n} className={`o s${isAct ? ' playing' : ''}`} data-s={se.n}>
                  <span className="in">{renderTokens(se)}</span>
                  {renderSentPlayAfter(se.n)}
                </p>
              );
            })}
          </div>
          <p className="fold">{t.belowFold}</p>
          <div className="cols t">
            {story.sentences.map((se) => {
              const isAct = activeSentenceNum === se.n;
              return (
                <p key={se.n} className={`t s${isAct ? ' playing' : ''}`} data-s={se.n}>
                  <span className="in">{renderTranslatedText(se, 'n')}</span>
                  {prefs.showMode === 't' && renderSentPlayAfter(se.n)}
                </p>
              );
            })}
          </div>
        </article>
      );
    }

    // Book spread (.book)
    const pLeft = story.n * 4 + 2;
    return (
      <article
        className="sheet book"
        style={{ ['--cloth' as any]: LEVEL_CLOTH[levelId] || '#8c2f18' }}
        data-show={prefs.showMode}
      >
        <p className="head">
          <span>{bookTitle}</span>
          <span>{formLabel}</span>
        </p>
        <figure className="plate">
          <img
            className="art"
            src={imgUrl}
            alt={transTitle}
            width={1024}
            height={585}
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).src = levelCoverUrl(levelId);
            }}
          />
        </figure>
        <div className="pairs">
          <div>
            <p className="th o orig" lang={langAttr}>
              {story.title}
            </p>
            <h2 className="th t">{transTitle}</h2>
          </div>
          {story.sentences.map((se, i) => {
            const isAct = activeSentenceNum === se.n;
            const origFirstCls = i === 0 && firstOrigStartsWithLetter ? ' first' : '';
            const transFirstCls = i === 0 && firstTransStartsWithLetter ? ' first' : '';
            return (
              <div key={se.n}>
                <p className={`o s${origFirstCls}${isAct ? ' playing' : ''}`} lang={langAttr} data-s={se.n}>
                  <span className="in">{renderTokens(se)}</span>
                  {renderSentPlayAfter(se.n)}
                </p>
                <p className={`t s${transFirstCls}${isAct ? ' playing' : ''}`} data-s={se.n}>
                  <span className="in">{renderTranslatedText(se, 'b')}</span>
                  {prefs.showMode === 't' && renderSentPlayAfter(se.n)}
                </p>
              </div>
            );
          })}
        </div>
        <p className="foot">
          <span>{pLeft}</span>
          <span>{pLeft + 1}</span>
        </p>
      </article>
    );
  };

  return (
    <main className="reading">
      <div className="wrap">
        <div className="crumbs">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 14px', alignItems: 'center' }}>
            <Link to={`/level/${levelId}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, textDecoration: 'none' }}>
              <ArrowLeft size={15} /> {bookTitle} ({code})
            </Link>
            <span style={{ color: 'var(--soft)' }}>/</span>
            <span style={{ fontFamily: 'var(--type)', fontSize: 14 }}>
              {t.chapterWord} {story.n}
            </span>
          </div>

          <button
            type="button"
            className={`mini-btn${isRead ? ' active' : ''}`}
            onClick={() => toggleStoryRead(story.id)}
          >
            <Check size={14} /> {isRead ? t.markedRead : t.markRead}
          </button>
        </div>

        {/* Hidden HTML5 Narration Audio */}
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

        {/* Sticky Editorial Audio Bar with native <select> speed dropdown */}
        <section className="audio-strip" aria-label={localizeText(prefs.uiLang, 'Αναπαραγωγή ήχου', 'Audio player')}>
          <div className="audio-main">
            <button
              type="button"
              className="audio-play-btn"
              onClick={togglePlay}
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? <Pause size={18} /> : <Play size={18} style={{ marginLeft: 2 }} />}
            </button>

            <div className="audio-scrubber">
              <input
                type="range"
                min={0}
                max={duration || story.duration || 1}
                step={0.05}
                value={currentTime}
                onChange={(e) => handleSeek(Number(e.target.value))}
                aria-label={localizeText(prefs.uiLang, 'Θέση αναπαραγωγής', 'Playback position')}
              />
              <span className="audio-time">
                {formatTime(currentTime)} / {formatTime(duration || story.duration)}
              </span>
            </div>

            <div className="audio-controls">
              <button
                type="button"
                className="mini-btn"
                onClick={() => handleSeek(Math.max(0, currentTime - 5))}
                aria-label="-5s"
                title="-5s"
              >
                <RotateCcw size={13} /> -5s
              </button>

              <select
                className="speed-select"
                aria-label={t.speed}
                value={String(prefs.playbackRate)}
                onChange={(e) => updatePrefs({ playbackRate: Number(e.target.value) })}
              >
                {SPEED_OPTIONS.map((sp) => (
                  <option key={sp} value={String(sp)}>
                    {sp}x
                  </option>
                ))}
              </select>

              <button
                type="button"
                className={`mini-btn${prefs.soundscape.enabled ? ' active' : ''}`}
                onClick={() => updateSoundscape({ enabled: !prefs.soundscape.enabled })}
                title={sceneSummary}
              >
                {prefs.soundscape.enabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
                <span>{prefs.soundscape.enabled ? t.soundscapeOn : t.soundscapeOff}</span>
              </button>

              <button
                type="button"
                className={`mini-btn${mixerOpen ? ' active' : ''}`}
                aria-expanded={mixerOpen}
                onClick={() => setMixerOpen((o) => !o)}
              >
                <Sliders size={14} />
                <span className="hide-xs">{t.mixer}</span>
              </button>
            </div>
          </div>

          {mixerOpen && (
            <div className="mixer-panel">
              <div className="mixer-ch">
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
              <div className="mixer-ch">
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
              <div className="mixer-ch">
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

        {/* Paper, Display Mode & Pinyin switches */}
        <div className="toolbar" style={{ marginTop: 0, marginBottom: 18 }}>
          <div className="switch" role="group" aria-label={localizeText(prefs.uiLang, 'Χαρτί', 'Paper')}>
            {(['t', 'n', 'b'] as const).map((pk) => (
              <button
                key={pk}
                type="button"
                aria-pressed={activePaper === pk}
                onClick={() => setPaperOverride(pk)}
              >
                {paperLabel(pk, prefs.uiLang)}
              </button>
            ))}
          </div>

          <div className="switch" role="group" aria-label={localizeText(prefs.uiLang, 'Εμφάνιση', 'Display')}>
            <button
              type="button"
              aria-pressed={prefs.showMode === 't'}
              onClick={() => updatePrefs({ showMode: 't' })}
            >
              {t.showTrans}
            </button>
            <button
              type="button"
              aria-pressed={prefs.showMode === 'b'}
              onClick={() => updatePrefs({ showMode: 'b' })}
            >
              {t.showBoth}
            </button>
            <button
              type="button"
              aria-pressed={prefs.showMode === 'o'}
              onClick={() => updatePrefs({ showMode: 'o' })}
            >
              {t.showOrig}
            </button>
          </div>

          {isZh && (
            <div className="switch" role="group" aria-label={t.pinyin}>
              <button
                type="button"
                aria-pressed={prefs.pinyinMode === 'all'}
                onClick={() => updatePrefs({ pinyinMode: 'all' })}
              >
                {t.pinyin}: {t.pinyinAll}
              </button>
              <button
                type="button"
                aria-pressed={prefs.pinyinMode === 'off'}
                onClick={() => updatePrefs({ pinyinMode: 'off' })}
              >
                {t.pinyinOff}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Door crack & chosen reading paper */}
      <div className="crack" />
      <div className="under">
        <div className="wrap paperwrap">{renderSheet()}</div>
      </div>

      {/* Study sections below the paper */}
      <div className="wrap">
        <section className="study-panel">
          <div className="switch" role="tablist" style={{ flexWrap: 'wrap' }}>
            <button
              type="button"
              role="tab"
              aria-pressed={activeTab === 'story'}
              aria-selected={activeTab === 'story'}
              onClick={() => setActiveTab('story')}
            >
              {t.tabStory}
            </button>
            <button
              type="button"
              role="tab"
              aria-pressed={activeTab === 'vocab'}
              aria-selected={activeTab === 'vocab'}
              onClick={() => setActiveTab('vocab')}
            >
              {t.tabVocab} ({story.vocab?.length || 0})
            </button>
            <button
              type="button"
              role="tab"
              aria-pressed={activeTab === 'grammar'}
              aria-selected={activeTab === 'grammar'}
              onClick={() => setActiveTab('grammar')}
            >
              {t.tabGrammar} ({story.grammar?.length || 0})
            </button>
            <button
              type="button"
              role="tab"
              aria-pressed={activeTab === 'questions'}
              aria-selected={activeTab === 'questions'}
              onClick={() => setActiveTab('questions')}
            >
              {t.tabQuestions}
            </button>
            {story.exercise && (
              <button
                type="button"
                role="tab"
                aria-pressed={activeTab === 'exercise'}
                aria-selected={activeTab === 'exercise'}
                onClick={() => setActiveTab('exercise')}
              >
                {t.tabExercise}
              </button>
            )}
          </div>

          {activeTab === 'vocab' && (
            <div className="study-box">
              <div className="vocab-grid">
                {(story.vocab || []).map((v, idx) => {
                  const key = `${story.lang}:${v.w}`;
                  const saved = isWordSaved(key);
                  return (
                    <div key={idx} className="vocab-row">
                      <div>
                        <div>
                          <strong
                            className={isZh ? 'zh' : 'es'}
                            lang={langAttr}
                            style={{ fontSize: isZh ? 21 : 17, fontFamily: isZh ? 'var(--kai)' : 'var(--book)' }}
                          >
                            {v.w}
                          </strong>{' '}
                          {v.py && (
                            <span style={{ fontFamily: 'var(--type)', fontSize: 13.5, color: 'var(--soft)' }}>
                              {v.py}
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: 14.5 }}>
                          {localizeText(prefs.uiLang, v.el, v.en || v.el)}
                        </div>
                      </div>
                      <button
                        type="button"
                        className={`mini-btn${saved ? ' active' : ''}`}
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
                        {saved ? <BookmarkCheck size={14} /> : <Bookmark size={14} />}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'grammar' && (
            <div className="study-box">
              {(story.grammar || []).map((g, idx) => (
                <div key={idx} className="grammar-row">
                  <div className="grammar-pat">
                    {localizeText(prefs.uiLang, g.p, g.p_en || g.p)}
                  </div>
                  <p>{localizeText(prefs.uiLang, g.el, g.en || g.el)}</p>
                </div>
              ))}
            </div>
          )}

          {activeTab === 'questions' && (
            <div className="study-box">
              {(story.questions || []).map((q, idx) => (
                <div key={idx} className="qa-row">
                  <div
                    className={isZh ? 'zh' : 'es'}
                    lang={langAttr}
                    style={{ fontWeight: 600, fontSize: isZh ? 19 : 17.5 }}
                  >
                    {q.q}
                  </div>
                  {q.q_py && (
                    <div style={{ fontFamily: 'var(--type)', fontSize: 13.5, color: 'var(--soft)' }}>
                      {q.q_py}
                    </div>
                  )}
                  <div style={{ color: 'var(--soft)', marginTop: 4 }}>
                    {localizeText(prefs.uiLang, q.q_el, q.q_en || q.q_el)}
                  </div>
                  <div style={{ marginTop: 10 }}>
                    <button
                      type="button"
                      className="mini-btn"
                      onClick={() => setRevealedAnswers((p) => ({ ...p, [idx]: !p[idx] }))}
                    >
                      {revealedAnswers[idx] ? t.hideAnswer : t.showAnswer}
                    </button>
                    {revealedAnswers[idx] && (
                      <div style={{ marginTop: 8, color: 'var(--ok)', fontWeight: 600 }}>
                        <span lang={langAttr}>{q.a}</span>
                        {q.a_py && (
                          <span style={{ fontFamily: 'var(--type)', marginLeft: 8, fontWeight: 400 }}>
                            {q.a_py}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))}
              {openPrompt && (
                <div className="qa-row" style={{ borderTop: '1.5px solid var(--ink)', marginTop: 8, paddingTop: 14 }}>
                  <div style={{ font: '700 14px/1.2 var(--head)', marginBottom: 4 }}>{t.openPromptTitle}</div>
                  <p>{openPrompt}</p>
                </div>
              )}
            </div>
          )}

          {activeTab === 'exercise' && (
            <ExerciseEngine
              key={story.id}
              story={story}
              uiLang={prefs.uiLang}
              onPlaySentence={playSentenceByNum}
              onComplete={() => markExerciseComplete(story.id)}
            />
          )}
        </section>

        {/* Neighbouring chapter rows */}
        <nav className="neighbours" aria-label={t.neighbourChapters}>
          <div>
            {prevStory && (
              <Link to={`/story/${levelId}/${prevStory.n}`} className="row">
                <u
                  className={`tile sh-${levelId} art`}
                  style={spriteCellStyle(levelId, prevStory.n, level.stories.length)}
                />
                <span>
                  <b>{localizeText(prefs.uiLang, prevStory.title_el, prevStory.title_en || prevStory.title_el)}</b>
                  <span className="orig" lang={langAttr}>
                    {prevStory.title}
                  </span>
                  <small>
                    {code}, {t.chapterWord} {prevStory.n}
                  </small>
                </span>
              </Link>
            )}
          </div>
          <div>
            {nextStory && (
              <Link to={`/story/${levelId}/${nextStory.n}`} className="row">
                <u
                  className={`tile sh-${levelId} art`}
                  style={spriteCellStyle(levelId, nextStory.n, level.stories.length)}
                />
                <span>
                  <b>{localizeText(prefs.uiLang, nextStory.title_el, nextStory.title_en || nextStory.title_el)}</b>
                  <span className="orig" lang={langAttr}>
                    {nextStory.title}
                  </span>
                  <small>
                    {code}, {t.chapterWord} {nextStory.n}
                  </small>
                </span>
              </Link>
            )}
          </div>
        </nav>
      </div>
    </main>
  );
};
