import { CHINESE_GUIDE, JAPANESE_GUIDE } from "./foundationsJaZh";
import { PORTUGUESE_GUIDE, RUSSIAN_GUIDE, SPANISH_GUIDE } from "./foundationsRuEsPt";
import type { CoreFoundationLang, LanguageFoundationGuide } from "./foundationsTypes";
import {
  CHINESE_VOCAB_CATEGORIES,
  JAPANESE_VOCAB_CATEGORIES,
  PORTUGUESE_VOCAB_CATEGORIES,
} from "./foundationsVocabJaZhPt";
import {
  RUSSIAN_VOCAB_CATEGORIES,
  SPANISH_VOCAB_CATEGORIES,
} from "./foundationsVocabRuEs";

export const CORE_FOUNDATION_LANGUAGES: CoreFoundationLang[] = [
  "ru",
  "es",
  "ja",
  "zh",
  "pt",
];

export const FOUNDATIONS_BY_LANG: Record<CoreFoundationLang, LanguageFoundationGuide> = {
  ru: { ...RUSSIAN_GUIDE, vocabCategories: RUSSIAN_VOCAB_CATEGORIES },
  es: { ...SPANISH_GUIDE, vocabCategories: SPANISH_VOCAB_CATEGORIES },
  ja: { ...JAPANESE_GUIDE, vocabCategories: JAPANESE_VOCAB_CATEGORIES },
  zh: { ...CHINESE_GUIDE, vocabCategories: CHINESE_VOCAB_CATEGORIES },
  pt: { ...PORTUGUESE_GUIDE, vocabCategories: PORTUGUESE_VOCAB_CATEGORIES },
};
