import { useCallback, useEffect, useRef, useState } from "react";
import type { LiveSessionConfigPayload } from "../services/geminiApi";

export type LiveConnectionState =
  | "idle"
  | "connecting"
  | "listening"
  | "speaking"
  | "error";

interface UseLiveVoiceOptions {
  onInputTranscript: (chunk: string) => void;
  onOutputTranscript: (chunk: string) => void;
  onTurnComplete: () => void;
}

function downsampleTo16k(buffer: Float32Array, inputSampleRate: number): Float32Array {
  const targetRate = 16000;
  if (inputSampleRate === targetRate) return buffer;
  const ratio = inputSampleRate / targetRate;
  const outputLength = Math.floor(buffer.length / ratio);
  const result = new Float32Array(outputLength);
  for (let i = 0; i < outputLength; i++) {
    const srcIndex = i * ratio;
    const low = Math.floor(srcIndex);
    const high = Math.min(low + 1, buffer.length - 1);
    const weight = srcIndex - low;
    result[i] = buffer[low] * (1 - weight) + buffer[high] * weight;
  }
  return result;
}

function float32ToBase64Pcm16(float32: Float32Array): string {
  const bytes = new Uint8Array(float32.length * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64Pcm24ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = Math.floor(bytes.length / 2);
  const float32 = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    float32[i] = view.getInt16(i * 2, true) / 32768;
  }
  return float32;
}

export function useLiveVoice(options: UseLiveVoiceOptions) {
  const [status, setStatus] = useState<LiveConnectionState>("idle");
  const [isMuted, setIsMuted] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [userLevel, setUserLevel] = useState(0);
  const [partnerLevel, setPartnerLevel] = useState(0);

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const inputAnalyserRef = useRef<AnalyserNode | null>(null);
  const outputAnalyserRef = useRef<AnalyserNode | null>(null);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextStartTimeRef = useRef<number>(0);
  const isMutedRef = useRef<boolean>(false);
  const rafRef = useRef<number | null>(null);
  const callbacksRef = useRef(options);

  callbacksRef.current = options;

  const stopPlaybackQueue = useCallback(() => {
    for (const source of activeSourcesRef.current) {
      try {
        source.stop();
      } catch {
        // already stopped
      }
    }
    activeSourcesRef.current.clear();
    if (outputCtxRef.current) {
      nextStartTimeRef.current = outputCtxRef.current.currentTime;
    } else {
      nextStartTimeRef.current = 0;
    }
  }, []);

  const stopSession = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    stopPlaybackQueue();

    if (processorRef.current) {
      processorRef.current.onaudioprocess = null;
      try {
        processorRef.current.disconnect();
      } catch {
        // ignore
      }
      processorRef.current = null;
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }

    if (inputCtxRef.current) {
      void inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }

    if (outputCtxRef.current) {
      void outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }

    inputAnalyserRef.current = null;
    outputAnalyserRef.current = null;

    if (wsRef.current) {
      try {
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: "stop" }));
        }
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }

    setUserLevel(0);
    setPartnerLevel(0);
    setIsMuted(false);
    isMutedRef.current = false;
    setStatus("idle");
  }, [stopPlaybackQueue]);

  const schedulePartnerAudio = useCallback((base64Pcm: string) => {
    const ctx = outputCtxRef.current;
    const analyser = outputAnalyserRef.current;
    if (!ctx) return;
    if (ctx.state === "suspended") {
      void ctx.resume();
    }

    const samples = base64Pcm24ToFloat32(base64Pcm);
    if (samples.length === 0) return;

    const buffer = ctx.createBuffer(1, samples.length, 24000);
    buffer.getChannelData(0).set(samples);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    if (analyser) {
      source.connect(analyser);
    } else {
      source.connect(ctx.destination);
    }

    const now = ctx.currentTime;
    const startAt = Math.max(now + 0.015, nextStartTimeRef.current);
    source.start(startAt);
    nextStartTimeRef.current = startAt + buffer.duration;

    activeSourcesRef.current.add(source);
    setStatus("speaking");

    source.onended = () => {
      activeSourcesRef.current.delete(source);
      if (activeSourcesRef.current.size === 0 && wsRef.current?.readyState === WebSocket.OPEN) {
        setStatus("listening");
      }
    };
  }, []);

  const startMeterLoop = useCallback(() => {
    const inputBuf = new Uint8Array(128);
    const outputBuf = new Uint8Array(128);

    const sampleRms = (
      analyser: AnalyserNode | null,
      buf: Uint8Array<ArrayBuffer>
    ): number => {
      if (!analyser) return 0;
      analyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) {
        const centered = (buf[i] - 128) / 128;
        sum += centered * centered;
      }
      const rms = Math.sqrt(sum / buf.length);
      return Math.min(1, rms * 3.4);
    };

    const tick = () => {
      setUserLevel(isMutedRef.current ? 0 : sampleRms(inputAnalyserRef.current, inputBuf));
      setPartnerLevel(
        activeSourcesRef.current.size > 0
          ? Math.max(0.12, sampleRms(outputAnalyserRef.current, outputBuf))
          : 0
      );
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  }, []);

  const startSession = useCallback(
    async (config: LiveSessionConfigPayload, autoGreet = true) => {
      stopSession();
      setErrorMessage(null);
      setStatus("connecting");

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
            channelCount: 1,
          },
        });
        streamRef.current = stream;

        const inputCtx = new AudioContext({ sampleRate: 16000 });
        const outputCtx = new AudioContext({ sampleRate: 24000 });
        inputCtxRef.current = inputCtx;
        outputCtxRef.current = outputCtx;
        nextStartTimeRef.current = outputCtx.currentTime;

        const outputAnalyser = outputCtx.createAnalyser();
        outputAnalyser.fftSize = 256;
        outputAnalyser.connect(outputCtx.destination);
        outputAnalyserRef.current = outputAnalyser;

        const inputAnalyser = inputCtx.createAnalyser();
        inputAnalyser.fftSize = 256;
        inputAnalyserRef.current = inputAnalyser;

        const source = inputCtx.createMediaStreamSource(stream);
        const processor = inputCtx.createScriptProcessor(4096, 1, 1);
        processorRef.current = processor;

        // Route mic to analyser and muted sink so mic doesn't echo locally
        const silentGain = inputCtx.createGain();
        silentGain.gain.value = 0;
        source.connect(inputAnalyser);
        inputAnalyser.connect(processor);
        processor.connect(silentGain);
        silentGain.connect(inputCtx.destination);

        const wsProtocol = window.location.protocol === "https:" ? "wss:" : "ws:";
        const ws = new WebSocket(`${wsProtocol}//${window.location.host}/api/live`);
        wsRef.current = ws;

        ws.onopen = () => {
          ws.send(
            JSON.stringify({
              type: "start",
              config,
              autoGreet,
            })
          );
        };

        ws.onmessage = (event) => {
          let msg: Record<string, unknown>;
          try {
            msg = JSON.parse(event.data);
          } catch {
            return;
          }

          if (msg.type === "ready") {
            setStatus("listening");
            startMeterLoop();
          } else if (msg.type === "audio" && typeof msg.data === "string") {
            schedulePartnerAudio(msg.data);
          } else if (msg.type === "inputTranscript" && typeof msg.text === "string") {
            callbacksRef.current.onInputTranscript(msg.text);
          } else if (msg.type === "outputTranscript" && typeof msg.text === "string") {
            callbacksRef.current.onOutputTranscript(msg.text);
          } else if (msg.type === "turnComplete") {
            callbacksRef.current.onTurnComplete();
          } else if (msg.type === "interrupted") {
            stopPlaybackQueue();
            setStatus("listening");
          } else if (msg.type === "error") {
            setErrorMessage(
              typeof msg.message === "string"
                ? msg.message
                : "Live voice connection failed."
            );
            setStatus("error");
          } else if (msg.type === "closed") {
            if (wsRef.current === ws) {
              stopSession();
            }
          }
        };

        ws.onerror = () => {
          setErrorMessage("Unable to connect to the live voice server.");
          setStatus("error");
        };

        ws.onclose = () => {
          if (wsRef.current === ws) {
            wsRef.current = null;
          }
        };

        processor.onaudioprocess = (e) => {
          if (isMutedRef.current) return;
          const socket = wsRef.current;
          if (!socket || socket.readyState !== WebSocket.OPEN) return;
          const channelData = e.inputBuffer.getChannelData(0);
          const pcm16k = downsampleTo16k(channelData, inputCtx.sampleRate);
          const base64 = float32ToBase64Pcm16(pcm16k);
          socket.send(JSON.stringify({ type: "audio", data: base64 }));
        };
      } catch (err) {
        const msg =
          err instanceof Error && err.name === "NotAllowedError"
            ? "Microphone permission was denied. Enable microphone access or switch to Text mode."
            : err instanceof Error
              ? err.message
              : "Could not start microphone capture.";
        setErrorMessage(msg);
        setStatus("error");
        stopSession();
      }
    },
    [schedulePartnerAudio, startMeterLoop, stopPlaybackQueue, stopSession]
  );

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      isMutedRef.current = next;
      return next;
    });
  }, []);

  const sendLiveText = useCallback((text: string) => {
    const socket = wsRef.current;
    if (socket && socket.readyState === WebSocket.OPEN && text.trim()) {
      socket.send(JSON.stringify({ type: "text", text: text.trim() }));
      return true;
    }
    return false;
  }, []);

  const updateLiveConfig = useCallback((config: LiveSessionConfigPayload) => {
    const socket = wsRef.current;
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ type: "updateConfig", config }));
    }
  }, []);

  useEffect(() => {
    return () => {
      stopSession();
    };
  }, [stopSession]);

  return {
    status,
    isMuted,
    errorMessage,
    userLevel,
    partnerLevel,
    startSession,
    stopSession,
    toggleMute,
    sendLiveText,
    updateLiveConfig,
  };
}
