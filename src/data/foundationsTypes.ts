import type { LanguageCode } from "../types";

export type CoreFoundationLang = "ru" | "es" | "ja" | "zh" | "pt";

export interface ScriptSymbol {
  symbol: string;
  secondary?: string;
  name: string;
  transliteration: string;
  ipa: string;
  soundCue: string;
  exampleWord: string;
  exampleReading: string;
  exampleMeaning: string;
  group: string;
}

export interface ScriptSection {
  id: string;
  label: string;
  description: string;
  symbols: ScriptSymbol[];
}

export interface ReadingExample {
  text: string;
  pronunciation: string;
  meaning: string;
  highlightNote: string;
}

export interface ReadingRule {
  id: string;
  title: string;
  summary: string;
  pattern: string;
  examples: ReadingExample[];
}

export interface WritingCharacter {
  char: string;
  name: string;
  pronunciation: string;
  meaning: string;
  strokeCount: number;
  strokeTips: string[];
  guideType: "box" | "ruled";
}

export interface StaticVocabEntry {
  term: string;
  pronunciation: string;
  ipa?: string;
  translation: string;
  example?: string;
}

export interface StaticVocabCategory {
  id: string;
  title: string;
  description: string;
  entries: StaticVocabEntry[];
}

export interface ToneInfo {
  number: string;
  mark: string;
  contour: string;
  name: string;
  exampleChar: string;
  examplePinyin: string;
  exampleMeaning: string;
  tip: string;
}

export interface LanguageFoundationGuide {
  code: CoreFoundationLang;
  name: string;
  nativeName: string;
  scriptName: string;
  overview: string;
  tones?: ToneInfo[];
  scriptSections: ScriptSection[];
  readingRules: ReadingRule[];
  writingDeck: WritingCharacter[];
  vocabCategories: StaticVocabCategory[];
}

export function isCoreFoundationLang(code: LanguageCode): code is CoreFoundationLang {
  return code === "ru" || code === "es" || code === "ja" || code === "zh" || code === "pt";
}
