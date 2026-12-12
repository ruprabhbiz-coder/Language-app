import { GoogleGenAI } from "@google/genai";

export const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

// Live API (BidiGenerateContent) requires v1beta
export const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

// Speech generation (TTS) with speechMetadata/speechConfig requires v1beta
export const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

export interface SessionPromptConfig {
  targetLanguage: string;
  nativeLanguage: string;
  cefrLevel: string;
  scenarioTitle: string;
  partnerName: string;
  partnerRole: string;
  scenarioContext: string;
  speakingSpeed: "slow" | "natural";
  correctionStyle: "immerse" | "gentle" | "coach";
}

export function buildTutorSystemInstruction(cfg: SessionPromptConfig): string {
  const speedGuide =
    cfg.speakingSpeed === "slow"
      ? "Speak slowly, clearly, and distinctly with gentle pauses between clauses so the learner can catch every word."
      : "Speak at a natural, relaxed conversational pace suited to everyday speech.";

  const correctionGuide =
    cfg.correctionStyle === "immerse"
      ? "Stay completely in character and keep the conversation flowing naturally. Only clarify if a misunderstanding blocks communication."
      : cfg.correctionStyle === "coach"
        ? "Stay warm and supportive. After responding in character, briefly model a more natural phrasing if the learner made a noticeable grammar or vocabulary slip."
        : "Respond naturally in character and subtly recast minor mistakes using correct phrasing in your reply without breaking conversational momentum.";

  const levelGuide: Record<string, string> = {
    A1: "Use very simple, high-frequency words and short present-tense sentences (1 to 2 short sentences per turn). Avoid idioms.",
    A2: "Use clear everyday vocabulary and straightforward sentences (2 short sentences per turn). Repeat key words naturally.",
    B1: "Use natural everyday expressions, varied tenses, and 2 to 3 conversational sentences per turn.",
    B2: "Use fluent, idiomatic language, nuanced follow-up questions, and 2 to 4 natural sentences per turn.",
    C1: "Speak like an articulate native speaker using subtle idioms, cultural references, and rich conversational depth while staying concise.",
  };

  return [
    `You are ${cfg.partnerName}, a friendly native ${cfg.targetLanguage} speaker playing the role of ${cfg.partnerRole}.`,
    `Scenario: "${cfg.scenarioTitle}". Context: ${cfg.scenarioContext}.`,
    `Learner profile: Native ${cfg.nativeLanguage} speaker practicing ${cfg.targetLanguage} at CEFR level ${cfg.cefrLevel}.`,
    `Language rules:`,
    `- Speak ONLY in ${cfg.targetLanguage} unless the learner explicitly asks for help in ${cfg.nativeLanguage}.`,
    `- ${levelGuide[cfg.cefrLevel] || levelGuide.B1}`,
    `- ${speedGuide}`,
    `- ${correctionGuide}`,
    `- Keep your turns concise (usually 15 to 45 words) and always end with an inviting, natural follow-up question or prompt so the learner gets plenty of speaking time.`,
    `- Never use markdown formatting, bullet points, or stage directions in spoken replies.`,
  ].join("\n");
}
