import type { User } from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from "firebase/firestore";
import { db, handleFirestoreError, OperationType } from "../firebase";
import type {
  CefrLevel,
  LanguageCode,
  MasteryStatus,
  PracticeSessionRecord,
  UserProfile,
  VocabularyDraft,
  VocabularyItem,
} from "../types";

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]+$/;

function sanitizeId(raw: string, fallbackPrefix: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 72);
  if (cleaned.length > 0 && VALID_ID_REGEX.test(cleaned)) {
    return cleaned;
  }
  return `${fallbackPrefix}_${Date.now()}`;
}

function clampStr(val: string | undefined | null, maxLen: number): string {
  return (val ?? "").trim().slice(0, maxLen);
}

function toMillis(ts: unknown): number {
  if (ts instanceof Timestamp) return ts.toMillis();
  if (ts && typeof ts === "object" && "seconds" in ts) {
    return Number((ts as { seconds: number }).seconds) * 1000;
  }
  return Date.now();
}

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function getYesterdayIso(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return d.toISOString().slice(0, 10);
}

export async function ensureUserProfile(
  user: User,
  defaults?: { preferredLanguage?: LanguageCode; cefrLevel?: CefrLevel }
): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, "users", user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        uid: String(data.uid ?? user.uid),
        displayName: String(data.displayName ?? user.displayName ?? "Learner"),
        preferredLanguage: (data.preferredLanguage as LanguageCode) || "es",
        nativeLanguage: String(data.nativeLanguage ?? "English"),
        cefrLevel: (data.cefrLevel as CefrLevel) || "B1",
        totalSessions: Number(data.totalSessions ?? 0),
        totalMinutes: Number(data.totalMinutes ?? 0),
        currentStreak: Number(data.currentStreak ?? 0),
        lastPracticeDate: String(data.lastPracticeDate ?? ""),
      };
    }

    const newProfile = {
      uid: user.uid,
      displayName: clampStr(user.displayName || "Learner", 100),
      preferredLanguage: defaults?.preferredLanguage ?? "es",
      nativeLanguage: "English",
      cefrLevel: defaults?.cefrLevel ?? "B1",
      totalSessions: 0,
      totalMinutes: 0,
      currentStreak: 0,
      lastPracticeDate: "",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(ref, newProfile);
    return {
      uid: newProfile.uid,
      displayName: newProfile.displayName,
      preferredLanguage: newProfile.preferredLanguage,
      nativeLanguage: newProfile.nativeLanguage,
      cefrLevel: newProfile.cefrLevel,
      totalSessions: 0,
      totalMinutes: 0,
      currentStreak: 0,
      lastPracticeDate: "",
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserPreferences(
  uid: string,
  updates: {
    displayName?: string;
    preferredLanguage?: LanguageCode;
    nativeLanguage?: string;
    cefrLevel?: CefrLevel;
  }
): Promise<void> {
  const path = `users/${uid}`;
  const ref = doc(db, "users", uid);
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.displayName !== undefined) {
    payload.displayName = clampStr(updates.displayName, 100);
  }
  if (updates.preferredLanguage !== undefined) {
    payload.preferredLanguage = updates.preferredLanguage;
  }
  if (updates.nativeLanguage !== undefined) {
    payload.nativeLanguage = clampStr(updates.nativeLanguage, 40) || "English";
  }
  if (updates.cefrLevel !== undefined) {
    payload.cefrLevel = updates.cefrLevel;
  }
  try {
    await updateDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveCompletedSession(
  uid: string,
  currentProfile: UserProfile,
  input: {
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
  }
): Promise<{ session: PracticeSessionRecord; updatedProfile: UserProfile }> {
  const sessionId = sanitizeId(`sess_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, "sess");
  const sessionPath = `users/${uid}/sessions/${sessionId}`;

  const sanitizedSession = {
    ownerId: uid,
    languageCode: input.languageCode,
    languageName: clampStr(input.languageName, 40) || "Spanish",
    cefrLevel: input.cefrLevel,
    scenarioId: sanitizeId(input.scenarioId, "custom"),
    scenarioTitle: clampStr(input.scenarioTitle, 120) || "Conversation Practice",
    partnerName: clampStr(input.partnerName, 60) || "Partner",
    mode: input.mode,
    durationSeconds: Math.min(14400, Math.max(0, Math.round(input.durationSeconds))),
    turnCount: Math.min(500, Math.max(0, Math.round(input.turnCount))),
    summaryHeadline: clampStr(input.summaryHeadline, 200),
    strengths: input.strengths.slice(0, 5).map((s) => clampStr(s, 240)).filter(Boolean),
    focusAreas: input.focusAreas.slice(0, 5).map((s) => clampStr(s, 240)).filter(Boolean),
    nextStep: clampStr(input.nextStep, 400),
    transcriptPreview: input.transcriptPreview
      .slice(-30)
      .map((line) => clampStr(line, 400))
      .filter(Boolean),
    status: "completed" as const,
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, "users", uid, "sessions", sessionId), sanitizedSession);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, sessionPath);
  }

  const today = getTodayIso();
  const yesterday = getYesterdayIso();
  let nextStreak = currentProfile.currentStreak;
  if (currentProfile.lastPracticeDate === today) {
    nextStreak = Math.max(1, currentProfile.currentStreak);
  } else if (currentProfile.lastPracticeDate === yesterday) {
    nextStreak = currentProfile.currentStreak + 1;
  } else {
    nextStreak = 1;
  }

  const addedMinutes = Math.max(1, Math.round(sanitizedSession.durationSeconds / 60));
  const nextStats = {
    totalSessions: Math.min(100000, currentProfile.totalSessions + 1),
    totalMinutes: Math.min(1000000, currentProfile.totalMinutes + addedMinutes),
    currentStreak: Math.min(10000, nextStreak),
    lastPracticeDate: today,
  };

  const userPath = `users/${uid}`;
  try {
    await updateDoc(doc(db, "users", uid), {
      ...nextStats,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }

  return {
    session: {
      id: sessionId,
      ...sanitizedSession,
      createdAtMs: Date.now(),
    },
    updatedProfile: {
      ...currentProfile,
      ...nextStats,
    },
  };
}

export async function fetchUserSessions(uid: string): Promise<PracticeSessionRecord[]> {
  const path = `users/${uid}/sessions`;
  try {
    const q = query(
      collection(db, "users", uid, "sessions"),
      where("ownerId", "==", uid),
      limit(40)
    );
    const snap = await getDocs(q);
    const records: PracticeSessionRecord[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId ?? uid),
        languageCode: (data.languageCode as LanguageCode) || "es",
        languageName: String(data.languageName ?? "Spanish"),
        cefrLevel: (data.cefrLevel as CefrLevel) || "B1",
        scenarioId: String(data.scenarioId ?? "custom"),
        scenarioTitle: String(data.scenarioTitle ?? "Practice Session"),
        partnerName: String(data.partnerName ?? "Partner"),
        mode: data.mode === "text" ? "text" : "voice",
        durationSeconds: Number(data.durationSeconds ?? 0),
        turnCount: Number(data.turnCount ?? 0),
        summaryHeadline: String(data.summaryHeadline ?? ""),
        strengths: Array.isArray(data.strengths) ? data.strengths.map(String) : [],
        focusAreas: Array.isArray(data.focusAreas) ? data.focusAreas.map(String) : [],
        nextStep: String(data.nextStep ?? ""),
        transcriptPreview: Array.isArray(data.transcriptPreview)
          ? data.transcriptPreview.map(String)
          : [],
        status: "completed",
        createdAtMs: toMillis(data.createdAt),
      };
    });
    return records.sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteUserSession(uid: string, sessionId: string): Promise<void> {
  const path = `users/${uid}/sessions/${sessionId}`;
  try {
    await deleteDoc(doc(db, "users", uid, "sessions", sessionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchUserVocabulary(uid: string): Promise<VocabularyItem[]> {
  const path = `users/${uid}/vocabulary`;
  try {
    const q = query(
      collection(db, "users", uid, "vocabulary"),
      where("ownerId", "==", uid),
      limit(100)
    );
    const snap = await getDocs(q);
    const items: VocabularyItem[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId ?? uid),
        languageCode: (data.languageCode as LanguageCode) || "es",
        term: String(data.term ?? ""),
        phonetic: String(data.phonetic ?? ""),
        translation: String(data.translation ?? ""),
        example: String(data.example ?? ""),
        mastery:
          data.mastery === "mastered" || data.mastery === "learning" ? data.mastery : "new",
        reviewCount: Number(data.reviewCount ?? 0),
        createdAtMs: toMillis(data.createdAt),
        updatedAtMs: toMillis(data.updatedAt),
      };
    });
    return items.sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addVocabularyItem(
  uid: string,
  languageCode: LanguageCode,
  draft: VocabularyDraft
): Promise<VocabularyItem> {
  const vocabId = sanitizeId(`voc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, "voc");
  const path = `users/${uid}/vocabulary/${vocabId}`;

  const payload = {
    ownerId: uid,
    languageCode,
    term: clampStr(draft.term, 160),
    phonetic: clampStr(draft.phonetic, 160),
    translation: clampStr(draft.translation, 240),
    example: clampStr(draft.example, 320),
    mastery: "new" as MasteryStatus,
    reviewCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (!payload.term || !payload.translation) {
    throw new Error("Term and translation are required.");
  }

  try {
    await setDoc(doc(db, "users", uid, "vocabulary", vocabId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  const now = Date.now();
  return {
    id: vocabId,
    ownerId: uid,
    languageCode,
    term: payload.term,
    phonetic: payload.phonetic,
    translation: payload.translation,
    example: payload.example,
    mastery: "new",
    reviewCount: 0,
    createdAtMs: now,
    updatedAtMs: now,
  };
}

export async function reviewVocabularyItem(
  uid: string,
  vocabId: string,
  mastery: MasteryStatus,
  reviewCount: number
): Promise<void> {
  const path = `users/${uid}/vocabulary/${vocabId}`;
  try {
    await updateDoc(doc(db, "users", uid, "vocabulary", vocabId), {
      mastery,
      reviewCount: Math.min(10000, Math.max(0, Math.round(reviewCount))),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteVocabularyItem(uid: string, vocabId: string): Promise<void> {
  const path = `users/${uid}/vocabulary/${vocabId}`;
  try {
    await deleteDoc(doc(db, "users", uid, "vocabulary", vocabId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
