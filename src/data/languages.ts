import type { CefrLevel, LanguageCode, LanguageOption, ScenarioDefinition } from "../types";

export const LANGUAGES: LanguageOption[] = [
  {
    code: "ru",
    name: "Russian",
    nativeName: "Русский",
    regionNote: "Standard conversational Russian (Cyrillic script)",
    defaultPartnerName: "Dmitri",
    defaultVoice: "Charon",
    sampleGreeting: "Привет! Как у тебя дела сегодня?",
  },
  {
    code: "es",
    name: "Spanish",
    nativeName: "Español",
    regionNote: "Everyday Madrid & Latin American usage",
    defaultPartnerName: "Mateo",
    defaultVoice: "Puck",
    sampleGreeting: "¡Hola! ¿Qué te pongo hoy?",
  },
  {
    code: "ja",
    name: "Japanese",
    nativeName: "日本語",
    regionNote: "Polite everyday desu/masu & casual speech",
    defaultPartnerName: "Haruka",
    defaultVoice: "Zephyr",
    sampleGreeting: "いらっしゃいませ！今日は何にされますか？",
  },
  {
    code: "zh",
    name: "Chinese (Mandarin)",
    nativeName: "中文",
    regionNote: "Standard conversational Putonghua & Pinyin",
    defaultPartnerName: "Lin",
    defaultVoice: "Kore",
    sampleGreeting: "你好！今天想聊点什么？",
  },
  {
    code: "pt",
    name: "Portuguese",
    nativeName: "Português",
    regionNote: "Conversational Brazilian & European nuance",
    defaultPartnerName: "Rafael",
    defaultVoice: "Fenrir",
    sampleGreeting: "Oi! Tudo bem por aí?",
  },
  {
    code: "fr",
    name: "French",
    nativeName: "Français",
    regionNote: "Natural Parisian & Francophone phrasing",
    defaultPartnerName: "Camille",
    defaultVoice: "Kore",
    sampleGreeting: "Bonjour ! Qu'est-ce qui vous ferait plaisir ?",
  },
  {
    code: "de",
    name: "German",
    nativeName: "Deutsch",
    regionNote: "Standard conversational German",
    defaultPartnerName: "Lukas",
    defaultVoice: "Charon",
    sampleGreeting: "Hallo! Schön, dass du da bist.",
  },
  {
    code: "it",
    name: "Italian",
    nativeName: "Italiano",
    regionNote: "Everyday conversational Italian",
    defaultPartnerName: "Giulia",
    defaultVoice: "Aoede",
    sampleGreeting: "Ciao! Come va oggi?",
  },
  {
    code: "ko",
    name: "Korean",
    nativeName: "한국어",
    regionNote: "Polite everyday haeyoche speech",
    defaultPartnerName: "Jisoo",
    defaultVoice: "Zephyr",
    sampleGreeting: "안녕하세요! 오늘 기분이 어때요?",
  },
];

export const LANGUAGE_BY_CODE: Record<LanguageCode, LanguageOption> = Object.fromEntries(
  LANGUAGES.map((l) => [l.code, l])
) as Record<LanguageCode, LanguageOption>;

export const CEFR_LEVELS: Array<{
  level: CefrLevel;
  label: string;
  description: string;
}> = [
  { level: "A1", label: "Beginner", description: "Short everyday phrases and slow clarity" },
  { level: "A2", label: "Elementary", description: "Routine topics and simple follow-ups" },
  { level: "B1", label: "Intermediate", description: "Natural daily flow and varied tenses" },
  { level: "B2", label: "Upper-Int", description: "Idiomatic phrasing and nuanced discussion" },
  { level: "C1", label: "Advanced", description: "Unfiltered native register and subtle tone" },
];

export const VOICE_OPTIONS: Array<{ id: string; label: string; character: string }> = [
  { id: "Zephyr", label: "Zephyr", character: "Warm, clear" },
  { id: "Kore", label: "Kore", character: "Articulate, poised" },
  { id: "Puck", label: "Puck", character: "Upbeat, conversational" },
  { id: "Charon", label: "Charon", character: "Calm, measured" },
  { id: "Fenrir", label: "Fenrir", character: "Rich, steady" },
  { id: "Aoede", label: "Aoede", character: "Expressive, bright" },
];

export const SCENARIOS: ScenarioDefinition[] = [
  {
    id: "cafe-order",
    title: "Morning Espresso Bar",
    category: "Daily life",
    partnerRole: "a warm neighborhood barista behind the counter",
    recommendedLevel: "A1",
    estimatedMinutes: 5,
    context:
      "You walk into a sunlit corner café before work. Order a coffee and pastry, ask about milk alternatives or local favorites, and exchange brief morning small talk.",
    goals: [
      "Order a drink with one customization",
      "Ask for a recommendation from the pastry tray",
      "Ask for the bill and thank the barista naturally",
    ],
    voiceName: "Puck",
    imageUrl: "/src/assets/images/scenario_cafe_barista_1797064910920.jpg",
    imageAlt: "Sunlit neighborhood espresso bar counter with ceramic cappuccino and flaky pastry",
  },
  {
    id: "local-market",
    title: "Neighborhood Produce Market",
    category: "Shopping",
    partnerRole: "a cheerful family produce vendor at an open-air morning market",
    recommendedLevel: "A2",
    estimatedMinutes: 6,
    context:
      "You are picking up fresh ingredients to cook dinner tonight. Ask what is in season, compare prices by weight, and ask the vendor how locals prepare one ingredient.",
    goals: [
      "Ask what produce is freshest today",
      "Request a specific weight or quantity",
      "Ask for a quick cooking tip",
    ],
    voiceName: "Charon",
    imageUrl: "/src/assets/images/scenario_local_market_1797064913545.jpg",
    imageAlt: "Open-air neighborhood produce market stall with fresh tomatoes, citrus, and herbs",
  },
  {
    id: "hotel-directions",
    title: "Boutique Hotel Check-In",
    category: "Travel",
    partnerRole: "an attentive front-desk host at a small boutique hotel",
    recommendedLevel: "B1",
    estimatedMinutes: 7,
    context:
      "You just arrived with your luggage a couple hours before standard check-in. Confirm your reservation, ask to store your bag, and get walking or transit directions to a quiet lunch spot.",
    goals: [
      "Confirm reservation dates and breakfast hours",
      "Ask about luggage storage or an early room",
      "Follow local directions to a nearby street",
    ],
    voiceName: "Kore",
    imageUrl: "/src/assets/images/scenario_city_hotel_1797064904218.jpg",
    imageAlt: "Minimalist boutique hotel reception desk with linen notebook and brass room key",
  },
  {
    id: "bistro-dinner",
    title: "Evening Table with a Local Friend",
    category: "Social",
    partnerRole: "a longtime local friend catching up with you over dinner",
    recommendedLevel: "B1",
    estimatedMinutes: 10,
    context:
      "You are sharing an unhurried dinner near an open window at dusk. Talk about your week, share a story from a recent trip, and plan what to do this weekend.",
    goals: [
      "Describe something memorable from your week",
      "React naturally to your friend's story",
      "Suggest a weekend plan and agree on a time",
    ],
    voiceName: "Zephyr",
    imageUrl: "/src/assets/images/scenario_dinner_bistro_1797064904259.jpg",
    imageAlt: "Neighborhood bistro wooden table set for two beside an open window at dusk",
  },
  {
    id: "career-interview",
    title: "Work & Career Conversation",
    category: "Professional",
    partnerRole: "a thoughtful team lead conducting an introductory coffee interview",
    recommendedLevel: "B2",
    estimatedMinutes: 10,
    context:
      "You are meeting a prospective hiring manager for a relaxed first-round chat. Introduce your background, walk through a project you are proud of, and ask about the team's culture.",
    goals: [
      "Summarize your current role concisely",
      "Explain a challenge you solved on a project",
      "Ask two thoughtful questions about the team",
    ],
    voiceName: "Fenrir",
    accentLabel: "Professional register",
  },
  {
    id: "open-conversation",
    title: "Free-Talk Coffee Chat",
    category: "Open practice",
    partnerRole: "a curious, articulate language exchange partner",
    recommendedLevel: "B1",
    estimatedMinutes: 8,
    context:
      "An unstructured, natural conversation on any topic you bring up — books, films, city life, work, or daily routines — focused on building effortless speaking rhythm.",
    goals: [
      "Introduce a topic you genuinely care about",
      "Follow up with at least two spontaneous questions",
      "Try using one new idiomatic phrase",
    ],
    voiceName: "Aoede",
    accentLabel: "Open topic",
  },
];
