import { useEffect, useState } from "react";
import {
  BookMarked,
  Check,
  CheckCircle2,
  RotateCcw,
  Volume2,
  X,
  XCircle,
} from "lucide-react";
import type { LanguageCode, VocabularyDraft } from "../types";
import { speakStaticPronunciation } from "../utils/staticSpeech";

export interface QuizQuestion {
  id: string;
  promptLabel: string;
  promptMain: string;
  promptSub?: string;
  audioText?: string;
  audioFirst?: boolean;
  options: Array<{
    id: string;
    label: string;
    sub?: string;
  }>;
  correctOptionId: string;
  explanation: string;
  saveableVocab?: VocabularyDraft;
}

interface SectionQuizRunnerProps {
  title: string;
  subtitle: string;
  languageCode: LanguageCode;
  questions: QuizQuestion[];
  savedTermSet?: Set<string>;
  onSaveVocabulary?: (draft: VocabularyDraft, languageCode: LanguageCode) => Promise<void>;
  onComplete?: (score: number, total: number) => void;
  onRetake: () => void;
  onClose: () => void;
}

export function SectionQuizRunner({
  title,
  subtitle,
  languageCode,
  questions,
  savedTermSet,
  onSaveVocabulary,
  onComplete,
  onRetake,
  onClose,
}: SectionQuizRunnerProps) {
  const [index, setIndex] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [missed, setMissed] = useState<QuizQuestion[]>([]);
  const [finished, setFinished] = useState(false);

  const current = questions[index];

  useEffect(() => {
    setIndex(0);
    setSelectedId(null);
    setScore(0);
    setStreak(0);
    setBestStreak(0);
    setMissed([]);
    setFinished(false);
  }, [questions]);

  // Auto-play audio on listening-first questions
  useEffect(() => {
    if (!finished && current?.audioFirst && current.audioText) {
      speakStaticPronunciation(current.audioText, languageCode, { slow: false });
    }
  }, [current, finished, languageCode]);

  if (!current && !finished) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
        <p className="text-sm text-slate-600 mb-4">
          Not enough items to generate a quiz for this selection yet.
        </p>
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg"
        >
          Back
        </button>
      </div>
    );
  }

  const handleChoose = (optionId: string) => {
    if (selectedId !== null || !current) return;
    setSelectedId(optionId);
    const isCorrect = optionId === current.correctOptionId;

    if (isCorrect) {
      setScore((s) => s + 1);
      setStreak((st) => {
        const next = st + 1;
        setBestStreak((b) => Math.max(b, next));
        return next;
      });
    } else {
      setStreak(0);
      setMissed((prev) => [...prev, current]);
    }

    if (current.audioText && !current.audioFirst) {
      speakStaticPronunciation(current.audioText, languageCode, { slow: false });
    }
  };

  const handleNext = () => {
    if (index + 1 < questions.length) {
      setIndex((i) => i + 1);
      setSelectedId(null);
    } else {
      setFinished(true);
      onComplete?.(score, questions.length);
    }
  };

  const accuracy =
    questions.length > 0 ? Math.round((score / questions.length) * 100) : 0;

  if (finished) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-slate-500 mb-1">
              Test complete · {title}
            </p>
            <h2 className="font-editorial text-3xl font-semibold text-slate-900">
              {accuracy >= 85
                ? "Strong command of this section"
                : accuracy >= 60
                  ? "Solid progress — keep building speed"
                  : "Good warm-up — review the missed items below"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close test"
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-4 pt-2">
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80">
            <p className="text-xs text-slate-500 mb-1">Score</p>
            <p className="font-mono text-2xl font-medium text-slate-900 tabular-nums">
              {score}/{questions.length}
            </p>
          </div>
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80">
            <p className="text-xs text-slate-500 mb-1">Accuracy</p>
            <p className="font-mono text-2xl font-medium text-slate-900 tabular-nums">
              {accuracy}%
            </p>
          </div>
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80">
            <p className="text-xs text-slate-500 mb-1">Best streak</p>
            <p className="font-mono text-2xl font-medium text-slate-900 tabular-nums">
              {bestStreak}
            </p>
          </div>
        </div>

        {missed.length > 0 && (
          <div className="pt-4 border-t border-slate-200">
            <h3 className="text-xs font-semibold text-slate-900 mb-3">
              Items to review ({missed.length})
            </h3>
            <div className="divide-y divide-slate-100 border-t border-slate-100">
              {missed.map((q) => {
                const correctOpt = q.options.find((o) => o.id === q.correctOptionId);
                const vocab = q.saveableVocab;
                const savedKey = vocab
                  ? `${languageCode}:${vocab.term.toLowerCase().trim()}`
                  : "";
                const isSaved = savedKey ? Boolean(savedTermSet?.has(savedKey)) : false;

                return (
                  <div
                    key={q.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900">
                        {q.audioFirst ? q.audioText : q.promptMain}
                        {correctOpt && (
                          <span className="font-normal text-slate-600">
                            {" "}
                            → {correctOpt.label}
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">{q.explanation}</p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {q.audioText && (
                        <button
                          type="button"
                          onClick={() =>
                            speakStaticPronunciation(q.audioText!, languageCode, {
                              slow: true,
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap"
                        >
                          <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Hear</span>
                        </button>
                      )}
                      {vocab && onSaveVocabulary && (
                        <button
                          type="button"
                          disabled={isSaved}
                          onClick={() => void onSaveVocabulary(vocab, languageCode)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                            isSaved
                              ? "text-emerald-700 bg-emerald-50"
                              : "text-blue-700 border border-blue-200 hover:bg-blue-50"
                          }`}
                        >
                          {isSaved ? (
                            <>
                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Saved</span>
                            </>
                          ) : (
                            <>
                              <BookMarked className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Save</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
          >
            Back to section
          </button>
          <button
            type="button"
            onClick={onRetake}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            <span>Retake with new shuffle</span>
          </button>
        </div>
      </div>
    );
  }

  const isAnswered = selectedId !== null;
  const isCorrect = selectedId === current.correctOptionId;
  const progressPct = Math.round(((index + (isAnswered ? 1 : 0)) / questions.length) * 100);

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
      {/* Quiz Top Bar */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500 tabular-nums">
            <span>{title}</span>
            <span aria-hidden="true"> · </span>
            <span>
              Question {index + 1} of {questions.length}
            </span>
            <span aria-hidden="true"> · </span>
            <span>
              Score {score} · Streak {streak}
            </span>
          </p>
          <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          Exit test
        </button>
      </div>

      {/* Progress Bar */}
      <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
        <div
          className="h-full bg-blue-700 transition-transform duration-200 origin-left"
          style={{ transform: `scaleX(${Math.max(0.04, progressPct / 100)})` }}
        />
      </div>

      {/* Question Prompt */}
      <div className="py-4 text-center max-w-xl mx-auto">
        <p className="text-xs font-medium text-slate-500 mb-2">
          {current.promptLabel}
        </p>

        {current.audioFirst && current.audioText ? (
          <div className="flex flex-col items-center gap-3 my-2">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() =>
                  speakStaticPronunciation(current.audioText!, languageCode, {
                    slow: false,
                  })
                }
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
              >
                <Volume2 className="w-4 h-4" aria-hidden="true" />
                <span>Play audio</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  speakStaticPronunciation(current.audioText!, languageCode, {
                    slow: true,
                  })
                }
                className="px-4 py-3 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
              >
                Play slowly
              </button>
            </div>
            {isAnswered && (
              <p className="font-editorial text-2xl font-semibold text-slate-900 mt-1">
                {current.audioText}
              </p>
            )}
          </div>
        ) : (
          <>
            <p className="font-editorial text-3xl sm:text-4xl font-semibold text-slate-900">
              {current.promptMain}
            </p>
            {current.promptSub && (
              <p className="mt-2 font-mono text-sm text-blue-700">
                {current.promptSub}
              </p>
            )}
            {current.audioText && (
              <div className="mt-3 flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    speakStaticPronunciation(current.audioText!, languageCode, {
                      slow: false,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                >
                  <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Listen</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    speakStaticPronunciation(current.audioText!, languageCode, {
                      slow: true,
                    })
                  }
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg"
                >
                  Slow
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Options Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl mx-auto">
        {current.options.map((opt, idx) => {
          const isThisSelected = selectedId === opt.id;
          const isThisCorrect = opt.id === current.correctOptionId;

          let styleClass =
            "bg-white border-slate-200 hover:border-blue-500 text-slate-900";
          if (isAnswered) {
            if (isThisCorrect) {
              styleClass = "bg-emerald-50 border-emerald-500 text-emerald-950";
            } else if (isThisSelected && !isThisCorrect) {
              styleClass = "bg-red-50 border-red-400 text-red-950";
            } else {
              styleClass = "bg-slate-50 border-slate-200 text-slate-400";
            }
          }

          return (
            <button
              key={opt.id}
              type="button"
              disabled={isAnswered}
              onClick={() => handleChoose(opt.id)}
              className={`p-4 rounded-xl border text-left transition-colors flex items-start gap-3 ${styleClass}`}
            >
              <span className="font-mono text-xs text-slate-400 mt-0.5 tabular-nums">
                {idx + 1}.
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold leading-snug">{opt.label}</p>
                {opt.sub && (
                  <p className="mt-0.5 font-mono text-xs opacity-75">{opt.sub}</p>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Instant Feedback Footer */}
      {isAnswered && (
        <div className="max-w-2xl mx-auto p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p
              className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                isCorrect ? "text-emerald-700" : "text-red-700"
              }`}
            >
              {isCorrect ? (
                <>
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  <span>Correct</span>
                </>
              ) : (
                <>
                  <XCircle className="w-4 h-4" aria-hidden="true" />
                  <span>Not quite</span>
                </>
              )}
            </p>
            <p className="text-sm text-slate-700 leading-relaxed">
              {current.explanation}
            </p>
          </div>
          <button
            type="button"
            onClick={handleNext}
            className="px-4 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {index + 1 < questions.length ? "Next question" : "See results"}
          </button>
        </div>
      )}
    </div>
  );
}
