import { useState } from "react";
import type { User } from "firebase/auth";
import { ChevronDown, ChevronUp, RotateCcw, Trash2 } from "lucide-react";
import type { PracticeSessionRecord, UserProfile } from "../types";

interface HistoryViewProps {
  user: User | null;
  profile: UserProfile | null;
  sessions: PracticeSessionRecord[];
  vocabularyCount: number;
  isLoading: boolean;
  onPracticeAgain: (session: PracticeSessionRecord) => void;
  onDeleteSession: (sessionId: string) => Promise<void>;
  onSignIn: () => void;
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  if (mins === 0) return `${secs}s`;
  return `${mins}m ${secs}s`;
}

function formatDate(ms: number): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(ms));
}

export function HistoryView({
  user,
  profile,
  sessions,
  vocabularyCount,
  isLoading,
  onPracticeAgain,
  onDeleteSession,
  onSignIn,
}: HistoryViewProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const totalSessions = profile?.totalSessions ?? sessions.length;
  const totalMinutes =
    profile?.totalMinutes ??
    Math.round(sessions.reduce((acc, s) => acc + s.durationSeconds, 0) / 60);
  const currentStreak = profile?.currentStreak ?? (sessions.length > 0 ? 1 : 0);

  return (
    <div className="max-w-[1360px] mx-auto px-5 sm:px-8 py-8">
      <div className="pb-6 border-b border-slate-200">
        <p className="text-xs font-medium text-slate-500 mb-1.5">
          Speaking progress · Coaching archives
        </p>
        <h1 className="font-editorial text-3xl sm:text-4xl font-semibold text-slate-900 tracking-tight">
          Practice history
        </h1>
      </div>

      {/* 4-Column Full-Width Summary Strip */}
      <div className="mt-6 grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500 mb-1">Completed sessions</p>
          <p className="font-mono text-2xl font-medium text-slate-900 tabular-nums">
            {totalSessions}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500 mb-1">Minutes practiced</p>
          <p className="font-mono text-2xl font-medium text-slate-900 tabular-nums">
            {totalMinutes}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500 mb-1">Current day streak</p>
          <p className="font-mono text-2xl font-medium text-slate-900 tabular-nums">
            {currentStreak}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500 mb-1">Saved expressions</p>
          <p className="font-mono text-2xl font-medium text-slate-900 tabular-nums">
            {vocabularyCount}
          </p>
        </div>
      </div>

      {!user && (
        <div className="mt-6 px-5 py-4 bg-white border border-slate-200 rounded-xl flex flex-wrap items-center justify-between gap-4">
          <p className="text-sm text-slate-600">
            Sign in with Google to persist your conversation history, coaching debriefs, and practice streak.
          </p>
          <button
            type="button"
            onClick={onSignIn}
            className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Sign in with Google
          </button>
        </div>
      )}

      {/* Sessions List */}
      <div className="mt-6 bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
        {isLoading ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Loading practice history...
          </div>
        ) : sessions.length === 0 ? (
          <div className="p-12 text-center max-w-md mx-auto">
            <h2 className="font-editorial text-xl font-semibold text-slate-900 mb-2">
              No completed sessions yet
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Finish a conversation in the Studio and click End &amp; review to generate a coaching debrief and log your session here.
            </p>
          </div>
        ) : (
          sessions.map((session) => {
            const isExpanded = expandedId === session.id;
            return (
              <article key={session.id} className="p-5 sm:p-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-xs text-slate-500 mb-1 tabular-nums">
                      <span>{session.languageName}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{session.cefrLevel}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{session.mode === "voice" ? "Voice" : "Text"}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{formatDuration(session.durationSeconds)}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{session.turnCount} turns</span>
                      <span aria-hidden="true"> · </span>
                      <span>{formatDate(session.createdAtMs)}</span>
                    </p>
                    <h2 className="font-editorial text-xl font-semibold text-slate-900">
                      {session.scenarioTitle}
                    </h2>
                    {session.summaryHeadline && (
                      <p className="text-sm text-slate-600 mt-1">
                        {session.summaryHeadline}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onPracticeAgain(session)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Practice again</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedId((curr) => (curr === session.id ? null : session.id))
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <span>{isExpanded ? "Hide debrief" : "View debrief"}</span>
                      {isExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${session.scenarioTitle} session`}
                      onClick={() => void onDeleteSession(session.id)}
                      className="p-2 text-slate-400 hover:text-red-600 rounded-lg transition-colors"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="mt-5 pt-5 border-t border-slate-100 space-y-5">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      {session.strengths.length > 0 && (
                        <div>
                          <h3 className="text-xs font-semibold text-slate-900 mb-2">
                            What went well
                          </h3>
                          <ul className="space-y-1.5 text-sm text-slate-700">
                            {session.strengths.map((s, idx) => (
                              <li key={idx}>• {s}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {session.focusAreas.length > 0 && (
                        <div>
                          <h3 className="text-xs font-semibold text-slate-900 mb-2">
                            Focus areas
                          </h3>
                          <ul className="space-y-1.5 text-sm text-slate-700">
                            {session.focusAreas.map((f, idx) => (
                              <li key={idx}>• {f}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>

                    {session.nextStep && (
                      <p className="text-sm text-slate-700">
                        <span className="font-semibold text-slate-900">Next step: </span>
                        {session.nextStep}
                      </p>
                    )}

                    {session.transcriptPreview.length > 0 && (
                      <div className="pt-4 border-t border-slate-100">
                        <h3 className="text-xs font-semibold text-slate-900 mb-2.5">
                          Conversation transcript
                        </h3>
                        <div className="space-y-1.5 text-sm text-slate-600 max-h-60 overflow-y-auto pr-2">
                          {session.transcriptPreview.map((line, i) => (
                            <p key={i} className="leading-relaxed">
                              {line}
                            </p>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>
    </div>
  );
}
