import "dotenv/config";
import http from "http";
import path from "path";
import express from "express";
import { WebSocketServer, WebSocket } from "ws";
import {
  LiveServerMessage,
  Modality,
  ThinkingLevel,
  Type,
} from "@google/genai";
import {
  ai,
  liveAi,
  ttsAi,
  buildTutorSystemInstruction,
  type SessionPromptConfig,
} from "./server/gemini";

const app = express();
app.use(express.json({ limit: "2mb" }));

const ALLOWED_VOICES = new Set([
  "Zephyr",
  "Kore",
  "Puck",
  "Charon",
  "Fenrir",
  "Aoede",
  "Leda",
  "Orus",
]);

function sanitizeVoice(voice?: string): string {
  if (voice && ALLOWED_VOICES.has(voice)) return voice;
  return "Zephyr";
}

function getApiErrorMessage(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes("API_KEY_INVALID") || raw.includes("PERMISSION_DENIED") || raw.includes("403")) {
    return {
      status: 403,
      message:
        "Unable to authenticate with Gemini API. Please check your API key in Settings > Secrets.",
    };
  }
  if (raw.includes("RESOURCE_EXHAUSTED") || raw.includes("429")) {
    return {
      status: 429,
      message:
        "Rate limit reached on the Gemini API. Please wait a moment and try again.",
    };
  }
  return { status: 500, message: raw || "Unexpected Gemini API error." };
}

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

// Text-mode conversational turn (hybrid partner when mic is off or unavailable)
app.post("/api/gemini/chat", async (req, res) => {
  try {
    const {
      config,
      history = [],
      message,
    }: {
      config: SessionPromptConfig;
      history: Array<{ role: "user" | "partner"; text: string }>;
      message: string;
    } = req.body;

    if (!config?.targetLanguage || !message?.trim()) {
      res.status(400).json({ error: "Missing target language or message." });
      return;
    }

    const systemInstruction = buildTutorSystemInstruction(config);
    const transcriptContext = history
      .slice(-14)
      .map((turn) => `${turn.role === "user" ? "Learner" : config.partnerName}: ${turn.text}`)
      .join("\n");

    const prompt = [
      transcriptContext ? `Conversation so far:\n${transcriptContext}\n` : "",
      `Learner just said: "${message.trim()}"`,
      `Reply naturally in ${config.targetLanguage} as ${config.partnerName}. Also include a natural ${config.nativeLanguage} translation of your reply and a helpful phonetic/romanization reading if ${config.targetLanguage} uses non-Latin script (otherwise keep phonetic brief or empty).`,
    ]
      .filter(Boolean)
      .join("\n");

    const response = await ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: prompt,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            reply: {
              type: Type.STRING,
              description: "The partner's natural spoken response in the target language.",
            },
            translation: {
              type: Type.STRING,
              description: "Natural translation of the reply into the learner's native language.",
            },
            phonetic: {
              type: Type.STRING,
              description: "Optional romanization or phonetic guide for non-Latin scripts.",
            },
          },
          required: ["reply", "translation"],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? "{}").trim());
    res.json(parsed);
  } catch (err) {
    const { status, message } = getApiErrorMessage(err);
    console.error("Chat API error:", err);
    res.status(status).json({ error: message });
  }
});

// Real-time grammar & naturalness coaching for a learner utterance
app.post("/api/gemini/coach", async (req, res) => {
  try {
    const {
      targetLanguage,
      nativeLanguage = "English",
      cefrLevel = "B1",
      utterance,
      previousPartnerTurn = "",
    } = req.body;

    if (!targetLanguage || !utterance?.trim()) {
      res.status(400).json({ error: "Missing utterance or target language." });
      return;
    }

    const prompt = [
      `You are an encouraging, precise ${targetLanguage} language coach helping a ${cefrLevel} learner whose native language is ${nativeLanguage}.`,
      previousPartnerTurn ? `The partner just said: "${previousPartnerTurn}"` : "",
      `The learner responded: "${utterance.trim()}"`,
      `Evaluate whether the learner's sentence is natural and grammatically sound in ${targetLanguage}.`,
      `Provide:`,
      `1. isNatural: true if natural and accurate, false if there is a clear grammar, word choice, or phrasing improvement.`,
      `2. correctedText: the corrected version in ${targetLanguage} (or the original if already natural).`,
      `3. naturalAlternative: an idiomatic way a native speaker would say this in conversation.`,
      `4. explanation: a concise 1-2 sentence explanation in ${nativeLanguage} focusing on the most useful takeaway.`,
      `5. vocabulary: 1 to 2 useful words or expressions from the corrected/natural phrasing worth saving.`,
    ]
      .filter(Boolean)
      .join("\n");

    const response = await ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            isNatural: { type: Type.BOOLEAN },
            correctedText: { type: Type.STRING },
            naturalAlternative: { type: Type.STRING },
            explanation: { type: Type.STRING },
            vocabulary: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  term: { type: Type.STRING },
                  phonetic: { type: Type.STRING },
                  translation: { type: Type.STRING },
                  example: { type: Type.STRING },
                },
                required: ["term", "translation", "example"],
              },
            },
          },
          required: ["isNatural", "correctedText", "naturalAlternative", "explanation", "vocabulary"],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? "{}").trim());
    res.json(parsed);
  } catch (err) {
    const { status, message } = getApiErrorMessage(err);
    console.error("Coach API error:", err);
    res.status(status).json({ error: message });
  }
});

// Translate & break down a partner phrase
app.post("/api/gemini/translate", async (req, res) => {
  try {
    const {
      targetLanguage,
      nativeLanguage = "English",
      text,
    } = req.body;

    if (!targetLanguage || !text?.trim()) {
      res.status(400).json({ error: "Missing text or target language." });
      return;
    }

    const response = await ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: `Translate this ${targetLanguage} conversational sentence into natural ${nativeLanguage}, add a brief cultural or grammar note if helpful, and extract 2 to 4 key vocabulary terms or expressions:\n"${text.trim()}"`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            translation: { type: Type.STRING },
            note: { type: Type.STRING },
            keyPhrases: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  term: { type: Type.STRING },
                  phonetic: { type: Type.STRING },
                  meaning: { type: Type.STRING },
                  example: { type: Type.STRING },
                },
                required: ["term", "meaning", "example"],
              },
            },
          },
          required: ["translation", "note", "keyPhrases"],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? "{}").trim());
    res.json(parsed);
  } catch (err) {
    const { status, message } = getApiErrorMessage(err);
    console.error("Translate API error:", err);
    res.status(status).json({ error: message });
  }
});

// Suggest 3 natural replies when the learner is stuck
app.post("/api/gemini/hint", async (req, res) => {
  try {
    const {
      targetLanguage,
      nativeLanguage = "English",
      cefrLevel = "B1",
      scenarioTitle,
      recentTurns = [],
    }: {
      targetLanguage: string;
      nativeLanguage?: string;
      cefrLevel?: string;
      scenarioTitle: string;
      recentTurns: Array<{ role: string; text: string }>;
    } = req.body;

    if (!targetLanguage) {
      res.status(400).json({ error: "Missing target language." });
      return;
    }

    const context = recentTurns
      .slice(-6)
      .map((t) => `${t.role === "user" ? "Learner" : "Partner"}: ${t.text}`)
      .join("\n");

    const prompt = [
      `Scenario: ${scenarioTitle}. Target language: ${targetLanguage} (CEFR ${cefrLevel}). Native language: ${nativeLanguage}.`,
      context ? `Recent conversation:\n${context}` : "The conversation is just starting.",
      `Suggest 3 distinct, natural responses the learner could say next in ${targetLanguage}. Match CEFR ${cefrLevel}.`,
      `Include phonetic/romanization guidance (especially for Japanese, Korean, Mandarin, or tricky pronunciation) and the ${nativeLanguage} meaning.`,
    ].join("\n");

    const response = await ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            suggestions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  targetText: { type: Type.STRING },
                  phonetic: { type: Type.STRING },
                  nativeMeaning: { type: Type.STRING },
                  register: { type: Type.STRING },
                },
                required: ["targetText", "nativeMeaning", "register"],
              },
            },
          },
          required: ["suggestions"],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{"suggestions":[]}').trim());
    res.json(parsed);
  } catch (err) {
    const { status, message } = getApiErrorMessage(err);
    console.error("Hint API error:", err);
    res.status(status).json({ error: message });
  }
});

// End-of-session coaching review & vocabulary harvest
app.post("/api/gemini/summarize", async (req, res) => {
  try {
    const {
      targetLanguage,
      nativeLanguage = "English",
      cefrLevel = "B1",
      scenarioTitle,
      transcript = [],
    }: {
      targetLanguage: string;
      nativeLanguage?: string;
      cefrLevel?: string;
      scenarioTitle: string;
      transcript: Array<{ role: string; text: string }>;
    } = req.body;

    if (!targetLanguage || transcript.length === 0) {
      res.status(400).json({ error: "Transcript is empty." });
      return;
    }

    const formatted = transcript
      .slice(-40)
      .map((t) => `${t.role === "user" ? "Learner" : "Partner"}: ${t.text}`)
      .join("\n");

    const prompt = [
      `Review this ${targetLanguage} practice conversation (Scenario: ${scenarioTitle}, CEFR ${cefrLevel}, learner's native language: ${nativeLanguage}).`,
      `Transcript:\n${formatted}`,
      `Write a concise, supportive post-session debrief in ${nativeLanguage}:`,
      `- headline: a short 5-8 word summary of how the session went`,
      `- strengths: 2 specific things the learner did well`,
      `- focusAreas: 2 concrete phrasing or grammar improvements with examples from the chat`,
      `- nextStep: 1 actionable recommendation for their next session`,
      `- suggestedVocabulary: 3 to 5 useful ${targetLanguage} words or expressions from the conversation worth saving`,
    ].join("\n");

    const response = await ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            headline: { type: Type.STRING },
            strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
            focusAreas: { type: Type.ARRAY, items: { type: Type.STRING } },
            nextStep: { type: Type.STRING },
            suggestedVocabulary: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  term: { type: Type.STRING },
                  phonetic: { type: Type.STRING },
                  translation: { type: Type.STRING },
                  example: { type: Type.STRING },
                },
                required: ["term", "translation", "example"],
              },
            },
          },
          required: ["headline", "strengths", "focusAreas", "nextStep", "suggestedVocabulary"],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? "{}").trim());
    res.json(parsed);
  } catch (err) {
    const { status, message } = getApiErrorMessage(err);
    console.error("Summarize API error:", err);
    res.status(status).json({ error: message });
  }
});

// Pronunciation TTS endpoint via gemini-3.8-flash-lite-tts (unary returns complete WAV)
app.post("/api/gemini/tts", async (req, res) => {
  try {
    const {
      text,
      voiceName = "Kore",
      slow = false,
      targetLanguage = "",
    }: {
      text: string;
      voiceName?: string;
      slow?: boolean;
      targetLanguage?: string;
    } = req.body;

    if (!text?.trim() || text.length > 600) {
      res.status(400).json({ error: "Provide text between 1 and 600 characters." });
      return;
    }

    const style = slow
      ? `Clear, patient native ${targetLanguage || ""} language tutor speaking slowly for pronunciation practice`.trim()
      : `Warm, natural native ${targetLanguage || ""} speaker in everyday conversation`.trim();

    const response = await ttsAi.models.generateContent({
      model: "gemini-3.8-flash-lite-tts",
      contents: [
        {
          role: "user",
          parts: [
            {
              text: text.trim(),
              speechMetadata: { style },
            },
          ],
        },
      ],
      config: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: sanitizeVoice(voiceName) },
          },
        },
      },
    });

    const base64Audio =
      response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;

    if (!base64Audio) {
      res.status(502).json({ error: "No audio returned by speech model." });
      return;
    }

    res.json({ audioBase64: base64Audio, mimeType: "audio/wav" });
  } catch (err) {
    const { status, message } = getApiErrorMessage(err);
    console.error("TTS API error:", err);
    res.status(status).json({ error: message });
  }
});

const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true });

server.on("upgrade", (request, socket, head) => {
  const url = request.url || "";
  if (url.startsWith("/api/live")) {
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit("connection", ws, request);
    });
  } else {
    socket.destroy();
  }
});

function safeSend(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

wss.on("connection", (clientWs) => {
  let liveSession: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
  let isClosing = false;

  const cleanup = () => {
    if (isClosing) return;
    isClosing = true;
    if (liveSession) {
      try {
        liveSession.close();
      } catch {
        // ignore close errors
      }
      liveSession = null;
    }
  };

  clientWs.on("message", async (raw) => {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    if (msg.type === "start") {
      if (liveSession) {
        try {
          liveSession.close();
        } catch {
          // ignore
        }
        liveSession = null;
      }

      const cfg = msg.config as SessionPromptConfig & { voiceName?: string };
      if (!cfg?.targetLanguage) {
        safeSend(clientWs, { type: "error", message: "Missing session configuration." });
        return;
      }

      const systemInstruction = buildTutorSystemInstruction(cfg);
      const voiceName = sanitizeVoice(cfg.voiceName);

      try {
        liveSession = await liveAi.live.connect({
          model: "gemini-4-live",
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
            systemInstruction,
            inputAudioTranscription: {},
            outputAudioTranscription: {},
          },
          callbacks: {
            onopen: () => {
              safeSend(clientWs, { type: "ready" });
            },
            onmessage: (message: LiveServerMessage) => {
              const content = message.serverContent;
              if (!content) return;

              if (content.interrupted) {
                safeSend(clientWs, { type: "interrupted" });
              }

              if (content.inputTranscription?.text) {
                safeSend(clientWs, {
                  type: "inputTranscript",
                  text: content.inputTranscription.text,
                });
              }

              if (content.outputTranscription?.text) {
                safeSend(clientWs, {
                  type: "outputTranscript",
                  text: content.outputTranscription.text,
                });
              }

              for (const part of content.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  safeSend(clientWs, {
                    type: "audio",
                    data: part.inlineData.data,
                  });
                }
              }

              if (content.turnComplete) {
                safeSend(clientWs, { type: "turnComplete" });
              }
            },
            onerror: (event) => {
              console.error("Gemini Live error:", event);
              safeSend(clientWs, {
                type: "error",
                message: "Live voice connection encountered an error. You can reconnect or switch to text mode.",
              });
            },
            onclose: () => {
              safeSend(clientWs, { type: "closed" });
            },
          },
        });

        // Prompt partner to greet the learner warmly in character to kick off the conversation
        const opener = msg.autoGreet
          ? `Greet the learner warmly in ${cfg.targetLanguage} to begin the "${cfg.scenarioTitle}" roleplay.`
          : null;
        if (opener) {
          liveSession.sendRealtimeInput({ text: opener });
        }
      } catch (err) {
        const { message } = getApiErrorMessage(err);
        console.error("Failed to connect to Gemini Live:", err);
        safeSend(clientWs, { type: "error", message });
      }
      return;
    }

    if (msg.type === "audio" && typeof msg.data === "string" && liveSession) {
      try {
        liveSession.sendRealtimeInput({
          audio: {
            data: msg.data,
            mimeType: "audio/pcm;rate=16000",
          },
        });
      } catch (err) {
        console.error("Error forwarding audio chunk:", err);
      }
      return;
    }

    if (msg.type === "text" && typeof msg.text === "string" && liveSession) {
      const trimmed = msg.text.trim();
      if (trimmed) {
        try {
          liveSession.sendRealtimeInput({ text: trimmed });
        } catch (err) {
          console.error("Error forwarding text input:", err);
        }
      }
      return;
    }

    if (msg.type === "updateConfig" && liveSession) {
      const cfg = msg.config as SessionPromptConfig;
      if (cfg?.targetLanguage) {
        try {
          liveSession.sendContextUpdate({
            systemInstruction: buildTutorSystemInstruction(cfg),
          });
          safeSend(clientWs, { type: "configUpdated" });
        } catch (err) {
          console.error("Error updating live session context:", err);
        }
      }
      return;
    }

    if (msg.type === "stop") {
      cleanup();
    }
  });

  clientWs.on("close", cleanup);
  clientWs.on("error", cleanup);
});

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Parlo server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
