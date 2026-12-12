import type { QuizQuestion } from "../components/SectionQuizRunner";
import type {
  ReadingRule,
  ScriptSymbol,
  StaticVocabEntry,
} from "../data/foundationsTypes";
import type { VocabularyItem } from "../types";

export type VocabQuizMode = "meaning" | "listening" | "reverse";

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function cleanAudioText(raw: string): string {
  return raw
    .split("/")[0]
    .replace(/\([^)]*\)/g, "")
    .trim();
}

/**
 * Generates an interactive Alphabet & Script quiz mixing:
 * - Symbol -> Sound / Transliteration
 * - Sound / Cue -> Symbol recognition
 */
export function buildAlphabetQuiz(
  symbols: ScriptSymbol[],
  languageName: string,
  count = 10
): QuizQuestion[] {
  if (symbols.length < 4) return [];

  const picked = shuffleArray(symbols).slice(0, Math.min(count, symbols.length));

  return picked.map((target, idx) => {
    const askSymbolFromSound = idx % 2 === 1;

    // Collect 3 unique distractors with distinct transliterations and symbols
    const distractors: ScriptSymbol[] = [];
    const usedSymbols = new Set<string>([target.symbol.toLowerCase()]);
    const usedTranslit = new Set<string>([target.transliteration.toLowerCase()]);

    for (const candidate of shuffleArray(symbols)) {
      if (distractors.length >= 3) break;
      const symKey = candidate.symbol.toLowerCase();
      const trKey = candidate.transliteration.toLowerCase();
      if (usedSymbols.has(symKey) || usedTranslit.has(trKey)) continue;
      usedSymbols.add(symKey);
      usedTranslit.add(trKey);
      distractors.push(candidate);
    }

    // Fallback if strict deduplication left fewer than 3 distractors
    if (distractors.length < 3) {
      for (const candidate of shuffleArray(symbols)) {
        if (distractors.length >= 3) break;
        if (
          candidate.symbol === target.symbol &&
          candidate.name === target.name
        ) {
          continue;
        }
        if (distractors.includes(candidate)) continue;
        distractors.push(candidate);
      }
    }

    const pool = shuffleArray([target, ...distractors]);
    const displaySymbol = target.secondary
      ? `${target.symbol} ${target.secondary}`
      : target.symbol;
    const audioSample = cleanAudioText(target.exampleWord);

    if (askSymbolFromSound) {
      return {
        id: `alpha_s2c_${idx}_${target.symbol}_${Date.now()}`,
        promptLabel: `${languageName} script · Match sound to symbol`,
        promptMain: target.transliteration,
        promptSub: `${target.ipa} · ${target.soundCue}`,
        audioText: audioSample,
        options: pool.map((sym, optIdx) => ({
          id: `opt_${optIdx}_${sym.symbol}`,
          label: sym.secondary ? `${sym.symbol} ${sym.secondary}` : sym.symbol,
          sub: sym.name,
        })),
        correctOptionId: `opt_${pool.indexOf(target)}_${target.symbol}`,
        explanation: `${displaySymbol} (${target.name}) is pronounced "${target.transliteration}" (${target.ipa}) — as in ${target.exampleWord} (${target.exampleMeaning}).`,
      };
    }

    return {
      id: `alpha_c2s_${idx}_${target.symbol}_${Date.now()}`,
      promptLabel: `${languageName} script · Identify pronunciation`,
      promptMain: displaySymbol,
      promptSub: `${target.group} · ${target.name}`,
      audioText: audioSample,
      options: pool.map((sym, optIdx) => ({
        id: `opt_${optIdx}_${sym.symbol}`,
        label: sym.transliteration,
        sub: sym.ipa,
      })),
      correctOptionId: `opt_${pool.indexOf(target)}_${target.symbol}`,
      explanation: `${displaySymbol} sounds like: ${target.soundCue}. Example: ${target.exampleWord} (${target.exampleReading} — ${target.exampleMeaning}).`,
    };
  });
}

/**
 * Generates an interactive How-to-Read quiz testing pronunciation rules,
 * stress/tone shifts, and reading traps from the language's readingRules.
 */
export function buildReadingQuiz(
  rules: ReadingRule[],
  languageName: string
): QuizQuestion[] {
  interface FlatExample {
    ruleTitle: string;
    rulePattern: string;
    text: string;
    pronunciation: string;
    meaning: string;
    highlightNote: string;
  }

  const allExamples: FlatExample[] = rules.flatMap((rule) =>
    rule.examples.map((ex) => ({
      ruleTitle: rule.title,
      rulePattern: rule.pattern,
      ...ex,
    }))
  );

  if (allExamples.length < 4) return [];

  const picked = shuffleArray(allExamples).slice(0, Math.min(10, allExamples.length));

  return picked.map((target, idx) => {
    const isListeningMatch = idx % 3 === 2;
    const distractors: FlatExample[] = [];
    const usedPron = new Set<string>([target.pronunciation.toLowerCase()]);
    const usedMeaning = new Set<string>([target.meaning.toLowerCase()]);

    for (const cand of shuffleArray(allExamples)) {
      if (distractors.length >= 3) break;
      if (cand.text === target.text) continue;
      if (
        isListeningMatch
          ? usedMeaning.has(cand.meaning.toLowerCase())
          : usedPron.has(cand.pronunciation.toLowerCase())
      ) {
        continue;
      }
      usedPron.add(cand.pronunciation.toLowerCase());
      usedMeaning.add(cand.meaning.toLowerCase());
      distractors.push(cand);
    }

    const pool = shuffleArray([target, ...distractors]);
    const audioSample = cleanAudioText(target.text);

    if (isListeningMatch) {
      return {
        id: `read_listen_${idx}_${Date.now()}`,
        promptLabel: `${languageName} reading · Listen and identify the word`,
        promptMain: target.text,
        audioText: audioSample,
        audioFirst: true,
        options: pool.map((ex, optIdx) => ({
          id: `opt_${optIdx}`,
          label: `${ex.text} — ${ex.meaning}`,
          sub: ex.pronunciation,
        })),
        correctOptionId: `opt_${pool.indexOf(target)}`,
        explanation: `${target.ruleTitle}: ${target.text} is read "${target.pronunciation}" (${target.meaning}). ${target.highlightNote}`,
        saveableVocab: {
          term: target.text,
          phonetic: target.pronunciation,
          translation: target.meaning,
          example: target.highlightNote,
        },
      };
    }

    return {
      id: `read_rule_${idx}_${Date.now()}`,
      promptLabel: `${languageName} reading · Choose the correct pronunciation`,
      promptMain: target.text,
      promptSub: `Meaning: ${target.meaning}`,
      audioText: audioSample,
      options: pool.map((ex, optIdx) => ({
        id: `opt_${optIdx}`,
        label: ex.pronunciation,
      })),
      correctOptionId: `opt_${pool.indexOf(target)}`,
      explanation: `${target.ruleTitle}: ${target.highlightNote}`,
      saveableVocab: {
        term: target.text,
        phonetic: target.pronunciation,
        translation: target.meaning,
        example: target.highlightNote,
      },
    };
  });
}

/**
 * Generates a Vocabulary Quiz in one of 3 study modes:
 * - meaning: see target word -> pick English translation
 * - listening: hear target word (hidden text) -> pick English translation & spelling
 * - reverse: see English meaning -> pick target word & pronunciation
 */
export function buildVocabQuiz(
  entries: StaticVocabEntry[],
  distractorPool: StaticVocabEntry[],
  mode: VocabQuizMode,
  languageName: string,
  count = 10
): QuizQuestion[] {
  const fullPool = distractorPool.length >= 4 ? distractorPool : entries;
  if (entries.length === 0 || fullPool.length < 4) return [];

  const picked = shuffleArray(entries).slice(0, Math.min(count, entries.length));

  return picked.map((target, idx) => {
    const distractors: StaticVocabEntry[] = [];
    const usedTerms = new Set<string>([target.term.toLowerCase()]);
    const usedTranslations = new Set<string>([target.translation.toLowerCase()]);

    for (const cand of shuffleArray(fullPool)) {
      if (distractors.length >= 3) break;
      const tKey = cand.term.toLowerCase();
      const mKey = cand.translation.toLowerCase();
      if (usedTerms.has(tKey) || usedTranslations.has(mKey)) continue;
      usedTerms.add(tKey);
      usedTranslations.add(mKey);
      distractors.push(cand);
    }

    const pool = shuffleArray([target, ...distractors]);
    const audioSample = cleanAudioText(target.term);
    const saveableVocab = {
      term: target.term,
      phonetic: target.pronunciation,
      translation: target.translation,
      example: target.example || "",
    };

    if (mode === "listening") {
      return {
        id: `vocab_listen_${idx}_${Date.now()}`,
        promptLabel: `${languageName} listening · Hear the word and pick its meaning`,
        promptMain: target.term,
        audioText: audioSample,
        audioFirst: true,
        options: pool.map((e, optIdx) => ({
          id: `opt_${optIdx}`,
          label: e.translation,
          sub: e.pronunciation,
        })),
        correctOptionId: `opt_${pool.indexOf(target)}`,
        explanation: `${target.term} (${target.pronunciation}) means "${target.translation}".${
          target.example ? ` Example: ${target.example}` : ""
        }`,
        saveableVocab,
      };
    }

    if (mode === "reverse") {
      return {
        id: `vocab_rev_${idx}_${Date.now()}`,
        promptLabel: `${languageName} recall · Choose the word for this English meaning`,
        promptMain: target.translation,
        audioText: undefined,
        options: pool.map((e, optIdx) => ({
          id: `opt_${optIdx}`,
          label: e.term,
          sub: e.pronunciation,
        })),
        correctOptionId: `opt_${pool.indexOf(target)}`,
        explanation: `"${target.translation}" is ${target.term} (${target.pronunciation}).${
          target.example ? ` Example: ${target.example}` : ""
        }`,
        saveableVocab,
      };
    }

    return {
      id: `vocab_mean_${idx}_${Date.now()}`,
      promptLabel: `${languageName} vocabulary · What does this mean?`,
      promptMain: target.term,
      promptSub: target.pronunciation,
      audioText: audioSample,
      options: pool.map((e, optIdx) => ({
        id: `opt_${optIdx}`,
        label: e.translation,
      })),
      correctOptionId: `opt_${pool.indexOf(target)}`,
      explanation: `${target.term} (${target.pronunciation}) = ${target.translation}.${
        target.example ? ` Example: ${target.example}` : ""
      }`,
      saveableVocab,
    };
  });
}

/**
 * Generates a quiz directly from the user's saved Vocabulary Notebook items.
 */
export function buildSavedVocabQuiz(
  items: VocabularyItem[],
  mode: VocabQuizMode,
  count = 10
): QuizQuestion[] {
  if (items.length < 4) return [];

  const entries: StaticVocabEntry[] = items.map((item) => ({
    term: item.term,
    pronunciation: item.phonetic,
    translation: item.translation,
    example: item.example,
  }));

  return buildVocabQuiz(entries, entries, mode, "Saved notebook", count);
}
