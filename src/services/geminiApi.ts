import type {
  CefrLevel,
  CoachingFeedback,
  CorrectionStyle,
  HintSuggestion,
  PhraseBreakdown,
  SessionSummary,
  SpeakingSpeed,
} from "../types";

export interface LiveSessionConfigPayload {
  targetLanguage: string;
  nativeLanguage: string;
  cefrLevel: CefrLevel;
  scenarioTitle: string;
  partnerName: string;
  partnerRole: string;
  scenarioContext: string;
  speakingSpeed: SpeakingSpeed;
  correctionStyle: CorrectionStyle;
  voiceName: string;
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export async function sendTextChatTurn(params: {
  config: LiveSessionConfigPayload;
  history: Array<{ role: "user" | "partner"; text: string }>;
  message: string;
}): Promise<{ reply: string; translation: string; phonetic?: string }> {
  return postJson("/api/gemini/chat", params);
}

export async function requestCoachingFeedback(params: {
  targetLanguage: string;
  nativeLanguage: string;
  cefrLevel: CefrLevel;
  utterance: string;
  previousPartnerTurn?: string;
}): Promise<CoachingFeedback> {
  return postJson("/api/gemini/coach", params);
}

export async function requestPhraseBreakdown(params: {
  targetLanguage: string;
  nativeLanguage: string;
  text: string;
}): Promise<PhraseBreakdown> {
  return postJson("/api/gemini/translate", params);
}

export async function requestReplyHints(params: {
  targetLanguage: string;
  nativeLanguage: string;
  cefrLevel: CefrLevel;
  scenarioTitle: string;
  recentTurns: Array<{ role: string; text: string }>;
}): Promise<{ suggestions: HintSuggestion[] }> {
  return postJson("/api/gemini/hint", params);
}

export async function requestSessionSummary(params: {
  targetLanguage: string;
  nativeLanguage: string;
  cefrLevel: CefrLevel;
  scenarioTitle: string;
  transcript: Array<{ role: string; text: string }>;
}): Promise<SessionSummary> {
  return postJson("/api/gemini/summarize", params);
}

let activeAudioEl: HTMLAudioElement | null = null;

export async function playPronunciationAudio(params: {
  text: string;
  voiceName?: string;
  slow?: boolean;
  targetLanguage?: string;
}): Promise<void> {
  if (activeAudioEl) {
    activeAudioEl.pause();
    activeAudioEl = null;
  }
  const { audioBase64, mimeType } = await postJson<{
    audioBase64: string;
    mimeType: string;
  }>("/api/gemini/tts", params);

  const audio = new Audio(`data:${mimeType || "audio/wav"};base64,${audioBase64}`);
  activeAudioEl = audio;
  await audio.play();
}
