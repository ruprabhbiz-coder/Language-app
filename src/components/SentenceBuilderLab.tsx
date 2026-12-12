import { useEffect, useMemo, useState } from "react";
import {
  BookMarked,
  Check,
  CheckCircle2,
  Lightbulb,
  RotateCcw,
  Undo2,
  Volume2,
  XCircle,
} from "lucide-react";
import {
  SENTENCE_CHALLENGES_BY_LANG,
  type SentenceChallenge,
} from "../data/foundationsSentences";
import type { CoreFoundationLang } from "../data/foundationsTypes";
import type { LanguageCode, VocabularyDraft } from "../types";
import { speakStaticPronunciation } from "../utils/staticSpeech";

interface SentenceBuilderLabProps {
  languageCode: CoreFoundationLang;
  languageName: string;
  savedTermSet: Set<string>;
  onSaveVocabulary: (draft: VocabularyDraft, languageCode: LanguageCode) => Promise<void>;
  onSentenceSolved?: (solvedIds: string[]) => void;
}

interface TileItem {
  id: string;
  token: string;
  reading: string;
  isDistractor: boolean;
}

function deterministicShuffle<T>(arr: T[], seedStr: string): T[] {
  const copy = [...arr];
  let seed = 0;
  for (let i = 0; i < seedStr.length; i++) {
    seed = (seed * 31 + seedStr.charCodeAt(i)) >>> 0;
  }
  for (let i = copy.length - 1; i > 0; i--) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function SentenceBuilderLab({
  languageCode,
  languageName,
  savedTermSet,
  onSaveVocabulary,
  onSentenceSolved,
}: SentenceBuilderLabProps) {
  const allChallenges = SENTENCE_CHALLENGES_BY_LANG[languageCode];
  const [levelFilter, setLevelFilter] = useState<"ALL" | "A1" | "A2" | "B1">("ALL");
  const [currentIdx, setCurrentIdx] = useState(0);
  const [showReadings, setShowReadings] = useState(true);
  const [selectedTileIds, setSelectedTileIds] = useState<string[]>([]);
  const [checkState, setCheckState] = useState<"idle" | "correct" | "wrong">("idle");
  const [shuffleNonce, setShuffleNonce] = useState(0);

  const storageKey = `parlo_solved_sentences_${languageCode}`;
  const [solvedIds, setSolvedIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      const raw = localStorage.getItem(`parlo_solved_sentences_${languageCode}`);
      setSolvedIds(raw ? (JSON.parse(raw) as string[]) : []);
    } catch {
      setSolvedIds([]);
    }
    setLevelFilter("ALL");
    setCurrentIdx(0);
    setSelectedTileIds([]);
    setCheckState("idle");
  }, [languageCode]);

  const challenges = useMemo(
    () =>
      levelFilter === "ALL"
        ? allChallenges
        : allChallenges.filter((c) => c.level === levelFilter),
    [allChallenges, levelFilter]
  );

  const activeChallenge: SentenceChallenge =
    challenges[currentIdx] || challenges[0] || allChallenges[0];

  useEffect(() => {
    setSelectedTileIds([]);
    setCheckState("idle");
  }, [activeChallenge.id, levelFilter]);

  const tilePool: TileItem[] = useMemo(() => {
    const coreTiles: TileItem[] = activeChallenge.tokens.map((token, idx) => ({
      id: `tok_${idx}`,
      token,
      reading: activeChallenge.tokenReadings[idx] || "",
      isDistractor: false,
    }));
    const distractorTiles: TileItem[] = (activeChallenge.distractors || []).map(
      (d, idx) => ({
        id: `dist_${idx}`,
        token: d.token,
        reading: d.reading,
        isDistractor: true,
      })
    );
    return deterministicShuffle(
      [...coreTiles, ...distractorTiles],
      `${activeChallenge.id}_${shuffleNonce}`
    );
  }, [activeChallenge, shuffleNonce]);

  const tileById = useMemo(
    () => Object.fromEntries(tilePool.map((t) => [t.id, t])),
    [tilePool]
  );

  const handleToggleTile = (tileId: string) => {
    if (checkState === "correct") return;
    setCheckState("idle");
    if (selectedTileIds.includes(tileId)) {
      setSelectedTileIds((prev) => prev.filter((id) => id !== tileId));
    } else {
      setSelectedTileIds((prev) => [...prev, tileId]);
    }
  };

  const handleHintNextTile = () => {
    if (checkState === "correct") return;
    setCheckState("idle");
    // Find first position where current selection diverges or ends
    let prefixMatchLen = 0;
    for (let i = 0; i < selectedTileIds.length; i++) {
      const placed = tileById[selectedTileIds[i]];
      if (placed && placed.token === activeChallenge.tokens[i]) {
        prefixMatchLen = i + 1;
      } else {
        break;
      }
    }
    const cleanPrefix = selectedTileIds.slice(0, prefixMatchLen);
    const neededToken = activeChallenge.tokens[prefixMatchLen];
    if (!neededToken) return;
    const candidate = tilePool.find(
      (t) =>
        !t.isDistractor &&
        t.token === neededToken &&
        !cleanPrefix.includes(t.id)
    );
    if (candidate) {
      setSelectedTileIds([...cleanPrefix, candidate.id]);
    }
  };

  const handleCheck = () => {
    const assembled = selectedTileIds.map((id) => tileById[id]?.token ?? "");
    const exactMatch =
      assembled.length === activeChallenge.tokens.length &&
      assembled.every((tok, idx) => tok === activeChallenge.tokens[idx]);

    if (exactMatch) {
      setCheckState("correct");
      speakStaticPronunciation(activeChallenge.fullSentence, languageCode, {
        slow: false,
      });
      if (!solvedIds.includes(activeChallenge.id)) {
        const nextSolved = [...solvedIds, activeChallenge.id];
        setSolvedIds(nextSolved);
        try {
          localStorage.setItem(storageKey, JSON.stringify(nextSolved));
        } catch {
          // ignore storage limits
        }
        onSentenceSolved?.(nextSolved);
      }
    } else {
      setCheckState("wrong");
    }
  };

  const handleNextChallenge = () => {
    setCurrentIdx((prev) => (prev + 1) % challenges.length);
  };

  const savedKey = `${languageCode}:${activeChallenge.fullSentence.toLowerCase().trim()}`;
  const isSaved = savedTermSet.has(savedKey);

  return (
    <div className="space-y-6">
      {/* Filter & Progress Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-lg">
          {(["ALL", "A1", "A2", "B1"] as const).map((lvl) => (
            <button
              key={lvl}
              type="button"
              onClick={() => {
                setLevelFilter(lvl);
                setCurrentIdx(0);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                levelFilter === lvl
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {lvl === "ALL" ? "All levels" : `Level ${lvl}`}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-4 text-xs text-slate-600">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={showReadings}
              onChange={(e) => setShowReadings(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
            />
            <span>Show pronunciation hints</span>
          </label>
          <span className="font-mono text-slate-700 tabular-nums">
            {solvedIds.length}/{allChallenges.length} mastered
          </span>
        </div>
      </div>

      {/* Main Sentence Builder Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs text-slate-500 mb-1 tabular-nums">
              <span>
                Sentence {currentIdx + 1} of {challenges.length}
              </span>
              <span aria-hidden="true"> · </span>
              <span>{activeChallenge.topic}</span>
              <span aria-hidden="true"> · </span>
              <span>Level {activeChallenge.level}</span>
              {solvedIds.includes(activeChallenge.id) && (
                <>
                  <span aria-hidden="true"> · </span>
                  <span className="text-emerald-700 font-medium">Completed</span>
                </>
              )}
            </p>
            <h2 className="font-editorial text-2xl sm:text-3xl font-semibold text-slate-900">
              “{activeChallenge.english}”
            </h2>
          </div>

          <button
            type="button"
            onClick={() =>
              speakStaticPronunciation(activeChallenge.fullSentence, languageCode, {
                slow: true,
              })
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Hear target audio</span>
          </button>
        </div>

        {/* Answer Assembly Tray */}
        <div
          aria-label="Your assembled sentence"
          className={`min-h-[88px] p-4 rounded-xl border-2 border-dashed flex flex-wrap items-center gap-2.5 transition-colors ${
            checkState === "correct"
              ? "bg-emerald-50/60 border-emerald-400"
              : checkState === "wrong"
                ? "bg-red-50/50 border-red-300"
                : "bg-slate-50/70 border-slate-200"
          }`}
        >
          {selectedTileIds.length === 0 ? (
            <p className="text-sm text-slate-400">
              Tap the {languageName} word tiles below in the right order to form this sentence.
            </p>
          ) : (
            selectedTileIds.map((id) => {
              const tile = tileById[id];
              if (!tile) return null;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleToggleTile(id)}
                  className="px-3.5 py-2 bg-white border border-slate-300 hover:border-red-300 rounded-lg text-left transition-colors"
                >
                  <span className="block text-sm font-semibold text-slate-900">
                    {tile.token}
                  </span>
                  {showReadings && tile.reading && (
                    <span className="block font-mono text-[11px] text-slate-500">
                      {tile.reading}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>

        {/* Shuffled Word Tile Bank */}
        <div>
          <p className="text-xs font-medium text-slate-500 mb-2.5">
            Word bank (note: includes 1 extra distractor tile)
          </p>
          <div className="flex flex-wrap gap-2.5">
            {tilePool.map((tile) => {
              const isPlaced = selectedTileIds.includes(tile.id);
              return (
                <button
                  key={tile.id}
                  type="button"
                  disabled={isPlaced || checkState === "correct"}
                  onClick={() => handleToggleTile(tile.id)}
                  className={`px-3.5 py-2 rounded-lg border text-left transition-colors ${
                    isPlaced
                      ? "bg-slate-100 border-slate-200 text-slate-300 cursor-default"
                      : "bg-white border-slate-200 hover:border-blue-500 text-slate-900"
                  }`}
                >
                  <span className="block text-sm font-semibold">{tile.token}</span>
                  {showReadings && tile.reading && (
                    <span
                      className={`block font-mono text-[11px] ${
                        isPlaced ? "text-slate-300" : "text-slate-500"
                      }`}
                    >
                      {tile.reading}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Action Controls */}
        <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={selectedTileIds.length === 0 || checkState === "correct"}
              onClick={() => {
                setCheckState("idle");
                setSelectedTileIds((prev) => prev.slice(0, -1));
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-45 rounded-lg transition-colors whitespace-nowrap"
            >
              <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Undo</span>
            </button>
            <button
              type="button"
              disabled={selectedTileIds.length === 0 || checkState === "correct"}
              onClick={() => {
                setCheckState("idle");
                setSelectedTileIds([]);
              }}
              className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 disabled:opacity-45 rounded-lg whitespace-nowrap"
            >
              Clear
            </button>
            <button
              type="button"
              disabled={checkState === "correct"}
              onClick={handleHintNextTile}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 disabled:opacity-45 rounded-lg transition-colors whitespace-nowrap"
            >
              <Lightbulb className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Place next word</span>
            </button>
          </div>

          <div className="flex items-center gap-2.5">
            {checkState !== "correct" ? (
              <button
                type="button"
                disabled={selectedTileIds.length === 0}
                onClick={handleCheck}
                className="px-5 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-45 rounded-lg transition-colors whitespace-nowrap"
              >
                Check sentence
              </button>
            ) : (
              <button
                type="button"
                onClick={handleNextChallenge}
                className="px-5 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
              >
                Next sentence
              </button>
            )}
          </div>
        </div>

        {/* Verification & Grammar Insight */}
        {checkState !== "idle" && (
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p
                className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                  checkState === "correct" ? "text-emerald-700" : "text-red-700"
                }`}
              >
                {checkState === "correct" ? (
                  <>
                    <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                    <span>Correct sentence</span>
                  </>
                ) : (
                  <>
                    <XCircle className="w-4 h-4" aria-hidden="true" />
                    <span>Not quite — check word order or remove the distractor tile</span>
                  </>
                )}
              </p>

              {checkState === "correct" && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      speakStaticPronunciation(
                        activeChallenge.fullSentence,
                        languageCode,
                        { slow: false }
                      )
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md"
                  >
                    <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Listen</span>
                  </button>
                  <button
                    type="button"
                    disabled={isSaved}
                    onClick={() =>
                      void onSaveVocabulary(
                        {
                          term: activeChallenge.fullSentence,
                          phonetic: activeChallenge.fullPronunciation,
                          translation: activeChallenge.english,
                          example: activeChallenge.grammarNote,
                        },
                        languageCode
                      )
                    }
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md ${
                      isSaved
                        ? "text-emerald-700 bg-emerald-50"
                        : "text-blue-700 bg-white border border-blue-200 hover:bg-blue-50"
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
                        <span>Save sentence</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>

            {checkState === "correct" && (
              <>
                <p className="text-base font-semibold text-slate-900">
                  {activeChallenge.fullSentence}
                  <span className="ml-2 font-mono text-xs font-normal text-blue-700">
                    {activeChallenge.fullPronunciation}
                  </span>
                </p>
                <p className="text-sm text-slate-700 leading-relaxed">
                  {activeChallenge.grammarNote}
                </p>
              </>
            )}

            {checkState === "wrong" && (
              <p className="text-xs text-slate-600">
                Hint: {activeChallenge.grammarNote}
              </p>
            )}
          </div>
        )}

        {/* Quick Sentence Switcher Dots */}
        <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {challenges.map((ch, idx) => {
              const isSolved = solvedIds.includes(ch.id);
              const isCurrent = idx === currentIdx;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => setCurrentIdx(idx)}
                  className={`w-8 h-8 rounded-lg font-mono text-xs font-medium transition-colors tabular-nums ${
                    isCurrent
                      ? "bg-slate-900 text-white"
                      : isSolved
                        ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => {
              setSelectedTileIds([]);
              setCheckState("idle");
              setShuffleNonce((n) => n + 1);
            }}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reshuffle tiles</span>
          </button>
        </div>
      </div>
    </div>
  );
}
