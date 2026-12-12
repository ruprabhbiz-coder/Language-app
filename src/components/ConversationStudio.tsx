import { useCallback, useEffect, useRef, useState } from "react";
import type { User } from "firebase/auth";
import {
  BookMarked,
  Check,
  CheckCircle2,
  Languages,
  Lightbulb,
  Loader2,
  Mic,
  MicOff,
  PhoneOff,
  RotateCcw,
  Send,
  Sparkles,
  Volume2,
} from "lucide-react";
import {
  CEFR_LEVELS,
  LANGUAGE_BY_CODE,
  LANGUAGES,
  VOICE_OPTIONS,
} from "../data/languages";
import { useLiveVoice } from "../hooks/useLiveVoice";
import {
  playPronunciationAudio,
  requestCoachingFeedback,
  requestPhraseBreakdown,
  requestReplyHints,
  requestSessionSummary,
  sendTextChatTurn,
  type LiveSessionConfigPayload,
} from "../services/geminiApi";
import type {
  CefrLevel,
  CorrectionStyle,
  HintSuggestion,
  LanguageCode,
  ScenarioDefinition,
  SessionSummary,
  SpeakingSpeed,
  TranscriptTurn,
  VocabularyDraft,
} from "../types";
import { ScenarioImage } from "./ScenarioImage";
import { VoiceVisualizer } from "./VoiceVisualizer";

interface ConversationStudioProps {
  user: User | null;
  languageCode: LanguageCode;
  cefrLevel: CefrLevel;
  scenario: ScenarioDefinition;
  savedTermSet: Set<string>;
  onChangeLanguage: (code: LanguageCode) => void;
  onChangeCefr: (level: CefrLevel) => void;
  onOpenScenarios: () => void;
  onSaveVocabulary: (draft: VocabularyDraft, languageCode: LanguageCode) => Promise<void>;
  onCompleteSession: (payload: {
    languageCode: LanguageCode;
    languageName: string;
    cefrLevel: CefrLevel;
    scenarioId: string;
    scenarioTitle: string;
    partnerName: string;
    mode: "voice" | "text";
    durationSeconds: number;
    turnCount: number;
    summary: SessionSummary;
    transcriptPreview: string[];
  }) => Promise<boolean>;
  onSignIn: () => void;
  onNotify: (message: string) => void;
}

function formatElapsed(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function ConversationStudio({
  user,
  languageCode,
  cefrLevel,
  scenario,
  savedTermSet,
  onChangeLanguage,
  onChangeCefr,
  onOpenScenarios,
  onSaveVocabulary,
  onCompleteSession,
  onSignIn,
  onNotify,
}: ConversationStudioProps) {
  const language = LANGUAGE_BY_CODE[languageCode];
  const partnerName = language.defaultPartnerName;

  const [mode, setMode] = useState<"voice" | "text">("voice");
  const [speakingSpeed, setSpeakingSpeed] = useState<SpeakingSpeed>("natural");
  const [correctionStyle, setCorrectionStyle] = useState<CorrectionStyle>("gentle");
  const [voiceName, setVoiceName] = useState<string>(scenario.voiceName || language.defaultVoice);
  const [autoCoach, setAutoCoach] = useState<boolean>(true);
  const [autoPlayTextReplies, setAutoPlayTextReplies] = useState<boolean>(true);

  const [turns, setTurns] = useState<TranscriptTurn[]>([]);
  const [draftInput, setDraftInput] = useState("");
  const [isSendingText, setIsSendingText] = useState(false);
  const [textError, setTextError] = useState<string | null>(null);
  const [completedGoals, setCompletedGoals] = useState<Record<number, boolean>>({});
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [sessionActive, setSessionActive] = useState(false);

  const [hints, setHints] = useState<HintSuggestion[]>([]);
  const [isLoadingHints, setIsLoadingHints] = useState(false);
  const [playingTurnId, setPlayingTurnId] = useState<string | null>(null);

  const [reviewSummary, setReviewSummary] = useState<SessionSummary | null>(null);
  const [isGeneratingSummary, setIsGeneratingSummary] = useState(false);
  const [savedToCloud, setSavedToCloud] = useState(false);

  const turnsRef = useRef<TranscriptTurn[]>(turns);
  turnsRef.current = turns;

  const activeUserTurnIdRef = useRef<string | null>(null);
  const activePartnerTurnIdRef = useRef<string | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  // Sync voice preset when scenario or language changes while idle
  useEffect(() => {
    if (!sessionActive) {
      setVoiceName(scenario.voiceName || language.defaultVoice);
    }
  }, [scenario.id, scenario.voiceName, language.defaultVoice, sessionActive]);

  // Reset conversation when scenario or language changes
  useEffect(() => {
    setTurns([]);
    setHints([]);
    setCompletedGoals({});
    setElapsedSeconds(0);
    setReviewSummary(null);
    setSavedToCloud(false);
    setTextError(null);
    activeUserTurnIdRef.current = null;
    activePartnerTurnIdRef.current = null;
    setSessionActive(false);
  }, [scenario.id, languageCode]);

  // Timer tick when session is active
  useEffect(() => {
    if (!sessionActive) return;
    const timer = window.setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [sessionActive]);

  // Auto-scroll transcript when turns update
  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns.length, hints.length]);

  const buildConfig = useCallback(
    (override?: Partial<LiveSessionConfigPayload>): LiveSessionConfigPayload => ({
      targetLanguage: language.name,
      nativeLanguage: "English",
      cefrLevel,
      scenarioTitle: scenario.title,
      partnerName,
      partnerRole: scenario.partnerRole,
      scenarioContext: scenario.context,
      speakingSpeed,
      correctionStyle,
      voiceName,
      ...override,
    }),
    [
      language.name,
      cefrLevel,
      scenario.title,
      scenario.partnerRole,
      scenario.context,
      partnerName,
      speakingSpeed,
      correctionStyle,
      voiceName,
    ]
  );

  const runCoachingForTurn = useCallback(
    async (turnId: string, utterance: string, previousPartnerTurn?: string) => {
      if (!utterance.trim() || utterance.trim().length < 2) return;
      setTurns((prev) =>
        prev.map((t) => (t.id === turnId ? { ...t, isLoadingCoaching: true } : t))
      );
      try {
        const coaching = await requestCoachingFeedback({
          targetLanguage: language.name,
          nativeLanguage: "English",
          cefrLevel,
          utterance,
          previousPartnerTurn,
        });
        setTurns((prev) =>
          prev.map((t) =>
            t.id === turnId ? { ...t, coaching, isLoadingCoaching: false } : t
          )
        );
      } catch (err) {
        setTurns((prev) =>
          prev.map((t) => (t.id === turnId ? { ...t, isLoadingCoaching: false } : t))
        );
        onNotify(err instanceof Error ? err.message : "Could not load coaching note.");
      }
    },
    [language.name, cefrLevel, onNotify]
  );

  const handleInputTranscript = useCallback((chunk: string) => {
    if (!chunk) return;
    activePartnerTurnIdRef.current = null;
    setTurns((prev) => {
      const currentId = activeUserTurnIdRef.current;
      if (currentId) {
        return prev.map((t) =>
          t.id === currentId
            ? {
                ...t,
                text: `${t.text}${t.text && !t.text.endsWith(" ") && !chunk.startsWith(" ") ? " " : ""}${chunk}`.trim(),
              }
            : t
        );
      }
      const id = `u_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      activeUserTurnIdRef.current = id;
      return [
        ...prev,
        {
          id,
          role: "user",
          text: chunk.trim(),
          timestamp: Date.now(),
        },
      ];
    });
  }, []);

  const handleOutputTranscript = useCallback((chunk: string) => {
    if (!chunk) return;
    // If user just finished speaking, trigger auto-coach on their turn
    const finishedUserId = activeUserTurnIdRef.current;
    if (finishedUserId) {
      activeUserTurnIdRef.current = null;
      if (autoCoach) {
        const currentTurns = turnsRef.current;
        const userIdx = currentTurns.findIndex((t) => t.id === finishedUserId);
        if (userIdx >= 0) {
          const userTurn = currentTurns[userIdx];
          const prevPartner = [...currentTurns.slice(0, userIdx)]
            .reverse()
            .find((t) => t.role === "partner");
          if (userTurn && !userTurn.coaching && !userTurn.isLoadingCoaching) {
            void runCoachingForTurn(userTurn.id, userTurn.text, prevPartner?.text);
          }
        }
      }
    }

    setTurns((prev) => {
      const currentId = activePartnerTurnIdRef.current;
      if (currentId) {
        return prev.map((t) =>
          t.id === currentId
            ? {
                ...t,
                text: `${t.text}${t.text && !t.text.endsWith(" ") && !chunk.startsWith(" ") ? " " : ""}${chunk}`.trim(),
              }
            : t
        );
      }
      const id = `p_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      activePartnerTurnIdRef.current = id;
      return [
        ...prev,
        {
          id,
          role: "partner",
          text: chunk.trim(),
          timestamp: Date.now(),
        },
      ];
    });
  }, [autoCoach, runCoachingForTurn]);

  const handleTurnComplete = useCallback(() => {
    activePartnerTurnIdRef.current = null;
  }, []);

  const liveVoice = useLiveVoice({
    onInputTranscript: handleInputTranscript,
    onOutputTranscript: handleOutputTranscript,
    onTurnComplete: handleTurnComplete,
  });

  const isVoiceConnected =
    liveVoice.status === "connecting" ||
    liveVoice.status === "listening" ||
    liveVoice.status === "speaking";

  const handleStartLiveVoice = async () => {
    setMode("voice");
    setReviewSummary(null);
    setSessionActive(true);
    setTextError(null);
    await liveVoice.startSession(buildConfig(), turns.length === 0);
  };

  const handleStopVoice = () => {
    liveVoice.stopSession();
  };

  const handleToggleSpeed = () => {
    const nextSpeed: SpeakingSpeed = speakingSpeed === "natural" ? "slow" : "natural";
    setSpeakingSpeed(nextSpeed);
    if (isVoiceConnected) {
      liveVoice.updateLiveConfig(buildConfig({ speakingSpeed: nextSpeed }));
      onNotify(
        nextSpeed === "slow"
          ? `${partnerName} will now speak more slowly.`
          : `${partnerName} returned to natural pace.`
      );
    }
  };

  const handleChangeCorrectionStyle = (style: CorrectionStyle) => {
    setCorrectionStyle(style);
    if (isVoiceConnected) {
      liveVoice.updateLiveConfig(buildConfig({ correctionStyle: style }));
    }
  };

  const handleSendText = async (overrideText?: string) => {
    const text = (overrideText ?? draftInput).trim();
    if (!text || isSendingText) return;

    setDraftInput("");
    setHints([]);
    setTextError(null);
    setSessionActive(true);

    // If live voice is connected, send typed text straight into the live audio session
    if (isVoiceConnected && liveVoice.sendLiveText(text)) {
      const userId = `u_${Date.now()}`;
      const prevPartner = [...turnsRef.current].reverse().find((t) => t.role === "partner");
      setTurns((prev) => [
        ...prev,
        { id: userId, role: "user", text, timestamp: Date.now() },
      ]);
      if (autoCoach) {
        void runCoachingForTurn(userId, text, prevPartner?.text);
      }
      return;
    }

    // Text + Audio mode
    setMode("text");
    const userId = `u_${Date.now()}`;
    const prevHistory = turnsRef.current.map((t) => ({ role: t.role, text: t.text }));
    const prevPartner = [...turnsRef.current].reverse().find((t) => t.role === "partner");

    setTurns((prev) => [
      ...prev,
      { id: userId, role: "user", text, timestamp: Date.now() },
    ]);
    setIsSendingText(true);

    if (autoCoach) {
      void runCoachingForTurn(userId, text, prevPartner?.text);
    }

    try {
      const res = await sendTextChatTurn({
        config: buildConfig(),
        history: prevHistory,
        message: text,
      });
      const partnerId = `p_${Date.now()}`;
      setTurns((prev) => [
        ...prev,
        {
          id: partnerId,
          role: "partner",
          text: res.reply,
          translation: res.translation,
          phonetic: res.phonetic,
          timestamp: Date.now(),
        },
      ]);
      if (autoPlayTextReplies && res.reply) {
        setPlayingTurnId(partnerId);
        void playPronunciationAudio({
          text: res.reply,
          voiceName,
          slow: speakingSpeed === "slow",
          targetLanguage: language.name,
        })
          .catch(() => {})
          .finally(() => setPlayingTurnId((curr) => (curr === partnerId ? null : curr)));
      }
    } catch (err) {
      setTextError(err instanceof Error ? err.message : "Could not send message.");
    } finally {
      setIsSendingText(false);
    }
  };

  const handleStartTextGreeting = async () => {
    setMode("text");
    setReviewSummary(null);
    setSessionActive(true);
    setIsSendingText(true);
    setTextError(null);
    try {
      const res = await sendTextChatTurn({
        config: buildConfig(),
        history: [],
        message: `(Start the "${scenario.title}" roleplay with a warm opening greeting in ${language.name}.)`,
      });
      const partnerId = `p_${Date.now()}`;
      setTurns([
        {
          id: partnerId,
          role: "partner",
          text: res.reply,
          translation: res.translation,
          phonetic: res.phonetic,
          timestamp: Date.now(),
        },
      ]);
      if (autoPlayTextReplies && res.reply) {
        setPlayingTurnId(partnerId);
        void playPronunciationAudio({
          text: res.reply,
          voiceName,
          slow: speakingSpeed === "slow",
          targetLanguage: language.name,
        })
          .catch(() => {})
          .finally(() => setPlayingTurnId((curr) => (curr === partnerId ? null : curr)));
      }
    } catch (err) {
      setTextError(err instanceof Error ? err.message : "Could not start conversation.");
    } finally {
      setIsSendingText(false);
    }
  };

  const handleToggleBreakdown = async (turn: TranscriptTurn) => {
    if (turn.breakdown) {
      setTurns((prev) =>
        prev.map((t) => (t.id === turn.id ? { ...t, breakdown: undefined } : t))
      );
      return;
    }
    setTurns((prev) =>
      prev.map((t) => (t.id === turn.id ? { ...t, isLoadingBreakdown: true } : t))
    );
    try {
      const breakdown = await requestPhraseBreakdown({
        targetLanguage: language.name,
        nativeLanguage: "English",
        text: turn.text,
      });
      setTurns((prev) =>
        prev.map((t) =>
          t.id === turn.id
            ? {
                ...t,
                breakdown,
                translation: breakdown.translation,
                isLoadingBreakdown: false,
              }
            : t
        )
      );
    } catch (err) {
      setTurns((prev) =>
        prev.map((t) => (t.id === turn.id ? { ...t, isLoadingBreakdown: false } : t))
      );
      onNotify(err instanceof Error ? err.message : "Could not translate phrase.");
    }
  };

  const handlePlayLine = async (turnId: string, text: string, slow = false) => {
    setPlayingTurnId(turnId);
    try {
      await playPronunciationAudio({
        text,
        voiceName,
        slow,
        targetLanguage: language.name,
      });
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Audio playback failed.");
    } finally {
      setPlayingTurnId((curr) => (curr === turnId ? null : curr));
    }
  };

  const handleRequestHints = async () => {
    setIsLoadingHints(true);
    try {
      const { suggestions } = await requestReplyHints({
        targetLanguage: language.name,
        nativeLanguage: "English",
        cefrLevel,
        scenarioTitle: scenario.title,
        recentTurns: turnsRef.current.slice(-6).map((t) => ({ role: t.role, text: t.text })),
      });
      setHints(suggestions || []);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Could not generate suggestions.");
    } finally {
      setIsLoadingHints(false);
    }
  };

  const handleEndAndReview = async () => {
    if (isVoiceConnected) {
      liveVoice.stopSession();
    }
    setSessionActive(false);

    if (turns.length === 0) {
      onNotify("Have at least one exchange before generating a session review.");
      return;
    }

    setIsGeneratingSummary(true);
    try {
      const summary = await requestSessionSummary({
        targetLanguage: language.name,
        nativeLanguage: "English",
        cefrLevel,
        scenarioTitle: scenario.title,
        transcript: turns.map((t) => ({ role: t.role, text: t.text })),
      });
      setReviewSummary(summary);

      const preview = turns.slice(-24).map(
        (t) => `${t.role === "user" ? "You" : partnerName}: ${t.text}`
      );
      const saved = await onCompleteSession({
        languageCode,
        languageName: language.name,
        cefrLevel,
        scenarioId: scenario.id,
        scenarioTitle: scenario.title,
        partnerName,
        mode,
        durationSeconds: Math.max(elapsedSeconds, turns.length * 12),
        turnCount: turns.length,
        summary,
        transcriptPreview: preview,
      });
      setSavedToCloud(saved);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Could not generate session summary.");
    } finally {
      setIsGeneratingSummary(false);
    }
  };

  const handleResetConversation = () => {
    if (isVoiceConnected) liveVoice.stopSession();
    setTurns([]);
    setHints([]);
    setElapsedSeconds(0);
    setCompletedGoals({});
    setReviewSummary(null);
    setSavedToCloud(false);
    setSessionActive(false);
    setTextError(null);
    activeUserTurnIdRef.current = null;
    activePartnerTurnIdRef.current = null;
  };

  const renderSaveButton = (draft: VocabularyDraft) => {
    const key = `${languageCode}:${draft.term.toLowerCase().trim()}`;
    const alreadySaved = savedTermSet.has(key);
    return (
      <button
        type="button"
        disabled={alreadySaved}
        onClick={() => void onSaveVocabulary(draft, languageCode)}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
          alreadySaved
            ? "text-emerald-700 bg-emerald-50 cursor-default"
            : "text-blue-700 hover:bg-blue-50"
        }`}
      >
        {alreadySaved ? (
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
    );
  };

  return (
    <div className="max-w-[1360px] mx-auto px-5 sm:px-8 py-6 sm:py-8">
      {/* Studio Heading & Quick Mode Controls */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500 mb-1.5">
            <span>{language.name}</span>
            <span aria-hidden="true"> · </span>
            <span>{cefrLevel}</span>
            <span aria-hidden="true"> · </span>
            <span>Partner: {partnerName}</span>
            <span aria-hidden="true"> · </span>
            <span className="font-mono tabular-nums">{formatElapsed(elapsedSeconds)}</span>
          </p>
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold text-slate-900 tracking-tight text-balance">
            {scenario.title}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div
            role="group"
            aria-label="Conversation mode"
            className="inline-flex items-center p-1 bg-slate-100 rounded-lg"
          >
            <button
              type="button"
              onClick={() => setMode("voice")}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                mode === "voice"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Live voice
            </button>
            <button
              type="button"
              onClick={() => {
                if (isVoiceConnected) liveVoice.stopSession();
                setMode("text");
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                mode === "text"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Text & audio
            </button>
          </div>

          <button
            type="button"
            onClick={handleToggleSpeed}
            className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              speakingSpeed === "slow"
                ? "bg-sky-50 border-sky-200 text-sky-900"
                : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
            }`}
          >
            {speakingSpeed === "slow" ? "Pace: Slow" : "Pace: Natural"}
          </button>

          {turns.length > 0 && (
            <button
              type="button"
              onClick={() => void handleEndAndReview()}
              disabled={isGeneratingSummary}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
            >
              {isGeneratingSummary && (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              )}
              <span>End & review</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Two-Zone Studio Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-6 items-start">
        {/* Left/Primary Stage (8 cols) */}
        <section
          aria-label="Live conversation stage"
          className="lg:col-span-8 bg-white border border-slate-200 rounded-xl flex flex-col min-h-[620px]"
        >
          {/* Voice Control Strip */}
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
            <VoiceVisualizer
              status={liveVoice.status}
              mode={mode}
              isMuted={liveVoice.isMuted}
              userLevel={liveVoice.userLevel}
              partnerLevel={liveVoice.partnerLevel}
              partnerName={partnerName}
            />

            <div className="flex items-center gap-2.5 shrink-0">
              {mode === "voice" ? (
                !isVoiceConnected ? (
                  <button
                    type="button"
                    onClick={() => void handleStartLiveVoice()}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
                  >
                    <Mic className="w-4 h-4" aria-hidden="true" />
                    <span>Start live voice</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={liveVoice.toggleMute}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-sm font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                        liveVoice.isMuted
                          ? "bg-amber-50 border-amber-200 text-amber-900"
                          : "bg-white border-slate-200 text-slate-800 hover:bg-slate-50"
                      }`}
                    >
                      {liveVoice.isMuted ? (
                        <>
                          <MicOff className="w-4 h-4" aria-hidden="true" />
                          <span>Unmute</span>
                        </>
                      ) : (
                        <>
                          <Mic className="w-4 h-4" aria-hidden="true" />
                          <span>Mute</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleStopVoice}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-sm font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <PhoneOff className="w-4 h-4" aria-hidden="true" />
                      <span>Disconnect</span>
                    </button>
                  </>
                )
              ) : (
                turns.length === 0 && (
                  <button
                    type="button"
                    onClick={() => void handleStartTextGreeting()}
                    disabled={isSendingText}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    {isSendingText ? (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Volume2 className="w-4 h-4" aria-hidden="true" />
                    )}
                    <span>Start conversation</span>
                  </button>
                )
              )}

              <button
                type="button"
                onClick={() => void handleRequestHints()}
                disabled={isLoadingHints}
                className="inline-flex items-center gap-1.5 px-3 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {isLoadingHints ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Lightbulb className="w-4 h-4 text-slate-600" aria-hidden="true" />
                )}
                <span>Suggest reply</span>
              </button>
            </div>
          </div>

          {/* Error Notice */}
          {(liveVoice.errorMessage || textError) && (
            <div
              role="alert"
              className="mx-5 mt-4 px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800 flex items-center justify-between gap-4"
            >
              <span>{liveVoice.errorMessage || textError}</span>
              {liveVoice.errorMessage && (
                <button
                  type="button"
                  onClick={() => {
                    setMode("text");
                  }}
                  className="text-xs font-semibold text-red-900 underline whitespace-nowrap shrink-0"
                >
                  Switch to text mode
                </button>
              )}
            </div>
          )}

          {/* Post-Session Debrief Summary */}
          {reviewSummary && (
            <div className="mx-5 mt-5 p-6 rounded-xl bg-slate-50 border border-slate-200">
              <div className="flex flex-wrap items-start justify-between gap-4 mb-4">
                <div>
                  <p className="text-xs font-medium text-emerald-700 mb-1">
                    Session debrief · {formatElapsed(elapsedSeconds)} · {turns.length} turns
                  </p>
                  <h2 className="font-editorial text-2xl font-semibold text-slate-900">
                    {reviewSummary.headline}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={handleResetConversation}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Practice again</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 mb-5">
                <div>
                  <h3 className="text-xs font-semibold text-slate-900 mb-2">
                    What went well
                  </h3>
                  <ul className="space-y-1.5 text-sm text-slate-700 leading-relaxed">
                    {reviewSummary.strengths.map((item, idx) => (
                      <li key={idx}>• {item}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h3 className="text-xs font-semibold text-slate-900 mb-2">
                    Focus next
                  </h3>
                  <ul className="space-y-1.5 text-sm text-slate-700 leading-relaxed">
                    {reviewSummary.focusAreas.map((item, idx) => (
                      <li key={idx}>• {item}</li>
                    ))}
                  </ul>
                </div>
              </div>

              <p className="text-sm text-slate-700 pb-4 mb-4 border-b border-slate-200">
                <span className="font-semibold text-slate-900">Next step: </span>
                {reviewSummary.nextStep}
              </p>

              {reviewSummary.suggestedVocabulary.length > 0 && (
                <div>
                  <h3 className="text-xs font-semibold text-slate-900 mb-2.5">
                    Vocabulary from this conversation
                  </h3>
                  <div className="divide-y divide-slate-200 border-t border-slate-200">
                    {reviewSummary.suggestedVocabulary.map((vocab, i) => (
                      <div
                        key={i}
                        className="py-2.5 flex items-center justify-between gap-4"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900">
                            {vocab.term}
                            {vocab.phonetic && (
                              <span className="ml-2 font-mono text-xs text-slate-500 font-normal">
                                {vocab.phonetic}
                              </span>
                            )}
                          </p>
                          <p className="text-xs text-slate-600">
                            {vocab.translation}
                            {vocab.example ? ` — ${vocab.example}` : ""}
                          </p>
                        </div>
                        {renderSaveButton(vocab)}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="mt-4 pt-3 border-t border-slate-200 flex items-center justify-between gap-3 text-xs text-slate-500">
                {savedToCloud ? (
                  <span className="text-emerald-700 font-medium">
                    Saved to your practice history.
                  </span>
                ) : !user ? (
                  <>
                    <span>Sign in with Google to save sessions and track your streak.</span>
                    <button
                      type="button"
                      onClick={onSignIn}
                      className="font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0"
                    >
                      Sign in
                    </button>
                  </>
                ) : (
                  <span>Debrief complete.</span>
                )}
              </div>
            </div>
          )}

          {/* Transcript Feed */}
          <div className="flex-1 overflow-y-auto px-5 sm:px-7 py-6 space-y-6 max-h-[540px]">
            {turns.length === 0 ? (
              <div className="py-12 max-w-lg mx-auto text-center">
                <p className="font-editorial text-2xl font-medium text-slate-900 mb-2">
                  {language.sampleGreeting}
                </p>
                <p className="text-sm text-slate-600 leading-relaxed mb-6">
                  {partnerName} is ready to practice <span className="font-medium text-slate-800">{scenario.title.toLowerCase()}</span> in {language.name} at {cefrLevel} level. Start live voice for natural back-and-forth speech, or type a message below.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => void handleStartLiveVoice()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Mic className="w-4 h-4" aria-hidden="true" />
                    <span>Begin voice conversation</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleStartTextGreeting()}
                    disabled={isSendingText}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <span>Start in text mode</span>
                  </button>
                </div>
              </div>
            ) : (
              turns.map((turn, index) => {
                const isPartner = turn.role === "partner";
                const prevPartner = !isPartner
                  ? [...turns.slice(0, index)].reverse().find((t) => t.role === "partner")
                  : undefined;

                return (
                  <article
                    key={turn.id}
                    className={`pb-5 ${
                      index < turns.length - 1 ? "border-b border-slate-100" : ""
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3 mb-1.5">
                      <p className="text-xs font-semibold text-slate-500">
                        {isPartner ? partnerName : "You"}
                        <span aria-hidden="true"> · </span>
                        <span className="font-normal">
                          {isPartner ? language.name : "Your reply"}
                        </span>
                      </p>

                      {/* Turn Functional Affordances */}
                      <div className="flex items-center gap-3 text-xs">
                        {isPartner ? (
                          <>
                            <button
                              type="button"
                              onClick={() => void handlePlayLine(turn.id, turn.text, false)}
                              disabled={playingTurnId === turn.id}
                              className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-900 transition-colors whitespace-nowrap"
                            >
                              {playingTurnId === turn.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                              ) : (
                                <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                              )}
                              <span>Listen</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handlePlayLine(turn.id, turn.text, true)}
                              disabled={playingTurnId === turn.id}
                              className="text-slate-500 hover:text-slate-900 transition-colors whitespace-nowrap"
                            >
                              Slow
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleToggleBreakdown(turn)}
                              disabled={turn.isLoadingBreakdown}
                              className="inline-flex items-center gap-1 text-slate-500 hover:text-blue-700 transition-colors whitespace-nowrap"
                            >
                              {turn.isLoadingBreakdown ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                              ) : (
                                <Languages className="w-3.5 h-3.5" aria-hidden="true" />
                              )}
                              <span>{turn.breakdown ? "Hide notes" : "Translate & break down"}</span>
                            </button>
                          </>
                        ) : (
                          !turn.coaching && (
                            <button
                              type="button"
                              onClick={() =>
                                void runCoachingForTurn(turn.id, turn.text, prevPartner?.text)
                              }
                              disabled={turn.isLoadingCoaching}
                              className="inline-flex items-center gap-1 text-slate-500 hover:text-blue-700 transition-colors whitespace-nowrap"
                            >
                              {turn.isLoadingCoaching ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                              ) : (
                                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                              )}
                              <span>Check phrasing</span>
                            </button>
                          )
                        )}
                      </div>
                    </div>

                    <p
                      className={`text-[15.5px] leading-relaxed ${
                        isPartner ? "text-slate-900" : "text-slate-800"
                      }`}
                    >
                      {turn.text}
                    </p>

                    {turn.phonetic && (
                      <p className="mt-1 font-mono text-xs text-slate-500">
                        {turn.phonetic}
                      </p>
                    )}

                    {turn.translation && !turn.breakdown && (
                      <p className="mt-1.5 text-sm text-slate-500">
                        {turn.translation}
                      </p>
                    )}

                    {/* Expanded Partner Phrase Breakdown */}
                    {turn.breakdown && (
                      <div className="mt-3 p-4 rounded-lg bg-slate-50 border border-slate-200/80 space-y-3">
                        <div>
                          <p className="text-xs font-medium text-slate-500 mb-0.5">
                            English translation
                          </p>
                          <p className="text-sm text-slate-900">
                            {turn.breakdown.translation}
                          </p>
                        </div>
                        {turn.breakdown.note && (
                          <p className="text-xs text-slate-600 leading-relaxed">
                            {turn.breakdown.note}
                          </p>
                        )}
                        {turn.breakdown.keyPhrases.length > 0 && (
                          <div className="pt-2 border-t border-slate-200/80 space-y-2">
                            {turn.breakdown.keyPhrases.map((kp, idx) => (
                              <div
                                key={idx}
                                className="flex items-center justify-between gap-3 text-xs"
                              >
                                <div className="min-w-0">
                                  <span className="font-semibold text-slate-900">
                                    {kp.term}
                                  </span>
                                  {kp.phonetic && (
                                    <span className="ml-1.5 font-mono text-slate-500">
                                      {kp.phonetic}
                                    </span>
                                  )}
                                  <span className="text-slate-600"> — {kp.meaning}</span>
                                </div>
                                {renderSaveButton({
                                  term: kp.term,
                                  phonetic: kp.phonetic,
                                  translation: kp.meaning,
                                  example: kp.example,
                                })}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* User Coaching Feedback */}
                    {turn.coaching && (
                      <div className="mt-3 p-3.5 rounded-lg bg-slate-50 border border-slate-200/80 space-y-2">
                        <div className="flex items-center justify-between gap-3">
                          <span
                            className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                              turn.coaching.isNatural
                                ? "text-emerald-700"
                                : "text-amber-700"
                            }`}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>
                              {turn.coaching.isNatural
                                ? "Natural phrasing"
                                : "Coaching suggestion"}
                            </span>
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void handlePlayLine(
                                `${turn.id}_coach`,
                                turn.coaching!.correctedText,
                                false
                              )
                            }
                            className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900"
                          >
                            <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Hear it</span>
                          </button>
                        </div>

                        {!turn.coaching.isNatural && (
                          <p className="text-sm font-medium text-slate-900">
                            {turn.coaching.correctedText}
                          </p>
                        )}
                        <p className="text-xs text-slate-600 leading-relaxed">
                          {turn.coaching.explanation}
                        </p>
                        {turn.coaching.naturalAlternative &&
                          turn.coaching.naturalAlternative !== turn.coaching.correctedText && (
                            <p className="text-xs text-slate-700">
                              <span className="text-slate-500">More idiomatic: </span>
                              <span className="font-medium">
                                {turn.coaching.naturalAlternative}
                              </span>
                            </p>
                          )}

                        {turn.coaching.vocabulary.length > 0 && (
                          <div className="pt-2 border-t border-slate-200/70 flex flex-wrap items-center justify-between gap-2">
                            {turn.coaching.vocabulary.slice(0, 2).map((v, vi) => (
                              <div
                                key={vi}
                                className="flex items-center justify-between gap-2 w-full text-xs"
                              >
                                <span className="text-slate-700 truncate">
                                  <strong className="font-semibold text-slate-900">
                                    {v.term}
                                  </strong>{" "}
                                  — {v.translation}
                                </span>
                                {renderSaveButton(v)}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </article>
                );
              })
            )}

            {isSendingText && (
              <div className="flex items-center gap-2 text-sm text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                <span>{partnerName} is replying...</span>
              </div>
            )}

            <div ref={transcriptEndRef} />
          </div>

          {/* Reply Hints Tray */}
          {hints.length > 0 && (
            <div className="px-5 py-4 bg-slate-50 border-t border-slate-200">
              <div className="flex items-center justify-between gap-3 mb-2.5">
                <p className="text-xs font-semibold text-slate-700">
                  Suggested ways to reply in {language.name}
                </p>
                <button
                  type="button"
                  onClick={() => setHints([])}
                  className="text-xs text-slate-500 hover:text-slate-800"
                >
                  Dismiss
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {hints.map((hint, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => void handleSendText(hint.targetText)}
                    className="text-left p-3 bg-white border border-slate-200 hover:border-blue-400 rounded-lg transition-colors group"
                  >
                    <p className="text-sm font-medium text-slate-900 group-hover:text-blue-700 leading-snug">
                      {hint.targetText}
                    </p>
                    {hint.phonetic && (
                      <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                        {hint.phonetic}
                      </p>
                    )}
                    <p className="mt-1 text-xs text-slate-600">
                      {hint.nativeMeaning} · {hint.register}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Bottom Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSendText();
            }}
            className="p-4 border-t border-slate-200 flex items-center gap-3"
          >
            <input
              type="text"
              value={draftInput}
              onChange={(e) => setDraftInput(e.target.value)}
              placeholder={
                isVoiceConnected
                  ? `Speak aloud or type a message in ${language.name}...`
                  : `Type a message in ${language.name}...`
              }
              className="flex-1 min-w-0 px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
            />
            <button
              type="submit"
              disabled={!draftInput.trim() || isSendingText}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-45 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
              <span>Send</span>
            </button>
          </form>
        </section>

        {/* Right Concept & Control Deck (4 cols) */}
        <aside
          aria-label="Scenario brief and practice controls"
          className="lg:col-span-4 space-y-6"
        >
          {/* Active Scenario Brief */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <ScenarioImage
              src={scenario.imageUrl}
              alt={scenario.imageAlt}
              title={scenario.title}
              category={scenario.category}
              accentLabel={scenario.accentLabel}
              className="aspect-[16/10] w-full"
            />
            <div className="p-5">
              <div className="flex items-center justify-between gap-2 text-xs text-slate-500 mb-2">
                <span>
                  {scenario.category} · {scenario.estimatedMinutes} min
                </span>
                <button
                  type="button"
                  onClick={onOpenScenarios}
                  className="font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0"
                >
                  Change scenario
                </button>
              </div>
              <p className="text-sm text-slate-600 leading-relaxed mb-5">
                {scenario.context}
              </p>

              <div className="pt-4 border-t border-slate-100">
                <h2 className="text-xs font-semibold text-slate-900 mb-3">
                  Conversation goals
                </h2>
                <ul className="space-y-2.5">
                  {scenario.goals.map((goal, idx) => {
                    const checked = Boolean(completedGoals[idx]);
                    return (
                      <li key={idx}>
                        <label className="flex items-start gap-2.5 cursor-pointer text-sm">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setCompletedGoals((prev) => ({
                                ...prev,
                                [idx]: !prev[idx],
                              }))
                            }
                            className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                          />
                          <span
                            className={
                              checked
                                ? "text-slate-400 line-through"
                                : "text-slate-700 leading-snug"
                            }
                          >
                            {goal}
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>
          </div>

          {/* Partner & Difficulty Controls */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
            <h2 className="font-editorial text-lg font-semibold text-slate-900">
              Partner settings
            </h2>

            <div>
              <label
                htmlFor="studio-language"
                className="block text-xs font-medium text-slate-600 mb-1.5"
              >
                Target language
              </label>
              <select
                id="studio-language"
                value={languageCode}
                disabled={isVoiceConnected}
                onChange={(e) => onChangeLanguage(e.target.value as LanguageCode)}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 disabled:opacity-60 focus:outline-none focus:border-blue-600"
              >
                {LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.name} ({lang.nativeName})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-600 mb-1.5">
                Proficiency level
              </span>
              <div className="grid grid-cols-5 gap-1 p-1 bg-slate-100 rounded-lg">
                {CEFR_LEVELS.map((item) => (
                  <button
                    key={item.level}
                    type="button"
                    disabled={isVoiceConnected}
                    onClick={() => onChangeCefr(item.level)}
                    title={item.description}
                    className={`py-1.5 text-xs font-medium rounded-md transition-colors disabled:opacity-60 ${
                      cefrLevel === item.level
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {item.level}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-xs text-slate-500">
                {CEFR_LEVELS.find((l) => l.level === cefrLevel)?.description}
              </p>
            </div>

            <div>
              <label
                htmlFor="studio-voice"
                className="block text-xs font-medium text-slate-600 mb-1.5"
              >
                Partner voice
              </label>
              <select
                id="studio-voice"
                value={voiceName}
                disabled={isVoiceConnected}
                onChange={(e) => setVoiceName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 disabled:opacity-60 focus:outline-none focus:border-blue-600"
              >
                {VOICE_OPTIONS.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label} — {v.character}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-600 mb-1.5">
                Partner feedback style
              </span>
              <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
                {(
                  [
                    { id: "immerse", label: "Immerse" },
                    { id: "gentle", label: "Gentle" },
                    { id: "coach", label: "Coach" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleChangeCorrectionStyle(opt.id)}
                    className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      correctionStyle === opt.id
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 space-y-2.5">
              <label className="flex items-center justify-between gap-3 text-sm text-slate-700 cursor-pointer">
                <span>Auto-coach my replies</span>
                <input
                  type="checkbox"
                  checked={autoCoach}
                  onChange={(e) => setAutoCoach(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                />
              </label>
              <label className="flex items-center justify-between gap-3 text-sm text-slate-700 cursor-pointer">
                <span>Speak text-mode replies aloud</span>
                <input
                  type="checkbox"
                  checked={autoPlayTextReplies}
                  onChange={(e) => setAutoPlayTextReplies(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                />
              </label>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
