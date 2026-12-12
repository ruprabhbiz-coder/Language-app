import { useMemo, useState } from "react";
import type { User } from "firebase/auth";
import {
  Check,
  ClipboardCheck,
  Loader2,
  Plus,
  RotateCw,
  Search,
  Trash2,
  Volume2,
} from "lucide-react";
import { LANGUAGE_BY_CODE, LANGUAGES } from "../data/languages";
import { playPronunciationAudio } from "../services/geminiApi";
import type {
  LanguageCode,
  MasteryStatus,
  VocabularyDraft,
  VocabularyItem,
} from "../types";
import {
  buildSavedVocabQuiz,
  type VocabQuizMode,
} from "../utils/foundationsQuizGenerators";
import { speakStaticPronunciation } from "../utils/staticSpeech";
import { SectionQuizRunner, type QuizQuestion } from "./SectionQuizRunner";

interface VocabularyViewProps {
  user: User | null;
  items: VocabularyItem[];
  defaultLanguage: LanguageCode;
  isLoading: boolean;
  onAddWord: (draft: VocabularyDraft, languageCode: LanguageCode) => Promise<void>;
  onReviewWord: (id: string, mastery: MasteryStatus, reviewCount: number) => Promise<void>;
  onDeleteWord: (id: string) => Promise<void>;
  onSignIn: () => void;
  onNotify: (msg: string) => void;
}

const MASTERY_LABELS: Record<MasteryStatus, string> = {
  new: "New",
  learning: "Reviewing",
  mastered: "Mastered",
};

const QUIZ_MODES: Array<{ id: VocabQuizMode; label: string }> = [
  { id: "meaning", label: "Meaning" },
  { id: "listening", label: "Listening" },
  { id: "reverse", label: "Reverse recall" },
];

export function VocabularyView({
  user,
  items,
  defaultLanguage,
  isLoading,
  onAddWord,
  onReviewWord,
  onDeleteWord,
  onSignIn,
  onNotify,
}: VocabularyViewProps) {
  const [filterLang, setFilterLang] = useState<LanguageCode | "all">("all");
  const [filterMastery, setFilterMastery] = useState<MasteryStatus | "all">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [showAddForm, setShowAddForm] = useState(false);

  const [newLang, setNewLang] = useState<LanguageCode>(defaultLanguage);
  const [newTerm, setNewTerm] = useState("");
  const [newPhonetic, setNewPhonetic] = useState("");
  const [newTranslation, setNewTranslation] = useState("");
  const [newExample, setNewExample] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const [playingId, setPlayingId] = useState<string | null>(null);
  const [reviewMode, setReviewMode] = useState(false);
  const [reviewIndex, setReviewIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);

  const [quizMode, setQuizMode] = useState(false);
  const [quizType, setQuizType] = useState<VocabQuizMode>("meaning");
  const [quizQuestions, setQuizQuestions] = useState<QuizQuestion[]>([]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (filterLang !== "all" && item.languageCode !== filterLang) return false;
      if (filterMastery !== "all" && item.mastery !== filterMastery) return false;
      if (
        q &&
        !item.term.toLowerCase().includes(q) &&
        !item.translation.toLowerCase().includes(q) &&
        !item.example.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [items, filterLang, filterMastery, searchQuery]);

  const quizLanguageCode: LanguageCode =
    filterLang !== "all"
      ? filterLang
      : filteredItems[0]?.languageCode || defaultLanguage;

  const startSavedQuiz = (mode: VocabQuizMode = quizType) => {
    if (filteredItems.length < 4) {
      onNotify("Save at least 4 words in the current filter to start a quiz.");
      return;
    }
    setReviewMode(false);
    setQuizType(mode);
    setQuizQuestions(
      buildSavedVocabQuiz(filteredItems, mode, Math.min(12, filteredItems.length))
    );
    setQuizMode(true);
  };

  const handlePlay = async (item: VocabularyItem, slow = false) => {
    setPlayingId(item.id);
    try {
      const lang = LANGUAGE_BY_CODE[item.languageCode];
      await playPronunciationAudio({
        text: item.term,
        voiceName: lang.defaultVoice,
        slow,
        targetLanguage: lang.name,
      });
    } catch {
      const ok = speakStaticPronunciation(item.term, item.languageCode, { slow });
      if (!ok) {
        onNotify("Could not play pronunciation.");
      }
    } finally {
      setPlayingId((curr) => (curr === item.id ? null : curr));
    }
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTerm.trim() || !newTranslation.trim()) return;
    setIsSaving(true);
    try {
      await onAddWord(
        {
          term: newTerm.trim(),
          phonetic: newPhonetic.trim(),
          translation: newTranslation.trim(),
          example: newExample.trim(),
        },
        newLang
      );
      setNewTerm("");
      setNewPhonetic("");
      setNewTranslation("");
      setNewExample("");
      setShowAddForm(false);
    } finally {
      setIsSaving(false);
    }
  };

  const activeReviewCard = reviewMode ? filteredItems[reviewIndex] : null;

  const handleFlashcardRate = async (mastery: MasteryStatus) => {
    if (!activeReviewCard) return;
    await onReviewWord(
      activeReviewCard.id,
      mastery,
      activeReviewCard.reviewCount + 1
    );
    setFlipped(false);
    if (reviewIndex + 1 < filteredItems.length) {
      setReviewIndex((i) => i + 1);
    } else {
      setReviewMode(false);
      setReviewIndex(0);
      onNotify("Flashcard review complete.");
    }
  };

  const masteredCount = items.filter((i) => i.mastery === "mastered").length;

  return (
    <div className="max-w-[1360px] mx-auto px-5 sm:px-8 py-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <p className="text-xs font-medium text-slate-500 mb-1.5 tabular-nums">
            <span>{items.length} saved expressions</span>
            <span aria-hidden="true"> · </span>
            <span>{masteredCount} mastered</span>
            {!user && (
              <>
                <span aria-hidden="true"> · </span>
                <span>Local session only</span>
              </>
            )}
          </p>
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold text-slate-900 tracking-tight">
            Vocabulary notebook
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {filteredItems.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => {
                  if (quizMode) {
                    setQuizMode(false);
                  } else {
                    startSavedQuiz(quizType);
                  }
                }}
                className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  quizMode
                    ? "bg-slate-900 border-slate-900 text-white"
                    : "bg-white border-slate-200 text-slate-800 hover:bg-slate-50"
                }`}
              >
                <ClipboardCheck className="w-4 h-4" aria-hidden="true" />
                <span>{quizMode ? "Exit quiz" : "Quiz saved words"}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setQuizMode(false);
                  setReviewMode((prev) => !prev);
                  setReviewIndex(0);
                  setFlipped(false);
                }}
                className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  reviewMode
                    ? "bg-slate-900 border-slate-900 text-white"
                    : "bg-white border-slate-200 text-slate-800 hover:bg-slate-50"
                }`}
              >
                <RotateCw className="w-4 h-4" aria-hidden="true" />
                <span>{reviewMode ? "Exit flashcards" : "Review flashcards"}</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setShowAddForm((prev) => !prev)}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Add phrase</span>
          </button>
        </div>
      </div>

      {!user && (
        <div className="mt-6 px-5 py-4 bg-white border border-slate-200 rounded-xl flex flex-wrap items-center justify-between gap-4">
          <p className="text-sm text-slate-600">
            Sign in with Google to sync your saved expressions and review progress across devices.
          </p>
          <button
            type="button"
            onClick={onSignIn}
            className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Sign in to sync
          </button>
        </div>
      )}

      {/* Add Word Form */}
      {showAddForm && (
        <form
          onSubmit={handleAddSubmit}
          className="mt-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <h2 className="font-editorial text-xl font-semibold text-slate-900">
            Add a word or phrase
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div>
              <label
                htmlFor="vocab-lang"
                className="block text-xs font-medium text-slate-600 mb-1.5"
              >
                Language
              </label>
              <select
                id="vocab-lang"
                value={newLang}
                onChange={(e) => setNewLang(e.target.value as LanguageCode)}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-600"
              >
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="vocab-term"
                className="block text-xs font-medium text-slate-600 mb-1.5"
              >
                Word or phrase
              </label>
              <input
                id="vocab-term"
                type="text"
                required
                maxLength={160}
                value={newTerm}
                onChange={(e) => setNewTerm(e.target.value)}
                placeholder="¿Me pones un cortado?"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-600"
              />
            </div>
            <div>
              <label
                htmlFor="vocab-translation"
                className="block text-xs font-medium text-slate-600 mb-1.5"
              >
                English meaning
              </label>
              <input
                id="vocab-translation"
                type="text"
                required
                maxLength={240}
                value={newTranslation}
                onChange={(e) => setNewTranslation(e.target.value)}
                placeholder="Could I get a cortado?"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-600"
              />
            </div>
            <div>
              <label
                htmlFor="vocab-phonetic"
                className="block text-xs font-medium text-slate-600 mb-1.5"
              >
                Pronunciation note (optional)
              </label>
              <input
                id="vocab-phonetic"
                type="text"
                maxLength={160}
                value={newPhonetic}
                onChange={(e) => setNewPhonetic(e.target.value)}
                placeholder="meh POH-nehs oon kor-TAH-doh"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-600"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="vocab-example"
              className="block text-xs font-medium text-slate-600 mb-1.5"
            >
              Example sentence (optional)
            </label>
            <input
              id="vocab-example"
              type="text"
              maxLength={320}
              value={newExample}
              onChange={(e) => setNewExample(e.target.value)}
              placeholder="Buenos días, ¿me pones un cortado con leche de avena?"
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-600"
            />
          </div>

          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
            >
              {isSaving ? "Saving..." : "Save to notebook"}
            </button>
          </div>
        </form>
      )}

      {/* Saved Words Quiz Mode */}
      {quizMode ? (
        <div className="mt-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              role="group"
              aria-label="Choose saved vocabulary quiz mode"
              className="inline-flex items-center p-1 bg-slate-100 rounded-lg"
            >
              {QUIZ_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => startSavedQuiz(m.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    quizType === m.id
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <p className="text-xs text-slate-500">
              Testing {Math.min(12, filteredItems.length)} saved expressions with free browser audio
            </p>
          </div>

          <SectionQuizRunner
            title="Saved vocabulary test"
            subtitle={`Mode: ${
              QUIZ_MODES.find((m) => m.id === quizType)?.label || "Meaning"
            }`}
            languageCode={quizLanguageCode}
            questions={quizQuestions}
            onRetake={() => startSavedQuiz(quizType)}
            onClose={() => setQuizMode(false)}
          />
        </div>
      ) : reviewMode && activeReviewCard ? (
        /* Flashcard Review Mode */
        <div className="mt-8 max-w-2xl mx-auto bg-white border border-slate-200 rounded-xl p-8">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-6 tabular-nums">
            <span>
              {LANGUAGE_BY_CODE[activeReviewCard.languageCode].name} · Card{" "}
              {reviewIndex + 1} of {filteredItems.length}
            </span>
            <span>{MASTERY_LABELS[activeReviewCard.mastery]}</span>
          </div>

          <div className="py-8 text-center">
            <p className="font-editorial text-3xl font-semibold text-slate-900 mb-2">
              {activeReviewCard.term}
            </p>
            {activeReviewCard.phonetic && (
              <p className="font-mono text-sm text-slate-500 mb-5">
                {activeReviewCard.phonetic}
              </p>
            )}

            <button
              type="button"
              onClick={() => void handlePlay(activeReviewCard, false)}
              disabled={playingId === activeReviewCard.id}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
            >
              {playingId === activeReviewCard.id ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>Hear pronunciation</span>
            </button>

            {flipped ? (
              <div className="mt-8 pt-6 border-t border-slate-200">
                <p className="text-lg font-medium text-slate-900">
                  {activeReviewCard.translation}
                </p>
                {activeReviewCard.example && (
                  <p className="mt-2 text-sm text-slate-600">
                    {activeReviewCard.example}
                  </p>
                )}
              </div>
            ) : (
              <div className="mt-8">
                <button
                  type="button"
                  onClick={() => setFlipped(true)}
                  className="px-5 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
                >
                  Reveal meaning
                </button>
              </div>
            )}
          </div>

          {flipped && (
            <div className="pt-6 border-t border-slate-200 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => void handleFlashcardRate("learning")}
                className="px-4 py-2.5 text-sm font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 rounded-lg transition-colors"
              >
                Still reviewing
              </button>
              <button
                type="button"
                onClick={() => void handleFlashcardRate("mastered")}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors"
              >
                <Check className="w-4 h-4" aria-hidden="true" />
                <span>Mark mastered</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Filter Controls */}
          <div className="mt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter by language"
                value={filterLang}
                onChange={(e) => setFilterLang(e.target.value as LanguageCode | "all")}
                className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700"
              >
                <option value="all">All languages</option>
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.name}
                  </option>
                ))}
              </select>

              <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
                {(["all", "new", "learning", "mastered"] as const).map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setFilterMastery(status)}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      filterMastery === status
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {status === "all" ? "All" : MASTERY_LABELS[status]}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative w-full sm:w-64">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search expressions..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          {/* Vocabulary List */}
          <div className="mt-6 bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
            {isLoading ? (
              <div className="p-10 text-center text-sm text-slate-500">
                Loading your vocabulary notebook...
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="p-12 text-center max-w-md mx-auto">
                <h2 className="font-editorial text-xl font-semibold text-slate-900 mb-2">
                  No saved expressions yet
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Save words from Foundations, quizzes, or conversation breakdowns—or add your own expression above.
                </p>
              </div>
            ) : (
              filteredItems.map((item) => {
                const lang = LANGUAGE_BY_CODE[item.languageCode];
                const masteryColor =
                  item.mastery === "mastered"
                    ? "text-emerald-700"
                    : item.mastery === "learning"
                      ? "text-amber-700"
                      : "text-slate-500";

                return (
                  <div
                    key={item.id}
                    className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <p className="text-xs text-slate-500 mb-1">
                        <span>{lang.name}</span>
                        <span aria-hidden="true"> · </span>
                        <span className={`font-medium ${masteryColor}`}>
                          {MASTERY_LABELS[item.mastery]}
                        </span>
                        <span aria-hidden="true"> · </span>
                        <span className="tabular-nums">
                          {item.reviewCount}{" "}
                          {item.reviewCount === 1 ? "review" : "reviews"}
                        </span>
                      </p>
                      <p className="text-base font-semibold text-slate-900">
                        {item.term}
                        {item.phonetic && (
                          <span className="ml-2 font-mono text-xs font-normal text-slate-500">
                            {item.phonetic}
                          </span>
                        )}
                      </p>
                      <p className="text-sm text-slate-700 mt-0.5">{item.translation}</p>
                      {item.example && (
                        <p className="text-xs text-slate-500 mt-1">{item.example}</p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handlePlay(item, false)}
                        disabled={playingId === item.id}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
                      >
                        {playingId === item.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>Listen</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          void onReviewWord(
                            item.id,
                            item.mastery === "mastered" ? "learning" : "mastered",
                            item.reviewCount + 1
                          )
                        }
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
                      >
                        {item.mastery === "mastered" ? "Review again" : "Mark mastered"}
                      </button>

                      <button
                        type="button"
                        aria-label={`Delete ${item.term}`}
                        onClick={() => void onDeleteWord(item.id)}
                        className="p-2 text-slate-400 hover:text-red-600 rounded-lg transition-colors"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </>
      )}
    </div>
  );
}
