import type { LanguageCode } from "../types";

const SPEECH_LOCALE_BY_CODE: Record<LanguageCode, string> = {
  ru: "ru-RU",
  es: "es-ES",
  ja: "ja-JP",
  zh: "zh-CN",
  pt: "pt-BR",
  fr: "fr-FR",
  de: "de-DE",
  it: "it-IT",
  ko: "ko-KR",
};

export function isBrowserSpeechSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

export function speakStaticPronunciation(
  text: string,
  languageCode: LanguageCode,
  options?: { slow?: boolean }
): boolean {
  if (!isBrowserSpeechSupported() || !text.trim()) return false;

  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text.trim());
    const targetLocale = SPEECH_LOCALE_BY_CODE[languageCode] || "en-US";
    utterance.lang = targetLocale;
    utterance.rate = options?.slow ? 0.65 : 0.94;
    utterance.pitch = 1;

    const voices = window.speechSynthesis.getVoices();
    const langPrefix = targetLocale.split("-")[0].toLowerCase();
    const exactVoice = voices.find(
      (v) => v.lang.toLowerCase() === targetLocale.toLowerCase()
    );
    const prefixVoice = voices.find((v) =>
      v.lang.toLowerCase().startsWith(langPrefix)
    );
    if (exactVoice) {
      utterance.voice = exactVoice;
    } else if (prefixVoice) {
      utterance.voice = prefixVoice;
    }

    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}
