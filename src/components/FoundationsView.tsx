import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  BookMarked,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Eye,
  PenTool,
  Search,
  Volume2,
} from "lucide-react";
import {
  CORE_FOUNDATION_LANGUAGES,
  FOUNDATIONS_BY_LANG,
} from "../data/foundationsData";
import { SENTENCE_CHALLENGES_BY_LANG } from "../data/foundationsSentences";
import {
  isCoreFoundationLang,
  type CoreFoundationLang,
  type ScriptSymbol,
} from "../data/foundationsTypes";
import type { LanguageCode, VocabularyDraft } from "../types";
import {
  buildAlphabetQuiz,
  buildReadingQuiz,
  buildVocabQuiz,
  type VocabQuizMode,
} from "../utils/foundationsQuizGenerators";
import { speakStaticPronunciation } from "../utils/staticSpeech";
import { SectionQuizRunner, type QuizQuestion } from "./SectionQuizRunner";
import { SentenceBuilderLab } from "./SentenceBuilderLab";
import { WritingCanvas } from "./WritingCanvas";

type FoundationSubTab =
  | "alphabet"
  | "reading"
  | "writing"
  | "vocabulary"
  | "sentences";

interface FoundationsViewProps {
  activeLanguageCode: LanguageCode;
  savedTermSet: Set<string>;
  onSaveVocabulary: (draft: VocabularyDraft, languageCode: LanguageCode) => Promise<void>;
  onPracticeInStudio: (languageCode: LanguageCode) => void;
  onNotify: (message: string) => void;
}

interface BestScore {
  score: number;
  total: number;
}

interface LanguageProgress {
  alphabetBest?: BestScore;
  readingBest?: BestScore;
  vocabBest?: BestScore;
  masteredWriting: string[];
}

interface ActiveQuizState {
  kind: "alphabet" | "reading" | "vocab_all" | "vocab_topic";
  title: string;
  subtitle: string;
  topicId?: string;
  questions: QuizQuestion[];
}

function readProgress(lang: CoreFoundationLang): LanguageProgress {
  try {
    const raw = localStorage.getItem(`parlo_foundation_progress_${lang}`);
    if (!raw) return { masteredWriting: [] };
    const parsed = JSON.parse(raw) as Partial<LanguageProgress>;
    return {
      alphabetBest: parsed.alphabetBest,
      readingBest: parsed.readingBest,
      vocabBest: parsed.vocabBest,
      masteredWriting: Array.isArray(parsed.masteredWriting)
        ? parsed.masteredWriting
        : [],
    };
  } catch {
    return { masteredWriting: [] };
  }
}

function readSolvedSentencesCount(lang: CoreFoundationLang): number {
  try {
    const raw = localStorage.getItem(`parlo_solved_sentences_${lang}`);
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.length : 0;
  } catch {
    return 0;
  }
}

function pickBetterScore(prev: BestScore | undefined, next: BestScore): BestScore {
  if (!prev) return next;
  const prevPct = prev.total > 0 ? prev.score / prev.total : 0;
  const nextPct = next.total > 0 ? next.score / next.total : 0;
  return nextPct >= prevPct ? next : prev;
}

const VOCAB_QUIZ_MODES: Array<{ id: VocabQuizMode; label: string }> = [
  { id: "meaning", label: "Meaning" },
  { id: "listening", label: "Listening" },
  { id: "reverse", label: "Reverse recall" },
];

export function FoundationsView({
  activeLanguageCode,
  savedTermSet,
  onSaveVocabulary,
  onPracticeInStudio,
  onNotify,
}: FoundationsViewProps) {
  const [selectedLang, setSelectedLang] = useState<CoreFoundationLang>(
    isCoreFoundationLang(activeLanguageCode) ? activeLanguageCode : "ru"
  );
  const [subTab, setSubTab] = useState<FoundationSubTab>("alphabet");

  const guide = FOUNDATIONS_BY_LANG[selectedLang];
  const totalSentenceCount = SENTENCE_CHALLENGES_BY_LANG[selectedLang].length;

  // Progress persisted per language
  const [progress, setProgress] = useState<LanguageProgress>(() =>
    readProgress(selectedLang)
  );
  const [solvedSentenceCount, setSolvedSentenceCount] = useState<number>(() =>
    readSolvedSentencesCount(selectedLang)
  );

  // Alphabet sub-state
  const [scriptSectionIdx, setScriptSectionIdx] = useState(0);
  const [selectedSymbol, setSelectedSymbol] = useState<ScriptSymbol>(
    guide.scriptSections[0].symbols[0]
  );

  // Writing sub-state
  const [writingIdx, setWritingIdx] = useState(0);
  const [writingMemoryMode, setWritingMemoryMode] = useState(false);
  const [writingRevealed, setWritingRevealed] = useState(false);
  const [writingStrokes, setWritingStrokes] = useState(0);

  // Vocabulary sub-state
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>("all");
  const [vocabSearch, setVocabSearch] = useState("");
  const [vocabQuizMode, setVocabQuizMode] = useState<VocabQuizMode>("meaning");

  // Active inline section quiz
  const [activeQuiz, setActiveQuiz] = useState<ActiveQuizState | null>(null);

  const persistProgress = (lang: CoreFoundationLang, next: LanguageProgress) => {
    setProgress(next);
    try {
      localStorage.setItem(`parlo_foundation_progress_${lang}`, JSON.stringify(next));
    } catch {
      // ignore storage quota
    }
  };

  // Reset sub-selections & reload persisted progress when switching language
  useEffect(() => {
    const nextGuide = FOUNDATIONS_BY_LANG[selectedLang];
    setScriptSectionIdx(0);
    setSelectedSymbol(nextGuide.scriptSections[0].symbols[0]);
    setWritingIdx(0);
    setWritingMemoryMode(false);
    setWritingRevealed(false);
    setSelectedCategoryId("all");
    setVocabSearch("");
    setActiveQuiz(null);
    setProgress(readProgress(selectedLang));
    setSolvedSentenceCount(readSolvedSentencesCount(selectedLang));
  }, [selectedLang]);

  // Clear writing reveal state when switching character
  useEffect(() => {
    setWritingRevealed(false);
  }, [writingIdx, writingMemoryMode]);

  const activeScriptSection =
    guide.scriptSections[scriptSectionIdx] || guide.scriptSections[0];

  const allVocabEntries = useMemo(
    () => guide.vocabCategories.flatMap((cat) => cat.entries),
    [guide.vocabCategories]
  );

  const totalVocabCount = allVocabEntries.length;

  const subTabs: Array<{ id: FoundationSubTab; label: string }> = [
    { id: "alphabet", label: "Alphabet & script" },
    { id: "reading", label: "How to read" },
    { id: "writing", label: "Writing practice" },
    { id: "vocabulary", label: `Vocabulary (${totalVocabCount})` },
    { id: "sentences", label: "Sentence forming & tests" },
  ];

  const handleTabSwitch = (nextTab: FoundationSubTab) => {
    setSubTab(nextTab);
    setActiveQuiz(null);
  };

  const handleSelectScriptSection = (idx: number) => {
    setScriptSectionIdx(idx);
    setActiveQuiz(null);
    const sec = guide.scriptSections[idx];
    if (sec?.symbols[0]) {
      setSelectedSymbol(sec.symbols[0]);
    }
  };

  const handleSpeak = (text: string, slow = false) => {
    const ok = speakStaticPronunciation(text, selectedLang, { slow });
    if (!ok) {
      onNotify("Your browser does not support built-in speech playback.");
    }
  };

  const handleJumpToWriting = (char: string) => {
    const matchIdx = guide.writingDeck.findIndex(
      (item) => item.char === char || item.char.toLowerCase() === char.toLowerCase()
    );
    setWritingIdx(matchIdx >= 0 ? matchIdx : 0);
    setActiveQuiz(null);
    setSubTab("writing");
  };

  // Quiz launchers
  const launchAlphabetQuiz = () => {
    const symbols = activeScriptSection.symbols;
    const questions = buildAlphabetQuiz(symbols, guide.name, Math.min(10, symbols.length));
    setActiveQuiz({
      kind: "alphabet",
      title: `${guide.name} · ${activeScriptSection.label}`,
      subtitle: "Match characters and pronunciation cues — 100% offline audio",
      questions,
    });
  };

  const launchReadingQuiz = () => {
    const questions = buildReadingQuiz(guide.readingRules, guide.name);
    setActiveQuiz({
      kind: "reading",
      title: `${guide.name} · Reading & pronunciation rules`,
      subtitle: "Test stress shifts, sound combinations, and listening recognition",
      questions,
    });
  };

  const launchAllVocabQuiz = (mode: VocabQuizMode = vocabQuizMode) => {
    const questions = buildVocabQuiz(
      allVocabEntries,
      allVocabEntries,
      mode,
      guide.name,
      15
    );
    const modeLabel =
      mode === "listening"
        ? "Listening challenge"
        : mode === "reverse"
          ? "Reverse recall"
          : "Meaning match";
    setActiveQuiz({
      kind: "vocab_all",
      title: `${guide.name} · All ${totalVocabCount} words (${modeLabel})`,
      subtitle: "15 randomized questions drawn across all 10 everyday topics",
      questions,
    });
  };

  const launchTopicVocabQuiz = (topicId: string, mode: VocabQuizMode = vocabQuizMode) => {
    const topic = guide.vocabCategories.find((c) => c.id === topicId);
    if (!topic) return;
    const questions = buildVocabQuiz(
      topic.entries,
      allVocabEntries,
      mode,
      guide.name,
      Math.min(10, topic.entries.length)
    );
    const modeLabel =
      mode === "listening"
        ? "Listening challenge"
        : mode === "reverse"
          ? "Reverse recall"
          : "Meaning match";
    setActiveQuiz({
      kind: "vocab_topic",
      topicId: topic.id,
      title: `${guide.name} · ${topic.title} (${modeLabel})`,
      subtitle: `${questions.length} questions from ${topic.title.toLowerCase()}`,
      questions,
    });
  };

  const handleRetakeActiveQuiz = () => {
    if (!activeQuiz) return;
    if (activeQuiz.kind === "alphabet") {
      launchAlphabetQuiz();
    } else if (activeQuiz.kind === "reading") {
      launchReadingQuiz();
    } else if (activeQuiz.kind === "vocab_all") {
      launchAllVocabQuiz();
    } else if (activeQuiz.kind === "vocab_topic" && activeQuiz.topicId) {
      launchTopicVocabQuiz(activeQuiz.topicId);
    }
  };

  const handleQuizComplete = (score: number, total: number) => {
    if (!activeQuiz) return;
    const nextScore: BestScore = { score, total };
    if (activeQuiz.kind === "alphabet") {
      persistProgress(selectedLang, {
        ...progress,
        alphabetBest: pickBetterScore(progress.alphabetBest, nextScore),
      });
    } else if (activeQuiz.kind === "reading") {
      persistProgress(selectedLang, {
        ...progress,
        readingBest: pickBetterScore(progress.readingBest, nextScore),
      });
    } else {
      persistProgress(selectedLang, {
        ...progress,
        vocabBest: pickBetterScore(progress.vocabBest, nextScore),
      });
    }
  };

  const toggleWritingMastered = (char: string) => {
    const exists = progress.masteredWriting.includes(char);
    const nextList = exists
      ? progress.masteredWriting.filter((c) => c !== char)
      : [...progress.masteredWriting, char];
    persistProgress(selectedLang, {
      ...progress,
      masteredWriting: nextList,
    });
  };

  const filteredVocabCategories = useMemo(() => {
    const q = vocabSearch.trim().toLowerCase();
    return guide.vocabCategories
      .filter((cat) => selectedCategoryId === "all" || cat.id === selectedCategoryId)
      .map((cat) => ({
        ...cat,
        entries: q
          ? cat.entries.filter(
              (entry) =>
                entry.term.toLowerCase().includes(q) ||
                entry.pronunciation.toLowerCase().includes(q) ||
                entry.translation.toLowerCase().includes(q)
            )
          : cat.entries,
      }))
      .filter((cat) => cat.entries.length > 0);
  }, [guide.vocabCategories, selectedCategoryId, vocabSearch]);

  const activeWritingChar = guide.writingDeck[writingIdx] || guide.writingDeck[0];
  const isCurrentWritingMastered = activeWritingChar
    ? progress.masteredWriting.includes(activeWritingChar.char)
    : false;

  const renderQuizPanel = () => {
    if (!activeQuiz) return null;
    return (
      <SectionQuizRunner
        title={activeQuiz.title}
        subtitle={activeQuiz.subtitle}
        languageCode={selectedLang}
        questions={activeQuiz.questions}
        savedTermSet={savedTermSet}
        onSaveVocabulary={onSaveVocabulary}
        onComplete={handleQuizComplete}
        onRetake={handleRetakeActiveQuiz}
        onClose={() => setActiveQuiz(null)}
      />
    );
  };

  return (
    <div className="max-w-[1360px] mx-auto px-5 sm:px-8 py-8">
      {/* Header & Studio Launch */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 pb-6 border-b border-slate-200">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500 mb-1.5 tabular-nums">
            <span>{guide.scriptName}</span>
            <span aria-hidden="true"> · </span>
            <span>Free offline audio & section tests</span>
            <span aria-hidden="true"> · </span>
            <span>
              {totalVocabCount} words across {guide.vocabCategories.length} topics
            </span>
          </p>
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold text-slate-900 tracking-tight text-balance">
            {guide.name} foundations
          </h1>
        </div>

        <button
          type="button"
          onClick={() => onPracticeInStudio(selectedLang)}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start lg:self-auto"
        >
          <span>Practice {guide.name} in studio</span>
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* 5 Core Language Selector Buttons */}
      <div
        role="tablist"
        aria-label="Choose foundation language"
        className="mt-6 flex flex-wrap items-center gap-2"
      >
        {CORE_FOUNDATION_LANGUAGES.map((code) => {
          const item = FOUNDATIONS_BY_LANG[code];
          const isActive = selectedLang === code;
          return (
            <button
              key={code}
              role="tab"
              aria-selected={isActive}
              type="button"
              onClick={() => setSelectedLang(code)}
              className={`px-4 py-2 text-sm font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                isActive
                  ? "bg-slate-900 border-slate-900 text-white"
                  : "bg-white border-slate-200 text-slate-700 hover:border-slate-300 hover:text-slate-900"
              }`}
            >
              <span>{item.name}</span>
              <span
                className={`ml-2 text-xs font-normal ${
                  isActive ? "text-slate-300" : "text-slate-500"
                }`}
              >
                {item.nativeName}
              </span>
            </button>
          );
        })}
      </div>

      {/* Overview & Sub-Tab Controls */}
      <div className="mt-6 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <p className="text-sm text-slate-600 max-w-2xl leading-relaxed">
          {guide.overview}
        </p>

        <div
          role="tablist"
          aria-label="Foundation study sections"
          className="inline-flex items-center p-1 bg-slate-100 rounded-lg overflow-x-auto shrink-0"
        >
          {subTabs.map((tab) => (
            <button
              key={tab.id}
              role="tab"
              aria-selected={subTab === tab.id}
              type="button"
              onClick={() => handleTabSwitch(tab.id)}
              className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                subTab === tab.id
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: ALPHABET & SCRIPT */}
      {subTab === "alphabet" && (
        <div className="mt-8 space-y-6">
          {activeQuiz ? (
            renderQuizPanel()
          ) : (
            <>
              {/* Chinese 4-Tone Strip */}
              {guide.tones && (
                <section
                  aria-label="Mandarin tones"
                  className="bg-white border border-slate-200 rounded-xl p-6"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
                    <h2 className="font-editorial text-xl font-semibold text-slate-900">
                      The 4 Mandarin tones (+ neutral tone)
                    </h2>
                    <p className="text-xs text-slate-500">
                      Click any tone card to hear how pitch changes meaning
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                    {guide.tones.map((tone) => (
                      <button
                        key={tone.number}
                        type="button"
                        onClick={() => handleSpeak(tone.exampleChar, true)}
                        className="text-left p-4 rounded-lg border border-slate-200 hover:border-blue-400 bg-slate-50/50 hover:bg-white transition-colors"
                      >
                        <p className="text-xs text-slate-500 mb-1">
                          {tone.number} · {tone.contour}
                        </p>
                        <div className="flex items-baseline gap-2.5 my-1.5">
                          <span className="text-2xl font-semibold text-slate-900">
                            {tone.exampleChar}
                          </span>
                          <span className="font-mono text-base font-medium text-blue-700">
                            {tone.examplePinyin}
                          </span>
                        </div>
                        <p className="text-xs font-medium text-slate-800 mb-1">
                          {tone.exampleMeaning}
                        </p>
                        <p className="text-xs text-slate-500 leading-snug">{tone.tip}</p>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {/* Script Section Switcher & Test Trigger */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  {guide.scriptSections.length > 1 &&
                    guide.scriptSections.map((sec, idx) => (
                      <button
                        key={sec.id}
                        type="button"
                        onClick={() => handleSelectScriptSection(idx)}
                        className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                          scriptSectionIdx === idx
                            ? "bg-blue-50 border-blue-200 text-blue-900"
                            : "bg-white border-slate-200 text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        {sec.label}
                      </button>
                    ))}
                </div>

                <div className="flex items-center gap-3">
                  {progress.alphabetBest && (
                    <span className="font-mono text-xs text-slate-500 tabular-nums">
                      Best {progress.alphabetBest.score}/{progress.alphabetBest.total}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={launchAlphabetQuiz}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <ClipboardCheck className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Test this script</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                {/* Character Grid (8 cols) */}
                <section className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6">
                  <div className="mb-5">
                    <h2 className="font-editorial text-xl font-semibold text-slate-900">
                      {activeScriptSection.label}
                    </h2>
                    <p className="text-xs text-slate-500 mt-1">
                      {activeScriptSection.description}
                    </p>
                  </div>

                  <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 gap-2.5">
                    {activeScriptSection.symbols.map((sym, idx) => {
                      const isCurrent =
                        selectedSymbol.symbol === sym.symbol &&
                        selectedSymbol.name === sym.name;
                      return (
                        <button
                          key={`${sym.symbol}_${idx}`}
                          type="button"
                          onClick={() => {
                            setSelectedSymbol(sym);
                            handleSpeak(sym.exampleWord, false);
                          }}
                          className={`p-3 rounded-lg border text-left transition-colors ${
                            isCurrent
                              ? "bg-blue-50/70 border-blue-600"
                              : "bg-white border-slate-200 hover:border-slate-400"
                          }`}
                        >
                          <div className="flex items-baseline justify-between gap-1">
                            <span className="text-xl font-semibold text-slate-900 leading-none">
                              {sym.symbol}
                              {sym.secondary && (
                                <span className="ml-1 text-base font-normal text-slate-500">
                                  {sym.secondary}
                                </span>
                              )}
                            </span>
                          </div>
                          <p className="mt-2 font-mono text-xs font-medium text-blue-700 truncate">
                            {sym.transliteration}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {sym.group}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* Character Pronunciation Inspector (4 cols) */}
                <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 lg:sticky lg:top-24 space-y-5">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-xs text-slate-500 mb-1">
                        {selectedSymbol.group} · Letter name: {selectedSymbol.name}
                      </p>
                      <div className="flex items-baseline gap-3">
                        <span className="text-5xl font-semibold text-slate-900 leading-none">
                          {selectedSymbol.symbol}
                        </span>
                        {selectedSymbol.secondary && (
                          <span className="text-3xl text-slate-500 leading-none">
                            {selectedSymbol.secondary}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="text-right font-mono">
                      <p className="text-base font-medium text-blue-700">
                        {selectedSymbol.transliteration}
                      </p>
                      <p className="text-xs text-slate-500">{selectedSymbol.ipa}</p>
                    </div>
                  </div>

                  <div className="pt-4 border-t border-slate-100">
                    <p className="text-xs font-medium text-slate-500 mb-1">
                      Static pronunciation guide
                    </p>
                    <p className="text-sm text-slate-800 leading-relaxed">
                      {selectedSymbol.soundCue}
                    </p>
                  </div>

                  <div className="pt-4 border-t border-slate-100">
                    <p className="text-xs font-medium text-slate-500 mb-1">
                      Example word
                    </p>
                    <p className="text-lg font-semibold text-slate-900">
                      {selectedSymbol.exampleWord}
                    </p>
                    <p className="font-mono text-xs text-blue-700 mt-0.5">
                      {selectedSymbol.exampleReading}
                    </p>
                    <p className="text-sm text-slate-600 mt-0.5">
                      {selectedSymbol.exampleMeaning}
                    </p>
                  </div>

                  <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleSpeak(selectedSymbol.exampleWord, false)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Hear example</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSpeak(selectedSymbol.exampleWord, true)}
                      className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
                    >
                      Slow
                    </button>
                    <button
                      type="button"
                      onClick={() => handleJumpToWriting(selectedSymbol.symbol)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <PenTool className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Write</span>
                    </button>
                  </div>
                </aside>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 2: HOW TO READ */}
      {subTab === "reading" && (
        <div className="mt-8 space-y-6">
          {activeQuiz ? (
            renderQuizPanel()
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-4 bg-white border border-slate-200 rounded-xl px-6 py-4">
                <div>
                  <h2 className="font-editorial text-lg font-semibold text-slate-900">
                    {guide.name} reading & pronunciation rules
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Study how letters combine in real speech, then verify your ear with a quick test.
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  {progress.readingBest && (
                    <span className="font-mono text-xs text-slate-500 tabular-nums">
                      Best {progress.readingBest.score}/{progress.readingBest.total}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={launchReadingQuiz}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <ClipboardCheck className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Test reading rules</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {guide.readingRules.map((rule) => (
                  <article
                    key={rule.id}
                    className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-5"
                  >
                    <div>
                      <h3 className="font-editorial text-xl font-semibold text-slate-900 mb-2">
                        {rule.title}
                      </h3>
                      <p className="text-sm text-slate-600 leading-relaxed mb-4">
                        {rule.summary}
                      </p>
                      <div className="px-3.5 py-2.5 rounded-lg bg-slate-50 border border-slate-200/80 font-mono text-xs text-slate-800">
                        {rule.pattern}
                      </div>
                    </div>

                    <div className="pt-4 border-t border-slate-100 space-y-3">
                      <p className="text-xs font-semibold text-slate-500">
                        Read-aloud examples (click to hear)
                      </p>
                      {rule.examples.map((ex, i) => (
                        <div
                          key={i}
                          className="flex items-start justify-between gap-4 pb-3 last:pb-0 border-b last:border-b-0 border-slate-100"
                        >
                          <div className="min-w-0">
                            <p className="text-base font-semibold text-slate-900">
                              {ex.text}
                              <span className="ml-2 font-mono text-xs font-normal text-blue-700">
                                {ex.pronunciation}
                              </span>
                            </p>
                            <p className="text-xs font-medium text-slate-700 mt-0.5">
                              {ex.meaning}
                            </p>
                            <p className="text-xs text-slate-500 mt-0.5">
                              {ex.highlightNote}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                handleSpeak(ex.text.split("/")[0].trim(), false)
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap"
                            >
                              <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Listen</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleSpeak(ex.text.split("/")[0].trim(), true)
                              }
                              className="px-2 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-md transition-colors whitespace-nowrap"
                            >
                              Slow
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </article>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 3: WRITING PRACTICE + MEMORY TEST */}
      {subTab === "writing" && activeWritingChar && (
        <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Interactive Drawing Pad (7 cols) */}
          <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs text-slate-500 tabular-nums">
                  <span>
                    Character {writingIdx + 1} of {guide.writingDeck.length}
                  </span>
                  <span aria-hidden="true"> · </span>
                  <span>
                    {activeWritingChar.strokeCount}{" "}
                    {activeWritingChar.strokeCount === 1 ? "stroke" : "strokes"}
                  </span>
                  <span aria-hidden="true"> · </span>
                  <span>
                    {progress.masteredWriting.length}/{guide.writingDeck.length} mastered
                  </span>
                </p>
                <h2 className="font-editorial text-2xl font-semibold text-slate-900">
                  {writingMemoryMode && !writingRevealed
                    ? `Write “${activeWritingChar.name}” from memory`
                    : `Practice writing “${activeWritingChar.char}”`}
                </h2>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setWritingMemoryMode((m) => !m);
                    setWritingRevealed(false);
                  }}
                  className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                    writingMemoryMode
                      ? "bg-slate-900 border-slate-900 text-white"
                      : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {writingMemoryMode ? "Exit memory test" : "Memory test"}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setWritingIdx((prev) =>
                      prev > 0 ? prev - 1 : guide.writingDeck.length - 1
                    )
                  }
                  aria-label="Previous character"
                  className="p-2 text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setWritingIdx((prev) => (prev + 1) % guide.writingDeck.length)
                  }
                  aria-label="Next character"
                  className="p-2 text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                >
                  <ChevronRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <WritingCanvas
              character={activeWritingChar.char}
              guideType={activeWritingChar.guideType}
              memoryMode={writingMemoryMode}
              revealedInMemory={writingRevealed}
              onStrokeCountChange={setWritingStrokes}
            />

            {/* Memory Test Self-Check Bar */}
            {writingMemoryMode && (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3">
                {!writingRevealed ? (
                  <>
                    <p className="text-xs text-slate-600">
                      Draw the character from memory ({writingStrokes}{" "}
                      {writingStrokes === 1 ? "stroke" : "strokes"} drawn), then reveal the model behind your ink.
                    </p>
                    <button
                      type="button"
                      onClick={() => setWritingRevealed(true)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Reveal & compare</span>
                    </button>
                  </>
                ) : (
                  <>
                    <p className="text-xs font-medium text-slate-700">
                      How closely did your strokes match “{activeWritingChar.char}”?
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setWritingRevealed(false)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg whitespace-nowrap"
                      >
                        Hide & retry
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (!isCurrentWritingMastered) {
                            toggleWritingMastered(activeWritingChar.char);
                          }
                          setWritingIdx((prev) => (prev + 1) % guide.writingDeck.length);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Got it — next character</span>
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Quick Character Deck Strip */}
            <div className="pt-2">
              <p className="text-xs font-medium text-slate-500 mb-2">
                Choose a character to trace (green indicates mastered)
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {guide.writingDeck.map((item, idx) => {
                  const isMastered = progress.masteredWriting.includes(item.char);
                  return (
                    <button
                      key={`${item.char}_${idx}`}
                      type="button"
                      onClick={() => setWritingIdx(idx)}
                      aria-label={`${item.name}${isMastered ? " (mastered)" : ""}`}
                      className={`w-11 h-11 rounded-lg border text-lg font-semibold transition-colors ${
                        writingIdx === idx
                          ? "bg-slate-900 border-slate-900 text-white"
                          : isMastered
                            ? "bg-emerald-50 border-emerald-300 text-emerald-900 hover:border-emerald-500"
                            : "bg-white border-slate-200 text-slate-800 hover:border-slate-400"
                      }`}
                    >
                      {writingMemoryMode && writingIdx === idx && !writingRevealed
                        ? "?"
                        : item.char}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Stroke Guide & Pronunciation Deck (5 cols) */}
          <aside className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs text-slate-500 mb-1">{activeWritingChar.name}</p>
                <p className="font-mono text-lg font-medium text-blue-700">
                  {activeWritingChar.pronunciation}
                </p>
                <p className="text-sm text-slate-700 mt-1">{activeWritingChar.meaning}</p>
              </div>
              <button
                type="button"
                onClick={() => handleSpeak(activeWritingChar.char, true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Hear sound</span>
              </button>
            </div>

            {writingMemoryMode && !writingRevealed ? (
              <div className="pt-4 border-t border-slate-100 text-sm text-slate-600 leading-relaxed">
                Stroke tips are hidden during memory test mode. Draw from recall, then click{" "}
                <span className="font-medium text-slate-900">Reveal & compare</span> to inspect stroke order.
              </div>
            ) : (
              <div className="pt-4 border-t border-slate-100">
                <h3 className="text-xs font-semibold text-slate-900 mb-3">
                  Stroke formation & writing order
                </h3>
                <ol className="space-y-2.5 text-sm text-slate-700 leading-relaxed">
                  {activeWritingChar.strokeTips.map((tip, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <span className="font-mono text-xs text-slate-400 mt-0.5 tabular-nums">
                        0{idx + 1}.
                      </span>
                      <span>{tip}</span>
                    </li>
                  ))}
                </ol>
              </div>
            )}

            <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
              <span className="text-xs text-slate-500">
                {isCurrentWritingMastered
                  ? "Marked as mastered"
                  : "Track your handwriting progress"}
              </span>
              <button
                type="button"
                onClick={() => toggleWritingMastered(activeWritingChar.char)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                  isCurrentWritingMastered
                    ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                    : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                }`}
              >
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {isCurrentWritingMastered ? "Mastered" : "Mark mastered"}
                </span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* TAB 4: EXPANDED VOCABULARY (120 WORDS, 10 TOPICS + TOPIC & FULL TESTS) */}
      {subTab === "vocabulary" && (
        <div className="mt-8 space-y-6">
          {activeQuiz ? (
            renderQuizPanel()
          ) : (
            <>
              {/* Vocabulary Quiz Launcher Bar */}
              <div className="bg-white border border-slate-200 rounded-xl px-6 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div>
                  <p className="text-xs text-slate-500 tabular-nums">
                    <span>{totalVocabCount} essential words</span>
                    <span aria-hidden="true"> · </span>
                    <span>{guide.vocabCategories.length} everyday topics</span>
                    {progress.vocabBest && (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span className="font-mono text-slate-700">
                          Best {progress.vocabBest.score}/{progress.vocabBest.total}
                        </span>
                      </>
                    )}
                  </p>
                  <h2 className="font-editorial text-lg font-semibold text-slate-900 mt-0.5">
                    Test your {guide.name} vocabulary by topic or all at once
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <div
                    role="group"
                    aria-label="Vocabulary quiz mode"
                    className="inline-flex items-center p-1 bg-slate-100 rounded-lg"
                  >
                    {VOCAB_QUIZ_MODES.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setVocabQuizMode(m.id)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                          vocabQuizMode === m.id
                            ? "bg-white text-slate-900 shadow-xs"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => launchAllVocabQuiz(vocabQuizMode)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <ClipboardCheck className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Test all {totalVocabCount} words</span>
                  </button>
                </div>
              </div>

              {/* Topic Filters + Search */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  <button
                    type="button"
                    onClick={() => setSelectedCategoryId("all")}
                    className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                      selectedCategoryId === "all"
                        ? "bg-slate-900 text-white"
                        : "bg-white border border-slate-200 text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    All topics ({totalVocabCount})
                  </button>
                  {guide.vocabCategories.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setSelectedCategoryId(cat.id)}
                      className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                        selectedCategoryId === cat.id
                          ? "bg-slate-900 text-white"
                          : "bg-white border border-slate-200 text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {cat.title}
                    </button>
                  ))}
                </div>

                <div className="relative w-full sm:w-64 shrink-0">
                  <Search
                    className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={vocabSearch}
                    onChange={(e) => setVocabSearch(e.target.value)}
                    placeholder={`Search ${guide.name} words...`}
                    className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              {filteredVocabCategories.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
                  No matching words found. Try clearing your search filter.
                </div>
              ) : (
                <div className="space-y-6">
                  {filteredVocabCategories.map((cat) => (
                    <section
                      key={cat.id}
                      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
                    >
                      <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="font-editorial text-xl font-semibold text-slate-900">
                            {cat.title}
                          </h3>
                          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                            {cat.description} · {cat.entries.length} words
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => launchTopicVocabQuiz(cat.id, vocabQuizMode)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
                        >
                          <ClipboardCheck className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Quiz this topic</span>
                        </button>
                      </div>

                      <div className="divide-y divide-slate-100">
                        {cat.entries.map((entry, idx) => {
                          const key = `${selectedLang}:${entry.term.toLowerCase().trim()}`;
                          const alreadySaved = savedTermSet.has(key);

                          return (
                            <div
                              key={`${entry.term}_${idx}`}
                              className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <p className="text-base font-semibold text-slate-900">
                                  {entry.term}
                                  <span className="ml-2.5 font-mono text-xs font-normal text-blue-700">
                                    {entry.pronunciation}
                                  </span>
                                </p>
                                <p className="text-sm text-slate-600 mt-0.5">
                                  {entry.translation}
                                </p>
                                {entry.example && (
                                  <p className="text-xs text-slate-500 mt-0.5">
                                    {entry.example}
                                  </p>
                                )}
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleSpeak(entry.term.split("/")[0].trim(), false)
                                  }
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
                                >
                                  <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>Listen</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleSpeak(entry.term.split("/")[0].trim(), true)
                                  }
                                  className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg transition-colors whitespace-nowrap"
                                >
                                  Slow
                                </button>
                                <button
                                  type="button"
                                  disabled={alreadySaved}
                                  onClick={() =>
                                    void onSaveVocabulary(
                                      {
                                        term: entry.term,
                                        phonetic: entry.pronunciation,
                                        translation: entry.translation,
                                        example: entry.example || "",
                                      },
                                      selectedLang
                                    )
                                  }
                                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                                    alreadySaved
                                      ? "text-emerald-700 bg-emerald-50 cursor-default"
                                      : "text-blue-700 border border-blue-200 hover:bg-blue-50"
                                  }`}
                                >
                                  {alreadySaved ? (
                                    <>
                                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                      <span>Saved</span>
                                    </>
                                  ) : (
                                    <>
                                      <BookMarked
                                        className="w-3.5 h-3.5"
                                        aria-hidden="true"
                                      />
                                      <span>Save</span>
                                    </>
                                  )}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* TAB 5: SENTENCE FORMING LAB & SECTION MASTERY TESTS */}
      {subTab === "sentences" && (
        <div className="mt-8 space-y-8">
          {/* Inline Quiz Runner if user launches a section test from the Mastery Strip */}
          {activeQuiz ? (
            renderQuizPanel()
          ) : (
            <>
              {/* 4-Card Section Mastery Strip */}
              <section aria-label="Section test progress">
                <div className="flex items-baseline justify-between gap-4 mb-3">
                  <h2 className="font-editorial text-xl font-semibold text-slate-900">
                    {guide.name} mastery checkpoints
                  </h2>
                  <p className="text-xs text-slate-500">
                    All quizzes run locally with free browser pronunciation
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
                    <div>
                      <p className="text-xs text-slate-500 mb-1">Alphabet & script</p>
                      <p className="font-mono text-2xl font-medium text-slate-900 tabular-nums">
                        {progress.alphabetBest
                          ? `${progress.alphabetBest.score}/${progress.alphabetBest.total}`
                          : "Not tested"}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={launchAlphabetQuiz}
                      className="w-full px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors text-center"
                    >
                      {progress.alphabetBest ? "Retake script test" : "Start script test"}
                    </button>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
                    <div>
                      <p className="text-xs text-slate-500 mb-1">How to read</p>
                      <p className="font-mono text-2xl font-medium text-slate-900 tabular-nums">
                        {progress.readingBest
                          ? `${progress.readingBest.score}/${progress.readingBest.total}`
                          : "Not tested"}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={launchReadingQuiz}
                      className="w-full px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors text-center"
                    >
                      {progress.readingBest ? "Retake reading test" : "Start reading test"}
                    </button>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
                    <div>
                      <p className="text-xs text-slate-500 mb-1">
                        Vocabulary ({totalVocabCount} words)
                      </p>
                      <p className="font-mono text-2xl font-medium text-slate-900 tabular-nums">
                        {progress.vocabBest
                          ? `${progress.vocabBest.score}/${progress.vocabBest.total}`
                          : "Not tested"}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => launchAllVocabQuiz("meaning")}
                      className="w-full px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors text-center"
                    >
                      {progress.vocabBest ? "Retake vocab test" : "Start 15-word test"}
                    </button>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
                    <div>
                      <p className="text-xs text-slate-500 mb-1">Sentences mastered</p>
                      <p className="font-mono text-2xl font-medium text-slate-900 tabular-nums">
                        {solvedSentenceCount}/{totalSentenceCount}
                      </p>
                    </div>
                    <p className="text-xs text-slate-500">
                      Writing mastered:{" "}
                      <span className="font-mono text-slate-700 tabular-nums">
                        {progress.masteredWriting.length}/{guide.writingDeck.length}
                      </span>
                    </p>
                  </div>
                </div>
              </section>

              {/* Interactive Sentence Builder Lab */}
              <section aria-label="Interactive sentence forming lab">
                <div className="mb-4">
                  <h2 className="font-editorial text-2xl font-semibold text-slate-900">
                    Sentence forming lab
                  </h2>
                  <p className="text-sm text-slate-600 mt-1">
                    Assemble natural {guide.name} sentences from shuffled word tiles, spot distractor traps, and learn the grammar behind each word order.
                  </p>
                </div>

                <SentenceBuilderLab
                  languageCode={selectedLang}
                  languageName={guide.name}
                  savedTermSet={savedTermSet}
                  onSaveVocabulary={onSaveVocabulary}
                  onSentenceSolved={(ids) => setSolvedSentenceCount(ids.length)}
                />
              </section>
            </>
          )}
        </div>
      )}
    </div>
  );
}
