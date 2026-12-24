import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../state/AppContext';
import { getDict } from '../i18n';
import { getWordCard, loadLanguageDict } from '../data/dictStore';
import { levelCoverUrl, localDataUrl, storyImageUrl } from '../config';
import { NameplateSvg } from '../components/NameplateSvg';
import { searchBilingualWords } from '../components/SearchDialog';
import {
  LEVEL_CLOTH,
  LEVEL_CODES,
  LEVEL_HEIGHT,
  WHO_MAP,
  flatSearch,
  formatTodayDate,
  hyphenateGreek,
  localizeText,
  spriteCellStyle,
} from '../utils/textHelpers';
import type { CatalogLevel, FrontStoryData, LevelData, PaperKind, StoryLang, UiLang } from '../types';

type IndexRow = [string, string, string, string, string, PaperKind, number];
type Index726 = Record<string, IndexRow[]>;

const SHELF_ORDER = ['a1', 'a2', 'b1', 'b2', 'c1', 'c2', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'h7', 'h8', 'h9'];
const SAMPLE_ID: Record<StoryLang, string> = { zh: 'h9-06', es: 'b1-01' };

const CLUES: Record<string, [string, string]> = {
  ADUANA: ['Εκεί που σου ανοίγουν τη βαλίτσα', 'Where they open your suitcase'],
  TSUNAMI: ['Γιγαντιαίο κύμα', 'Gigantic wave'],
  BUTANO: ['Αέριο της φιάλης', 'Gas in the cylinder'],
  MUTUO: ['Που δίνεται και παίρνεται', 'Given and received'],
  COSMOS: ['Όλα όσα υπάρχουν', 'Everything that exists'],
  BRUMA: ['Ελαφριά ομίχλη στη θάλασσα', 'Light fog at sea'],
  SETA: ['Μανιτάρι που τρώγεται', 'Edible mushroom'],
  SUITE: ['Ακριβό δωμάτιο ξενοδοχείου', 'Expensive hotel room'],
  NETO: ['Βάρος χωρίς συσκευασία', 'Weight without packaging'],
  MUSA: ['Ελληνική θεότητα που εμπνέει τον ποιητή', 'Greek deity who inspires the poet'],
  SUMO: ['Ιαπωνική πάλη', 'Japanese wrestling'],
  MATA: ['Χαμηλό φυτό, θάμνος', 'Low plant, bush'],
  MUSLO: ['Μέρος του ποδιού', 'Part of the leg'],
  MOSTO: ['Χυμός σταφυλιού που δεν έχει ζυμωθεί', 'Unfermented grape juice'],
  ISLAM: ['Θρησκεία με ιερό βιβλίο το Κοράνι', 'Religion whose book is the Quran'],
};

const isZhId = (id: string) => id.startsWith('h');

function routeOf(id: string): string {
  const [b, n] = id.split('-');
  return `/story/${b}/${Number(n)}`;
}

function atLabel(id: string, lang: UiLang): string {
  const [b, n] = id.split('-');
  const code = (LEVEL_CODES[b] || b.toUpperCase()).replace(' ', '\u00a0');
  return `${code}, ${lang === 'el' ? 'κεφάλαιο' : 'chapter'}\u00a0${Number(n)}`;
}

function pagesLabel(n: number, lang: UiLang): string {
  return `${n} ${n === 1 ? (lang === 'el' ? 'ιστορία' : 'story') : (lang === 'el' ? 'ιστορίες' : 'stories')}`;
}

function renderCuratedTokens(
  id: string,
  toks: (string | [string, string, string])[],
  dictVersion: number
): React.ReactNode {
  const prefix = isZhId(id) ? 'zh:' : 'es:';
  void dictVersion;
  return toks.map((x, i) => {
    if (typeof x === 'string') return x;
    const [surface, lemma, extra] = x;
    const hasCard = Boolean(getWordCard(prefix + lemma));
    if (!hasCard) return surface;
    return (
      <span
        key={`${i}-${lemma}`}
        className="w"
        role="button"
        tabIndex={-1}
        data-k={prefix + lemma}
        data-x={extra}
        data-form={surface}
        data-sid={id}
      >
        {surface}
      </span>
    );
  });
}

function renderWho(speaker: string, isOriginal: boolean, lang: UiLang): React.ReactNode {
  if (!speaker) return null;
  const label = isOriginal || !WHO_MAP[speaker] ? speaker : localizeText(lang, WHO_MAP[speaker][0], WHO_MAP[speaker][1]);
  return <b className="who">{label}</b>;
}

export const HomePage: React.FC = () => {
  const { prefs, updatePrefs, catalog, dictMeta, dictVersion, progress, words, loadWords, isNight } = useApp();
  const t = getDict(prefs.uiLang);
  const lang = prefs.uiLang;

  const [frontStories, setFrontStories] = useState<Record<string, FrontStoryData>>({});
  const [frontLoaded, setFrontLoaded] = useState(false);
  const [index726, setIndex726] = useState<Index726 | null>(null);
  const [selectedBook, setSelectedBook] = useState<string>('h9');
  const [selectedUnit, setSelectedUnit] = useState<number>(0);
  const [sampleLang, setSampleLang] = useState<StoryLang>('zh');
  const [peekTarget, setPeekTarget] = useState<{ bookId: string; unitIdx: number } | null>(null);

  const [paperFilter, setPaperFilter] = useState<'' | PaperKind>('');
  const [tongueFilter, setTongueFilter] = useState<'' | StoryLang>('');
  const [searchQ, setSearchQ] = useState('');
  const [maxRows, setMaxRows] = useState(24);

  const [solvedClues, setSolvedClues] = useState<Set<string>>(() => new Set(['MUSA', 'COSMOS', 'SUITE', 'ISLAM']));
  const [hoverClue, setHoverClue] = useState<string | null>(null);

  const caseRef = useRef<HTMLDivElement>(null);
  const pulledRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.title = lang === 'el' ? 'Chispañol κάτω από την πόρτα' : 'Chispañol under the door';
  }, [lang]);

  useEffect(() => {
    fetch(localDataUrl('/data/front-stories.json'), { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : {}))
      .then((d: Record<string, FrontStoryData>) => {
        setFrontStories(d);
        setFrontLoaded(true);
      })
      .catch(() => setFrontLoaded(true));
    fetch(localDataUrl('/data/index-726.json'), { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: Index726 | null) => setIndex726(d))
      .catch(() => {});
  }, []);

  // Defensive fallback: if #inside sampleStory has no lines in front-stories.json, hydrate from level JSON
  useEffect(() => {
    if (!frontLoaded) return;
    const sid = SAMPLE_ID[sampleLang];
    if (frontStories[sid]?.lines?.length || dictMeta?.front?.[sid]?.lines?.length) return;
    const [lvl, nStr] = sid.split('-');
    const targetNum = Number(nStr);
    loadLanguageDict(sampleLang);
    fetch(localDataUrl(`/data/levels/${lvl}.json`), { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : null))
      .then((lv: LevelData | null) => {
        const st = lv?.stories.find((s) => s.n === targetNum);
        if (!st) return;
        const zh = st.lang === 'zh';
        const lines: FrontStoryData['lines'] = st.sentences.slice(0, 6).map((se) => {
          const toks: (string | [string, string, string])[] = [];
          (se.tokens || []).forEach((tk, idx) => {
            const lemma = zh ? tk.t : (tk.lemma || tk.t).toLowerCase();
            const extra = zh ? tk.py || '' : tk.tense || '';
            if (tk.gloss || tk.gloss_en || tk.py || tk.lemma) {
              toks.push([tk.t, lemma, extra]);
            } else {
              toks.push(tk.t);
            }
            if (!zh && idx < (se.tokens?.length || 0) - 1) toks.push(' ');
          });
          return ['', toks.length ? toks : [se.text], se.el, se.en || se.el];
        });
        setFrontStories((prev) => ({
          ...prev,
          [sid]: { tt: [st.title], lines },
        }));
      })
      .catch(() => {});
  }, [frontLoaded, sampleLang, frontStories, dictMeta]);

  // Load bilingual word search dictionary once user types a query in #all (2+ chars or any Hanzi)
  useEffect(() => {
    const qt = searchQ.trim();
    if ((qt.length >= 2 || /[\u3400-\u9fff]/.test(qt)) && !words) {
      loadWords();
    }
  }, [searchQ, words, loadWords]);

  const orderedBooks = useMemo(() => {
    const map = new Map<string, CatalogLevel>();
    for (const c of catalog) map.set(c.id, c);
    return SHELF_ORDER.map((id) => map.get(id)).filter(Boolean) as CatalogLevel[];
  }, [catalog]);

  const totalTomes = useMemo(
    () => orderedBooks.reduce((acc, b) => acc + (b.units?.length || 1), 0),
    [orderedBooks]
  );

  // Auto-fit vertical typography on all 89 volume spines (.vol) and narrow-screen book spines (.spine)
  useEffect(() => {
    const fitSpines = () => {
      const container = caseRef.current;
      if (!container) return;

      const vols = Array.from(container.querySelectorAll<HTMLSpanElement>('.vol .ti span')).filter(
        (x) => x.offsetParent !== null
      );
      vols.forEach((x) => {
        x.style.fontSize = '16px';
      });
      const measures = vols.map((x) => {
        const p = x.parentElement!;
        return [x, p.clientWidth, p.clientHeight, x.offsetHeight] as const;
      });
      measures.forEach(([x, w, h, len]) => {
        if (!w || !h || !len) return;
        x.style.fontSize = `${Math.max(11, Math.min(18, w * 0.74, (16 * h) / len)).toFixed(1)}px`;
      });

      const r = document.createRange();
      container.querySelectorAll<HTMLSpanElement>('.spine .ti span').forEach((el) => {
        const parent = el.parentElement;
        if (!parent || !parent.clientWidth) return;
        let f = 27;
        let rect: DOMRect;
        r.selectNodeContents(el);
        do {
          el.style.fontSize = `${--f}px`;
          rect = r.getBoundingClientRect();
        } while (f > 11 && (rect.width > parent.clientWidth + 1 || rect.height > parent.clientHeight + 1));
      });
    };

    const raf = requestAnimationFrame(fitSpines);
    window.addEventListener('resize', fitSpines);
    document.fonts?.ready?.then(fitSpines);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', fitSpines);
    };
  }, [orderedBooks, index726, lang]);

  const getStoryMeta = (id: string) => {
    const [b, nStr] = id.split('-');
    const n = Number(nStr);
    const row = index726?.[b]?.[n - 1];
    const book = catalog.find((c) => c.id === b);
    const orig = row?.[0] || '';
    const title = row ? localizeText(lang, row[1], row[2]) : id;
    const form = row ? localizeText(lang, row[3], row[4]) : '';
    const zh = isZhId(id);
    const f = frontStories[id] || dictMeta?.front?.[id];
    return {
      id,
      b,
      n,
      zh,
      langAttr: zh ? 'zh-Hans' : 'es',
      orig,
      title,
      form,
      bookTitle: book ? localizeText(lang, book.title_el, book.title_en) : LEVEL_CODES[b] || b.toUpperCase(),
      tt: f?.tt || (orig ? [orig] : []),
      lines: f?.lines || [],
    };
  };

  const getLineText = (id: string, lineIdx: number): string => {
    const f = frontStories[id] || dictMeta?.front?.[id];
    const l = f?.lines?.[lineIdx];
    if (!l) return '';
    return hyphenateGreek(localizeText(lang, l[2], l[3]), lang);
  };

  const renderHeadline = (id: string, size: 'xl' | 'l' | 'm' | 'sm') => {
    const s = getStoryMeta(id);
    return (
      <>
        <h3 className={`news-h ${size}`}>
          <Link to={routeOf(id)}>{s.title}</Link>
        </h3>
        <p className="orig" lang={s.langAttr}>
          {renderCuratedTokens(id, s.tt, dictVersion)}
        </p>
        <p className="by">
          {s.form}. {atLabel(id, lang)}
        </p>
      </>
    );
  };

  const renderParas = (id: string, indices: number[]) =>
    indices.map((i) => {
      const txt = getLineText(id, i);
      return txt ? <p key={i}>{txt}</p> : null;
    });

  const renderAd = (id: string, lineIndices: number[]) => {
    const s = getStoryMeta(id);
    return (
      <div className="ad">
        <h4 className="news-h">
          <Link to={routeOf(id)}>{s.title}</Link>
        </h4>
        <p className="orig" lang={s.langAttr}>
          {renderCuratedTokens(id, s.tt, dictVersion)}
        </p>
        <p>{lineIndices.map((i) => getLineText(id, i)).filter(Boolean).join(' ')}</p>
      </div>
    );
  };

  // Crossword geometry from dictMeta.cross
  const crosswordView = useMemo(() => {
    const g = dictMeta?.cross;
    if (!g) return null;
    const sorted = [...g.words].sort((a, b) => a[1] - b[1] || a[2] - b[2]);
    const cellsMap: Record<string, { ch: string; w: string[] }> = {};
    const numMap: Record<string, number> = {};
    let no = 0;
    for (const [word, r, k, d] of sorted) {
      const key = `${r},${k}`;
      if (!numMap[key]) numMap[key] = ++no;
      [...word].forEach((ch, i) => {
        const q = d ? `${r + i},${k}` : `${r},${k + i}`;
        if (!cellsMap[q]) cellsMap[q] = { ch, w: [] };
        cellsMap[q].w.push(word);
      });
    }
    const cells: { key: string; ch?: string; w: string[]; num?: number }[] = [];
    for (let r = 0; r < g.h; r++) {
      for (let k = 0; k < g.w; k++) {
        const q = `${r},${k}`;
        const x = cellsMap[q];
        cells.push({ key: q, ch: x?.ch, w: x?.w || [], num: numMap[q] });
      }
    }
    return { w: g.w, sorted, cells, numMap };
  }, [dictMeta?.cross]);

  // All 726 unified list (interleaved across books)
  const allRows = useMemo(() => {
    if (!index726) return [];
    const list: { id: string; b: string; n: number; row: IndexRow; order: number; zh: boolean; searchStr: string }[] = [];
    SHELF_ORDER.forEach((b, k) => {
      const rows = index726[b] || [];
      const code = LEVEL_CODES[b] || b.toUpperCase();
      rows.forEach((row, i) => {
        list.push({
          id: `${b}-${String(i + 1).padStart(2, '0')}`,
          b,
          n: i + 1,
          row,
          order: i * 100 + ((k * 7) % 15),
          zh: b.startsWith('h'),
          searchStr: flatSearch([row[0], row[1], row[2], row[3], row[4], code].join(' ')),
        });
      });
    });
    list.sort((a, b) => a.order - b.order);
    return list;
  }, [index726]);

  const filteredAll = useMemo(() => {
    const q = flatSearch(searchQ.trim());
    return allRows.filter(
      (x) =>
        (!paperFilter || x.row[5] === paperFilter) &&
        (!tongueFilter || x.zh === (tongueFilter === 'zh')) &&
        (!q || x.searchStr.includes(q))
    );
  }, [allRows, paperFilter, tongueFilter, searchQ]);

  const wordHits = useMemo(() => {
    const qt = searchQ.trim();
    if (!words || (qt.length < 2 && !/[\u3400-\u9fff]/.test(qt))) return [];
    return searchBilingualWords(words, searchQ).slice(0, 8);
  }, [words, searchQ]);

  const handleSelectVolume = (bookId: string, unitIdx = 0, shouldScroll = true) => {
    setSelectedBook(bookId);
    setSelectedUnit(unitIdx);
    const nextLang: StoryLang = isZhId(bookId) ? 'zh' : 'es';
    if (nextLang !== sampleLang) setSampleLang(nextLang);
    if (shouldScroll) {
      pulledRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  };

  const pulledBook = catalog.find((c) => c.id === selectedBook) || orderedBooks[0];
  const sampleId = SAMPLE_ID[sampleLang];
  const sampleStory = getStoryMeta(sampleId);
  const todayStr = formatTodayDate(lang);

  const stockRows: [string, string, string, string][] = [
    ['avena', 'βρώμη', 'oat', '+2'],
    ['arce', 'σφένδαμος', 'maple', '+3'],
    ['gelatina', 'ζελατίνα', 'gelatine', localizeText(lang, 'τρέμει', 'trembling')],
    ['arca', 'κιβωτός', 'ark', localizeText(lang, 'μπάζει νερά', 'taking on water')],
    ['dogma', 'δόγμα', 'dogma', localizeText(lang, 'ακίνητο', 'unmoved')],
  ];
  const plotY = [8, 5, 4, 3.5];
  const plotX = [14, 96, 178, 260];
  const mapY = (v: number) => 104 - (v - 3) * 17;

  const continueRoute = progress.lastStoryId ? routeOf(progress.lastStoryId) : null;
  const continueLabel = progress.lastStoryId ? atLabel(progress.lastStoryId, lang) : '';

  const showSwitch = (
    <div className="switch" role="group" aria-label={localizeText(lang, 'Εμφάνιση', 'Display')}>
      <button type="button" aria-pressed={prefs.showMode === 't'} onClick={() => updatePrefs({ showMode: 't' })}>
        {t.showTrans}
      </button>
      <button type="button" aria-pressed={prefs.showMode === 'b'} onClick={() => updatePrefs({ showMode: 'b' })}>
        {t.showBoth}
      </button>
      <button type="button" aria-pressed={prefs.showMode === 'o'} onClick={() => updatePrefs({ showMode: 'o' })}>
        {t.showOrig}
      </button>
    </div>
  );

  const renderTier = (isZhTier: boolean) => {
    const tierBooks = orderedBooks.filter((b) => (b.lang === 'zh') === isZhTier);
    const totalStories = tierBooks.reduce((a, b) => a + b.count, 0);
    return (
      <section className={`tier ${isZhTier ? 'zh' : 'es'}`}>
        <h3>
          {isZhTier ? t.tongueZh : t.tongueEs}{' '}
          <small>
            {isZhTier
              ? localizeText(lang, 'από το HSK 1 ως το HSK 9', 'from HSK 1 to HSK 9')
              : localizeText(lang, 'από το A1 ως το C2', 'from A1 to C2')}
            , {pagesLabel(totalStories, lang)}
          </small>
        </h3>
        <div className="sets">
          {tierBooks.map((b) => {
            const name = localizeText(lang, b.title_el, b.title_en);
            const units = b.units || [[b.title_el, b.title_en, b.intro_el, b.intro_en]];
            const bookRows = index726?.[b.id] || [];
            const unitCounts = units.map((_, k) => {
              const cnt = bookRows.filter((r) => r[6] === k + 1).length;
              return cnt || Math.max(1, Math.round(b.count / units.length));
            });
            const setWeight = unitCounts.reduce((a, x) => a + x + 7, 0);
            return (
              <div
                key={b.id}
                className="set"
                style={{
                  ['--n' as any]: setWeight,
                  ['--c' as any]: LEVEL_CLOTH[b.id] || '#8c2f18',
                  ['--h' as any]: `${LEVEL_HEIGHT[b.id] || 0}px`,
                }}
              >
                <div className="vols">
                  {units.map((u, k) => {
                    const expanded = selectedBook === b.id && selectedUnit === k;
                    return (
                      <button
                        key={k}
                        type="button"
                        className="vol"
                        tabIndex={-1}
                        style={{ ['--n' as any]: unitCounts[k] + 7 }}
                        aria-expanded={expanded}
                        aria-label={`${b.code}, ${t.volumeWord} ${k + 1}, ${localizeText(lang, u[0], u[1])}, ${pagesLabel(unitCounts[k], lang)}`}
                        onMouseEnter={() => setPeekTarget({ bookId: b.id, unitIdx: k })}
                        onClick={() => handleSelectVolume(b.id, k, true)}
                      >
                        <span className="ti">
                          <span>{localizeText(lang, u[0], u[1])}</span>
                        </span>
                        <span className="no">{k + 1}</span>
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  className="spine"
                  aria-expanded={selectedBook === b.id}
                  aria-label={`${b.code}, ${name}, ${pagesLabel(b.count, lang)}`}
                  onClick={() => handleSelectVolume(b.id, 0, true)}
                >
                  <span className="ti">
                    <span>{name}</span>
                  </span>
                  <span className="no">{b.code.replace('HSK ', '')}</span>
                </button>
                <i className="edge" />
                <button
                  type="button"
                  className="tag"
                  onClick={() => handleSelectVolume(b.id, 0, true)}
                >
                  <b>{b.code}</b>
                  <span>{name}</span>
                  <small>{pagesLabel(b.count, lang)}</small>
                </button>
              </div>
            );
          })}
        </div>
      </section>
    );
  };

  const peekBook = peekTarget ? catalog.find((c) => c.id === peekTarget.bookId) : null;
  const peekUnit = peekBook?.units?.[peekTarget?.unitIdx ?? 0];

  return (
    <main id="top">
      {/* 1. Compact Masthead & Door */}
      <header className="mast">
        <div className="wrap">
          <div className="masthead">
            <div className="ear">
              <span>{t.langLabel}</span>
              <div className="switch" role="group" aria-label={t.langLabel}>
                <button
                  type="button"
                  aria-pressed={lang === 'el'}
                  onClick={() => updatePrefs({ uiLang: 'el' })}
                >
                  Ελληνικά
                </button>
                <button
                  type="button"
                  aria-pressed={lang === 'en'}
                  onClick={() => updatePrefs({ uiLang: 'en' })}
                >
                  English
                </button>
              </div>
            </div>

            <div className="nameplate">
              <h1>
                <span className="vh">Chispañol</span>
                <NameplateSvg />
              </h1>
            </div>

            <div className="ear">
              <span>{t.editionLabel}</span>
              <div className="switch" role="group" aria-label={t.editionLabel}>
                <button
                  type="button"
                  aria-pressed={!isNight}
                  onClick={() => updatePrefs({ theme: 'light' })}
                >
                  {t.morning}
                </button>
                <button
                  type="button"
                  aria-pressed={isNight}
                  onClick={() => updatePrefs({ theme: 'dark' })}
                >
                  {t.evening}
                </button>
              </div>
            </div>
          </div>

          <p className="dateline">
            <span>{todayStr}</span>
            <span>{t.datelineMid}</span>
            <span>{t.datelineRight}</span>
          </p>

          <div className="door">
            <div className="deck">
              <h2>{t.doorHeadline}</h2>
              <p>{t.doorDeck}</p>
              {continueRoute && (
                <Link to={continueRoute} className="door-continue">
                  {t.continueReading}: {continueLabel}
                </Link>
              )}
            </div>

            <Link
              to="/story/h9/6"
              className="pic"
              aria-label={localizeText(lang, 'Το παπούτσι που κοιτάζει μέσα', 'The Shoes Facing Inside')}
            >
              <img
                className="art"
                src={storyImageUrl('h9', 6)}
                alt=""
                width={1024}
                height={585}
              />
            </Link>

            <nav className="index" aria-label={t.indexHeading}>
              <h2>{t.indexHeading}</h2>
              <a href="#shelf" data-p="1">
                {t.ix1}
              </a>
              <a href="#inside" data-p="2">
                {t.ix2}
              </a>
              <a href="#news" data-p="3">
                {t.ix3}
              </a>
              <a href="#crossword" data-p="4">
                {t.ix4}
              </a>
              <a href="#all" data-p="5">
                {t.ix5}
              </a>
            </nav>
          </div>
        </div>
      </header>

      {/* 2. Two-tier 89-volume Bookcase & Desk (immediately below header) */}
      <section className="library" id="shelf">
        <div className="wrap">
          <div className="casehead">
            <h2>{t.pickBook}</h2>
            <p id="peek" aria-hidden="true">
              {peekBook && peekUnit ? (
                <>
                  <b>
                    {peekBook.code}, {t.volumeWord} {(peekTarget?.unitIdx ?? 0) + 1}.{' '}
                    {localizeText(lang, peekUnit[0], peekUnit[1])}
                  </b>{' '}
                  <span>{localizeText(lang, peekUnit[2], peekUnit[3])}</span>
                </>
              ) : (
                <>
                  <span className="broadcase">
                    {localizeText(
                      lang,
                      `${totalTomes || 89} τόμοι σε δεκαπέντε επίπεδα. Όσο πιο πολλές ιστορίες έχει ένας τόμος, τόσο πιο χοντρή η ράχη του. Τράβηξε έναν.`,
                      `${totalTomes || 89} volumes across fifteen levels. The more stories in a volume, the thicker its spine. Pull one out.`
                    )}
                  </span>
                  <span className="narrowcase">
                    {localizeText(
                      lang,
                      'Όσο πιο πολλές ιστορίες έχει ένα βιβλίο, τόσο πιο χοντρή η ράχη του. Τράβηξε ένα.',
                      'The more stories in a book, the thicker its spine. Pull one out.'
                    )}
                  </span>
                </>
              )}
            </p>
          </div>

          <div ref={caseRef} onMouseLeave={() => setPeekTarget(null)}>
            {renderTier(false)}
            {renderTier(true)}
          </div>
        </div>

        <div className="desk">
          {/* Pulled volume */}
          {pulledBook && (() => {
            const isZh = pulledBook.lang === 'zh';
            const units = pulledBook.units || [[pulledBook.title_el, pulledBook.title_en, pulledBook.intro_el, pulledBook.intro_en]];
            const safeUnitIdx = Math.min(selectedUnit, units.length - 1);
            const activeUnit = units[safeUnitIdx];
            const rows = index726?.[pulledBook.id] || [];
            const unitRows = rows
              .map((r, idx) => ({ r, n: idx + 1 }))
              .filter((item) => item.r[6] === safeUnitIdx + 1);
            const blurb =
              localizeText(lang, pulledBook.blurb_el || '', pulledBook.blurb_en || '') ||
              (units[0]
                ? `${localizeText(lang, units[0][2], units[0][3])}.`
                : localizeText(lang, pulledBook.intro_el, pulledBook.intro_en));

            return (
              <div className="pulled" id="pulled" ref={pulledRef} key={`${pulledBook.id}-${safeUnitIdx}`}>
                <div className="wrap">
                  <div className="about">
                    <img
                      className="art"
                      src={levelCoverUrl(pulledBook.id)}
                      alt={localizeText(lang, pulledBook.title_el, pulledBook.title_en)}
                      width={720}
                      height={411}
                      loading="lazy"
                    />
                    <div>
                      <h3>{localizeText(lang, pulledBook.title_el, pulledBook.title_en)}</h3>
                      <p className="blurb">{blurb}</p>
                      <p className="facts">
                        {isZh ? t.tongueZh : t.tongueEs} {pulledBook.code}. {pagesLabel(pulledBook.count, lang)},{' '}
                        {pulledBook.minutes} {t.minutesNarration}.
                      </p>
                      <div className="tomes">
                        <span>{t.volumeCap}</span>
                        <div className="switch" role="group" aria-label={t.volumeCap}>
                          {units.map((u, i) => (
                            <button
                              key={i}
                              type="button"
                              aria-pressed={safeUnitIdx === i}
                              aria-label={localizeText(lang, u[0], u[1])}
                              onClick={() => setSelectedUnit(i)}
                            >
                              {i + 1}
                            </button>
                          ))}
                        </div>
                        <Link to={`/level/${pulledBook.id}`} className="plain" style={{ minHeight: 40, padding: '5px 14px', fontSize: 14.5 }}>
                          {t.openBookPage}
                        </Link>
                      </div>
                    </div>
                  </div>

                  <section className="unit">
                    <h4>{localizeText(lang, activeUnit[0], activeUnit[1])}</h4>
                    <p>{localizeText(lang, activeUnit[2], activeUnit[3])}</p>
                    <div className="stamps" style={{ ['--k' as any]: isZh ? '#0f5f69' : '#a93a1d' }}>
                      {unitRows.map(({ r, n }) => {
                        const sid = `${pulledBook.id}-${String(n).padStart(2, '0')}`;
                        const done = progress.readStories.includes(sid);
                        return (
                          <Link key={sid} to={`/story/${pulledBook.id}/${n}`} className="stampbox">
                            <span className="stamp">
                              <u
                                className={`tile sh-${pulledBook.id}`}
                                style={spriteCellStyle(pulledBook.id, n, pulledBook.count)}
                              />
                              <em>{pulledBook.code}</em>
                              <b>{n}</b>
                              {done && <span className="done-dot" title={t.markedRead} />}
                            </span>
                            <span className="nm">{localizeText(lang, r[1], r[2])}</span>
                          </Link>
                        );
                      })}
                    </div>
                  </section>
                </div>
              </div>
            );
          })()}

          {/* Open story excerpt inside the desk */}
          <div className="inside wrap" id="inside">
            <h2 className="sec-h">{t.openStoryHeading}</h2>
            <p className="sec-p">
              <span className="fine">{t.openStoryHintFine}</span>
              <span className="coarse">{t.openStoryHintCoarse}</span>
            </p>
            <div className="toolbar">
              <div className="switch" role="group" aria-label={t.langLabel}>
                <button
                  type="button"
                  aria-pressed={sampleLang === 'zh'}
                  onClick={() => setSampleLang('zh')}
                >
                  {t.tongueZh}
                </button>
                <button
                  type="button"
                  aria-pressed={sampleLang === 'es'}
                  onClick={() => setSampleLang('es')}
                >
                  {t.tongueEs}
                </button>
              </div>
              {showSwitch}
            </div>

            <article
              className="sheet book"
              style={{ ['--cloth' as any]: LEVEL_CLOTH[sampleStory.b] || '#8c2f18' }}
              data-show={prefs.showMode}
            >
              <p className="head">
                <span>{sampleStory.bookTitle}</span>
                <span>{sampleStory.form}</span>
              </p>
              <div className="pairs">
                <div>
                  <p className="th o orig" lang={sampleStory.langAttr}>
                    {renderCuratedTokens(sampleId, sampleStory.tt, dictVersion)}
                  </p>
                  <h2 className="th t">{sampleStory.title}</h2>
                </div>
                {sampleStory.lines.slice(0, 6).map((l, i) => {
                  const trans = localizeText(lang, l[2], l[3]);
                  const cap = i === 0 && !l[0] && /^\p{L}/u.test(trans);
                  return (
                    <div key={i}>
                      <p className={`o s${cap ? ' first' : ''}`} lang={sampleStory.langAttr} data-s={i}>
                        <span className="in">
                          {renderWho(l[0], true, lang)}
                          {l[0] && <i className="kai">{sampleStory.zh ? '：' : ': '}</i>}
                          {renderCuratedTokens(sampleId, l[1], dictVersion)}
                        </span>
                      </p>
                      <p className={`t s${cap ? ' first' : ''}`} data-s={i}>
                        <span className="in">
                          {renderWho(l[0], false, lang)}
                          {l[0] && <i className="kai">: </i>}
                          {trans}
                        </span>
                      </p>
                    </div>
                  );
                })}
              </div>
              <p className="onward">
                <Link className="more" to={routeOf(sampleId)}>
                  {t.readAllOfIt}
                </Link>
              </p>
            </article>
          </div>
        </div>
      </section>

      {/* 3. Compact Broadsheet (#news & #crossword) */}
      <section className="broad wrap" id="news">
        <div className="newshead">
          <h2>{t.newsHeading}</h2>
          <p>{t.newsDeck}</p>
          <span>{todayStr}</span>
        </div>

        <div className="grid">
          <article className="first top lead wide" style={{ gridColumn: 'span 6' }}>
            {renderHeadline('h5-25', 'l')}
            <div className="two">
              <figure>
                <img className="art" src={storyImageUrl('h5', 25)} alt="" width={1024} height={585} loading="lazy" />
                <figcaption>
                  {localizeText(
                    lang,
                    'Η ουρά στις εφτά το πρωί, με τα ψιλά στο χέρι.',
                    'The queue at seven in the morning, small change in hand.'
                  )}
                </figcaption>
              </figure>
              <div className="story">
                {renderParas('h5-25', [0, 1, 5, 8])}
                <Link className="more" to="/story/h5/25">
                  {localizeText(lang, 'Ολόκληρο το ρεπορτάζ', 'The full report')}
                </Link>
              </div>
            </div>
          </article>

          <article className="story" style={{ gridColumn: 'span 3' }}>
            {renderHeadline('h5-06', 'm')}
            <dl className="yard">
              {[1, 2, 4, 5].map((idx, k) => {
                const days = [1, 3, 7, 9];
                const cleaned = getLineText('h5-06', idx).replace(/^[^:]+:\s*/, '');
                const up = cleaned ? cleaned.charAt(0).toLocaleUpperCase(lang) + cleaned.slice(1) : '';
                return (
                  <React.Fragment key={idx}>
                    <dt>{days[k]}</dt>
                    <dd>{up}</dd>
                  </React.Fragment>
                );
              })}
            </dl>
          </article>

          <article className="story" style={{ gridColumn: 'span 3' }}>
            {renderHeadline('c2-49', 'm')}
            <table className="board">
              <tbody>
                {stockRows.map(([es, el, en, val]) => (
                  <tr key={es}>
                    <td>
                      <span className="es" lang="es">
                        {es}
                      </span>{' '}
                      {localizeText(lang, el, en)}
                    </td>
                    <td>{val}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <svg className="plot" viewBox="0 0 274 118" role="img" aria-label="8, 5, 4, 3.5">
              <line x1="0" x2="274" y1="112" y2="112" />
              <path d={`M${plotY.map((v, i) => `${plotX[i]} ${mapY(v)}`).join('L')}`} />
              {plotY.map((v, i) => (
                <React.Fragment key={i}>
                  <circle cx={plotX[i]} cy={mapY(v)} r={5} />
                  <text
                    x={plotX[i] + (i ? 0 : 12)}
                    y={mapY(v) - (i ? 12 : -5)}
                    textAnchor={i === 3 ? 'end' : i ? 'middle' : 'start'}
                  >
                    {String(v).replace('.', lang === 'el' ? ',' : '.')}
                  </text>
                </React.Fragment>
              ))}
            </svg>
            <p>{getLineText('c2-49', 9)}</p>
          </article>

          <hr className="rule" />

          <section className="first wide" id="crossword" style={{ gridColumn: 'span 6' }}>
            {renderHeadline('c1-45', 'm')}
            {crosswordView && (
              <div className="two">
                <div>
                  <div
                    className="cross"
                    style={{ gridTemplateColumns: `repeat(${crosswordView.w}, 1fr)` }}
                    aria-hidden="true"
                  >
                    {crosswordView.cells.map((cell) => {
                      if (!cell.ch) return <i key={cell.key} />;
                      const show = cell.w.some((w) => solvedClues.has(w));
                      const lit = Boolean(hoverClue && cell.w.includes(hoverClue));
                      return (
                        <i key={cell.key} className={`c${show ? ' show' : ''}${lit ? ' lit' : ''}`}>
                          {cell.num ? <small>{cell.num}</small> : null}
                          {cell.ch}
                        </i>
                      );
                    })}
                  </div>
                  <p className="story" style={{ marginTop: 12 }}>
                    {localizeText(
                      lang,
                      'Μένει ένα: «Αυτός που λείπει», οχτώ γράμματα. Το αφήνουμε κενό. Έτσι θα πρέπει να ξανάρθουμε αύριο.',
                      'There is one left: “The one who is missing”, eight letters. We leave it blank. That way we have to come back tomorrow.'
                    )}
                  </p>
                  <div className="missing" aria-hidden="true">
                    {Array.from({ length: 8 }).map((_, i) => (
                      <i key={i} />
                    ))}
                  </div>
                </div>
                <div className="clues">
                  <div>
                    <b>{localizeText(lang, 'Οριζόντια', 'Across')}</b>
                    {crosswordView.sorted
                      .filter((x) => x[3] === 0)
                      .map((x) => {
                        const word = x[0];
                        const clue = CLUES[word];
                        const n = crosswordView.numMap[`${x[1]},${x[2]}`];
                        const expanded = solvedClues.has(word);
                        return (
                          <button
                            key={word}
                            type="button"
                            aria-expanded={expanded}
                            onMouseEnter={() => setHoverClue(word)}
                            onMouseLeave={() => setHoverClue(null)}
                            onClick={() =>
                              setSolvedClues((prev) => {
                                const next = new Set(prev);
                                if (next.has(word)) next.delete(word);
                                else next.add(word);
                                return next;
                              })
                            }
                          >
                            {n}. {clue ? localizeText(lang, clue[0], clue[1]) : word}
                          </button>
                        );
                      })}
                  </div>
                  <div>
                    <b>{localizeText(lang, 'Κάθετα', 'Down')}</b>
                    {crosswordView.sorted
                      .filter((x) => x[3] === 1)
                      .map((x) => {
                        const word = x[0];
                        const clue = CLUES[word];
                        const n = crosswordView.numMap[`${x[1]},${x[2]}`];
                        const expanded = solvedClues.has(word);
                        return (
                          <button
                            key={word}
                            type="button"
                            aria-expanded={expanded}
                            onMouseEnter={() => setHoverClue(word)}
                            onMouseLeave={() => setHoverClue(null)}
                            onClick={() =>
                              setSolvedClues((prev) => {
                                const next = new Set(prev);
                                if (next.has(word)) next.delete(word);
                                else next.add(word);
                                return next;
                              })
                            }
                          >
                            {n}. {clue ? localizeText(lang, clue[0], clue[1]) : word}
                          </button>
                        );
                      })}
                  </div>
                </div>
              </div>
            )}
          </section>

          <section style={{ gridColumn: 'span 3' }}>
            <h3 className="news-h m">{localizeText(lang, 'Μικρές αγγελίες', 'Small ads')}</h3>
            {renderAd('b2-08', [0, 1])}
            {renderAd('h7-12', [0])}
            {renderAd('a1-02', [0, 1])}
          </section>

          <article className="story" style={{ gridColumn: 'span 3' }}>
            {renderHeadline('c1-39', 'm')}
            <ul className="fix">
              {[1, 2, 3, 4, 5].map((i) => {
                const raw = getLineText('c1-39', i);
                const m = raw.match(/[«“](.+?)[,.]?[»”].*?[«“](.+?)[,.]?[»”]/);
                return m ? (
                  <li key={i}>
                    <s>{m[1]}</s>
                    <br />
                    {m[2]}
                  </li>
                ) : null;
              })}
            </ul>
          </article>
        </div>
      </section>

      {/* 4. All 726 unified index */}
      <section className="all wrap" id="all">
        <h2 className="sec-h">{t.all726}</h2>
        <div className="find">
          <label className="vh" htmlFor="all-search-q">
            {t.searchAllPlaceholder}
          </label>
          <input
            id="all-search-q"
            type="search"
            value={searchQ}
            onChange={(e) => {
              setSearchQ(e.target.value);
              setMaxRows(24);
            }}
            placeholder={t.searchAllPlaceholder}
            autoComplete="off"
          />

          <div className="switch" role="group" aria-label={localizeText(lang, 'Χαρτί', 'Paper')}>
            <button type="button" aria-pressed={paperFilter === ''} onClick={() => { setPaperFilter(''); setMaxRows(24); }}>
              {t.paperAll}
            </button>
            <button type="button" aria-pressed={paperFilter === 't'} onClick={() => { setPaperFilter('t'); setMaxRows(24); }}>
              {t.paperT}
            </button>
            <button type="button" aria-pressed={paperFilter === 'n'} onClick={() => { setPaperFilter('n'); setMaxRows(24); }}>
              {t.paperN}
            </button>
            <button type="button" aria-pressed={paperFilter === 'b'} onClick={() => { setPaperFilter('b'); setMaxRows(24); }}>
              {t.paperB}
            </button>
          </div>

          <div className="switch" role="group" aria-label={t.langLabel}>
            <button type="button" aria-pressed={tongueFilter === ''} onClick={() => { setTongueFilter(''); setMaxRows(24); }}>
              {t.tongueAll}
            </button>
            <button type="button" aria-pressed={tongueFilter === 'es'} onClick={() => { setTongueFilter('es'); setMaxRows(24); }}>
              {t.tongueEs}
            </button>
            <button type="button" aria-pressed={tongueFilter === 'zh'} onClick={() => { setTongueFilter('zh'); setMaxRows(24); }}>
              {t.tongueZh}
            </button>
          </div>
        </div>

        <p className="by" aria-live="polite">
          {filteredAll.length > 0
            ? pagesLabel(filteredAll.length, lang)
            : wordHits.length === 0 && index726
            ? t.searchNoResults
            : ''}
        </p>

        {wordHits.length > 0 && (
          <div className="word-hits-strip">
            <h3>{t.wordMatchesTitle}</h3>
            <div className="word-hits-grid">
              {wordHits.map((w, idx) => {
                const [lvl, n] = w[4].split('-');
                const zh = lvl.startsWith('h');
                return (
                  <Link key={`${w[0]}-${w[4]}-${idx}`} to={`/story/${lvl}/${Number(n)}`} className="word-hit-item">
                    <span>
                      <strong className={zh ? 'zh' : 'es'} lang={zh ? 'zh-Hans' : 'es'}>
                        {w[0]}
                      </strong>{' '}
                      {w[1] && (
                        <span style={{ fontFamily: 'var(--type)', fontSize: 13, color: 'var(--soft)' }}>
                          {w[1]}
                        </span>
                      )}{' '}
                      <span>{localizeText(lang, w[2], w[3] || w[2])}</span>
                    </span>
                    <span style={{ fontFamily: 'var(--type)', fontSize: 12.5, color: 'var(--soft)' }}>
                      {LEVEL_CODES[lvl]} #{Number(n)}
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        )}

        {filteredAll.length > 0 && (
          <div className="rows">
            {filteredAll.slice(0, maxRows).map((x) => {
              const count = index726?.[x.b]?.length || 1;
              return (
                <Link key={x.id} to={`/story/${x.b}/${x.n}`} className="row">
                  <u className={`tile sh-${x.b} art`} style={spriteCellStyle(x.b, x.n, count)} />
                  <span>
                    <b>{localizeText(lang, x.row[1], x.row[2])}</b>
                    <span className="orig" lang={x.zh ? 'zh-Hans' : 'es'}>
                      {x.row[0]}
                    </span>
                    <small>
                      {localizeText(lang, x.row[3], x.row[4])}. {atLabel(x.id, lang)}
                    </small>
                  </span>
                </Link>
              );
            })}
          </div>
        )}

        {filteredAll.length > maxRows && (
          <p className="next">
            <button type="button" className="plain" onClick={() => setMaxRows((m) => m + 48)}>
              {t.showMore} ({filteredAll.length - maxRows})
            </button>
          </p>
        )}
      </section>
    </main>
  );
};
