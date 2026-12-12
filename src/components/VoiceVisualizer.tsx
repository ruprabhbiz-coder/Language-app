import type { LiveConnectionState } from "../hooks/useLiveVoice";

interface VoiceVisualizerProps {
  status: LiveConnectionState;
  mode: "voice" | "text";
  isMuted: boolean;
  userLevel: number;
  partnerLevel: number;
  partnerName: string;
}

const BAR_WEIGHTS = [0.35, 0.55, 0.78, 0.96, 0.84, 1.0, 0.76, 0.92, 0.68, 0.86, 0.52, 0.38];

export function VoiceVisualizer({
  status,
  mode,
  isMuted,
  userLevel,
  partnerLevel,
  partnerName,
}: VoiceVisualizerProps) {
  const isLive = status === "listening" || status === "speaking";
  const activeLevel =
    status === "speaking"
      ? partnerLevel
      : status === "listening" && !isMuted
        ? userLevel
        : 0;

  let statusLabel = "Ready for conversation";
  let statusSub = "Start live voice or type below";

  if (mode === "text") {
    statusLabel = "Text and audio mode";
    statusSub = `Write messages to ${partnerName} and replay any line aloud`;
  } else if (status === "connecting") {
    statusLabel = "Connecting microphone";
    statusSub = `Opening live audio channel with ${partnerName}`;
  } else if (status === "speaking") {
    statusLabel = `${partnerName} is speaking`;
    statusSub = "Speak anytime to interrupt naturally";
  } else if (status === "listening") {
    statusLabel = isMuted ? "Microphone muted" : "Listening to you";
    statusSub = isMuted
      ? "Unmute to continue speaking"
      : "Speak naturally — pause when finished";
  } else if (status === "error") {
    statusLabel = "Voice connection paused";
    statusSub = "Reconnect microphone or switch to text mode";
  }

  return (
    <div className="flex items-center gap-4 min-w-0">
      <div
        aria-hidden="true"
        className="flex items-center gap-1 h-10 px-3 rounded-lg bg-slate-100 shrink-0"
      >
        {BAR_WEIGHTS.map((weight, idx) => {
          const baseScale = isLive ? 0.22 : 0.16;
          const dynamic = activeLevel > 0.02 ? activeLevel * weight : 0;
          const scale = Math.min(1, baseScale + dynamic * 0.82);
          const barColor =
            status === "speaking"
              ? "bg-blue-700"
              : status === "listening" && !isMuted
                ? "bg-sky-600"
                : "bg-slate-400";

          return (
            <span
              key={idx}
              className={`w-[3px] h-7 rounded-full origin-center transition-transform duration-100 ${barColor}`}
              style={{ transform: `scaleY(${scale.toFixed(3)})` }}
            />
          );
        })}
      </div>

      <div className="min-w-0">
        <div className="flex items-center gap-2">
          {isLive && (
            <span
              aria-hidden="true"
              className={`w-2 h-2 rounded-full shrink-0 ${
                status === "speaking"
                  ? "bg-blue-700"
                  : isMuted
                    ? "bg-amber-600"
                    : "bg-emerald-600"
              }`}
            />
          )}
          <p className="text-sm font-semibold text-slate-900 truncate">
            {statusLabel}
          </p>
        </div>
        <p className="text-xs text-slate-500 truncate">{statusSub}</p>
      </div>
    </div>
  );
}
