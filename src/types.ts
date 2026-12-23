export type UiLang = 'el' | 'en';
export type StoryLang = 'es' | 'zh';
export type ThemeChoice = 'system' | 'light' | 'dark';
export type TranslationMode = 'off' | 'below' | 'hover';
export type PinyinMode = 'all' | 'tap' | 'off';

export interface CatalogLevel {
  id: string;
  lang: StoryLang;
  code: string;
  title_el: string;
  title_en: string;
  intro_el: string;
  intro_en: string;
  count: number;
  minutes: number;
  cover: string;
}

export interface CatalogData {
  levels: CatalogLevel[];
}

export interface UnitItem {
  t: string;
  t_en?: string;
  s?: string;
  s_en?: string;
}

export interface Token {
  t: string;
  py?: string;
  gloss?: string;
  gloss_en?: string;
  lemma?: string;
  s?: number;
  e?: number;
}

export interface Sentence {
  n: number;
  text: string;
  el: string;
  en?: string;
  tokens?: Token[];
}

export interface VocabItem {
  w: string;
  py?: string;
  el: string;
  en?: string;
}

export interface QuestionItem {
  q: string;
  q_py?: string;
  q_el: string;
  q_en?: string;
  a: string;
  a_py?: string;
}

export interface GrammarItem {
  p: string;
  p_en?: string;
  el: string;
  en?: string;
}

export interface StoryExercise {
  k: 'type' | 'match' | 'choice' | 'order' | 'dict' | 'open' | 'build' | 'fix' | 'listen';
  t: string;
  t_en?: string;
  i: string;
  i_en?: string;
  q?: any[];
  q_en?: any[];
  p?: [string, string][];
  p_en?: [string, string][];
  s?: string[];
}

export interface Story {
  id: string;
  lang: StoryLang;
  n: number;
  title: string;
  title_py?: string;
  title_el: string;
  title_en?: string;
  narrator: string;
  form: string;
  form_en?: string;
  level: string;
  sentences: Sentence[];
  vocab: VocabItem[];
  questions: QuestionItem[];
  grammar: GrammarItem[];
  open?: string;
  open_en?: string;
  unit: number;
  duration: number;
  exercise?: StoryExercise;
  meta: string;
  meta_en?: string;
  audio: string;
  image: string;
}

export interface LevelData {
  id: string;
  lang: StoryLang;
  title: string;
  title_en?: string;
  intro: string;
  intro_en?: string;
  tenses: string[];
  tenses_en?: string[];
  units: UnitItem[];
  stories: Story[];
}

// [word, pinyin, greek, english, storyId]
export type BilingualWordEntry = [string, string, string, string, string];

export interface SoundscapeAsset {
  kind: 'amb' | 'mus' | 'sfx';
  dur: number;
  file: string;
}

export interface SfxCue {
  t: number;
  id: string;
  vol: number;
}

export interface StorySoundscape {
  amb: string;
  ambVol: number;
  mus: string;
  musVol: number;
  sfx: SfxCue[];
}

export interface SoundscapeManifest {
  assets: Record<string, SoundscapeAsset>;
  stories: Record<string, StorySoundscape>;
}

export interface SavedWord {
  key: string;
  word: string;
  lang: StoryLang;
  py?: string;
  lemma?: string;
  el: string;
  en: string;
  storyId: string;
  savedAt: number;
}

export interface UserProgress {
  readStories: string[];
  completedExercises: string[];
  lastStoryId?: string;
  lastLevelId?: string;
  savedWords: SavedWord[];
  updatedAt: number;
}
