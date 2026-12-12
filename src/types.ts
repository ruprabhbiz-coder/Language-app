export type LanguageCode = "ru" | "es" | "ja" | "zh" | "pt" | "fr" | "de" | "it" | "ko";

export type CefrLevel = "A1" | "A2" | "B1" | "B2" | "C1";

export type SpeakingSpeed = "slow" | "natural";

export type CorrectionStyle = "immerse" | "gentle" | "coach";

export type MasteryStatus = "new" | "learning" | "mastered";

export type AppView = "studio" | "foundations" | "scenarios" | "vocabulary" | "history";

export interface LanguageOption {
  code: LanguageCode;
  name: string;
  nativeName: string;
  regionNote: string;
  defaultPartnerName: string;
  defaultVoice: string;
  sampleGreeting: string;
}

export interface ScenarioDefinition {
  id: string;
  title: string;
  category: string;
  partnerRole: string;
  recommendedLevel: CefrLevel;
  estimatedMinutes: number;
  context: string;
  goals: string[];
  voiceName: string;
  imageUrl?: string;
  imageAlt?: string;
  accentLabel?: string;
}

export interface VocabularyDraft {
  term: string;
  phonetic?: string;
  translation: string;
  example: string;
}

export interface CoachingFeedback {
  isNatural: boolean;
  correctedText: string;
  naturalAlternative: string;
  explanation: string;
  vocabulary: VocabularyDraft[];
}

export interface PhraseBreakdown {
  translation: string;
  note: string;
  keyPhrases: Array<{
    term: string;
    phonetic?: string;
    meaning: string;
    example: string;
  }>;
}

export interface HintSuggestion {
  targetText: string;
  phonetic?: string;
  nativeMeaning: string;
  register: string;
}

export interface TranscriptTurn {
  id: string;
  role: "user" | "partner";
  text: string;
  timestamp: number;
  translation?: string;
  phonetic?: string;
  breakdown?: PhraseBreakdown;
  coaching?: CoachingFeedback;
  isLoadingCoaching?: boolean;
  isLoadingBreakdown?: boolean;
}

export interface SessionSummary {
  headline: string;
  strengths: string[];
  focusAreas: string[];
  nextStep: string;
  suggestedVocabulary: VocabularyDraft[];
}

export interface UserProfile {
  uid: string;
  displayName: string;
  preferredLanguage: LanguageCode;
  nativeLanguage: string;
  cefrLevel: CefrLevel;
  totalSessions: number;
  totalMinutes: number;
  currentStreak: number;
  lastPracticeDate: string;
}

export interface PracticeSessionRecord {
  id: string;
  ownerId: string;
  languageCode: LanguageCode;
  languageName: string;
  cefrLevel: CefrLevel;
  scenarioId: string;
  scenarioTitle: string;
  partnerName: string;
  mode: "voice" | "text";
  durationSeconds: number;
  turnCount: number;
  summaryHeadline: string;
  strengths: string[];
  focusAreas: string[];
  nextStep: string;
  transcriptPreview: string[];
  status: "completed";
  createdAtMs: number;
}

export interface VocabularyItem {
  id: string;
  ownerId: string;
  languageCode: LanguageCode;
  term: string;
  phonetic: string;
  translation: string;
  example: string;
  mastery: MasteryStatus;
  reviewCount: number;
  createdAtMs: number;
  updatedAtMs: number;
}
