import { useCallback, useEffect, useMemo, useState } from "react";
import { onAuthStateChanged, signInWithPopup, signOut, type User } from "firebase/auth";
import { ConversationStudio } from "./components/ConversationStudio";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { FoundationsView } from "./components/FoundationsView";
import { Header } from "./components/Header";
import { HistoryView } from "./components/HistoryView";
import { ScenariosView } from "./components/ScenariosView";
import { VocabularyView } from "./components/VocabularyView";
import { SCENARIOS } from "./data/languages";
import { auth, googleProvider } from "./firebase";
import {
  addVocabularyItem,
  deleteUserSession,
  deleteVocabularyItem,
  ensureUserProfile,
  fetchUserSessions,
  fetchUserVocabulary,
  reviewVocabularyItem,
  saveCompletedSession,
  updateUserPreferences,
} from "./services/firestoreService";
import type {
  AppView,
  CefrLevel,
  LanguageCode,
  MasteryStatus,
  PracticeSessionRecord,
  ScenarioDefinition,
  SessionSummary,
  UserProfile,
  VocabularyDraft,
  VocabularyItem,
} from "./types";

function AppShell() {
  const [activeView, setActiveView] = useState<AppView>("studio");
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [sessions, setSessions] = useState<PracticeSessionRecord[]>([]);
  const [vocabulary, setVocabulary] = useState<VocabularyItem[]>([]);
  const [isLoadingData, setIsLoadingData] = useState(false);

  const [languageCode, setLanguageCode] = useState<LanguageCode>("es");
  const [cefrLevel, setCefrLevel] = useState<CefrLevel>("B1");
  const [activeScenario, setActiveScenario] = useState<ScenarioDefinition>(SCENARIOS[0]);

  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3600);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Subscribe to Firebase Auth readiness
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  // Load persisted profile, sessions, and vocabulary once authenticated
  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setProfile(null);
      return;
    }

    let cancelled = false;
    setIsLoadingData(true);

    const loadUserData = async () => {
      try {
        const userProfile = await ensureUserProfile(user, {
          preferredLanguage: languageCode,
          cefrLevel,
        });
        const [loadedSessions, loadedVocab] = await Promise.all([
          fetchUserSessions(user.uid),
          fetchUserVocabulary(user.uid),
        ]);
        if (cancelled) return;
        setProfile(userProfile);
        setLanguageCode(userProfile.preferredLanguage);
        setCefrLevel(userProfile.cefrLevel);
        setSessions(loadedSessions);
        setVocabulary(loadedVocab);
      } catch (err) {
        if (!cancelled) {
          console.error("Failed loading user data:", err);
          showToast("Could not sync saved data. Please try signing in again.");
        }
      } finally {
        if (!cancelled) setIsLoadingData(false);
      }
    };

    void loadUserData();
    return () => {
      cancelled = true;
    };
    // Intentionally scoped to authReady & user?.uid to avoid re-fetching on preference tweaks
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, user?.uid]);

  const handleSignIn = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      showToast("Signed in with Google.");
    } catch (err) {
      console.error("Sign-in error:", err);
      showToast("Sign-in was cancelled or blocked by the browser.");
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
      setProfile(null);
      setSessions([]);
      setVocabulary([]);
      showToast("Signed out.");
    } catch (err) {
      console.error("Sign-out error:", err);
    }
  };

  const handleChangeLanguage = (nextLang: LanguageCode) => {
    setLanguageCode(nextLang);
    if (user && profile) {
      setProfile({ ...profile, preferredLanguage: nextLang });
      void updateUserPreferences(user.uid, { preferredLanguage: nextLang }).catch(
        (err) => console.error(err)
      );
    }
  };

  const handleChangeCefr = (nextLevel: CefrLevel) => {
    setCefrLevel(nextLevel);
    if (user && profile) {
      setProfile({ ...profile, cefrLevel: nextLevel });
      void updateUserPreferences(user.uid, { cefrLevel: nextLevel }).catch((err) =>
        console.error(err)
      );
    }
  };

  const savedTermSet = useMemo(() => {
    const set = new Set<string>();
    for (const item of vocabulary) {
      set.add(`${item.languageCode}:${item.term.toLowerCase().trim()}`);
    }
    return set;
  }, [vocabulary]);

  const handleSaveVocabulary = async (
    draft: VocabularyDraft,
    langCode: LanguageCode
  ) => {
    const key = `${langCode}:${draft.term.toLowerCase().trim()}`;
    if (savedTermSet.has(key)) {
      showToast("Already in your vocabulary notebook.");
      return;
    }

    if (user) {
      try {
        const created = await addVocabularyItem(user.uid, langCode, draft);
        setVocabulary((prev) => [created, ...prev]);
        showToast(`Saved "${created.term}" to notebook.`);
      } catch (err) {
        console.error(err);
        showToast("Could not save phrase to cloud notebook.");
      }
    } else {
      const now = Date.now();
      const localItem: VocabularyItem = {
        id: `local_${now}_${Math.random().toString(36).slice(2, 6)}`,
        ownerId: "guest",
        languageCode: langCode,
        term: draft.term.trim(),
        phonetic: (draft.phonetic ?? "").trim(),
        translation: draft.translation.trim(),
        example: (draft.example ?? "").trim(),
        mastery: "new",
        reviewCount: 0,
        createdAtMs: now,
        updatedAtMs: now,
      };
      setVocabulary((prev) => [localItem, ...prev]);
      showToast(`Saved "${localItem.term}" for this session.`);
    }
  };

  const handleReviewVocabulary = async (
    vocabId: string,
    mastery: MasteryStatus,
    reviewCount: number
  ) => {
    setVocabulary((prev) =>
      prev.map((item) =>
        item.id === vocabId
          ? { ...item, mastery, reviewCount, updatedAtMs: Date.now() }
          : item
      )
    );
    if (user && !vocabId.startsWith("local_")) {
      try {
        await reviewVocabularyItem(user.uid, vocabId, mastery, reviewCount);
      } catch (err) {
        console.error(err);
        showToast("Could not update review status.");
      }
    }
  };

  const handleDeleteVocabulary = async (vocabId: string) => {
    setVocabulary((prev) => prev.filter((item) => item.id !== vocabId));
    if (user && !vocabId.startsWith("local_")) {
      try {
        await deleteVocabularyItem(user.uid, vocabId);
        showToast("Removed from notebook.");
      } catch (err) {
        console.error(err);
        showToast("Could not delete phrase.");
      }
    }
  };

  const handleCompleteSession = async (payload: {
    languageCode: LanguageCode;
    languageName: string;
    cefrLevel: CefrLevel;
    scenarioId: string;
    scenarioTitle: string;
    partnerName: string;
    mode: "voice" | "text";
    durationSeconds: number;
    turnCount: number;
    summary: SessionSummary;
    transcriptPreview: string[];
  }): Promise<boolean> => {
    if (user && profile) {
      try {
        const { session, updatedProfile } = await saveCompletedSession(
          user.uid,
          profile,
          {
            languageCode: payload.languageCode,
            languageName: payload.languageName,
            cefrLevel: payload.cefrLevel,
            scenarioId: payload.scenarioId,
            scenarioTitle: payload.scenarioTitle,
            partnerName: payload.partnerName,
            mode: payload.mode,
            durationSeconds: payload.durationSeconds,
            turnCount: payload.turnCount,
            summaryHeadline: payload.summary.headline,
            strengths: payload.summary.strengths,
            focusAreas: payload.summary.focusAreas,
            nextStep: payload.summary.nextStep,
            transcriptPreview: payload.transcriptPreview,
          }
        );
        setSessions((prev) => [session, ...prev]);
        setProfile(updatedProfile);
        return true;
      } catch (err) {
        console.error(err);
        showToast("Could not save session to cloud history.");
        return false;
      }
    }

    // Guest local session log
    const guestSession: PracticeSessionRecord = {
      id: `local_sess_${Date.now()}`,
      ownerId: "guest",
      languageCode: payload.languageCode,
      languageName: payload.languageName,
      cefrLevel: payload.cefrLevel,
      scenarioId: payload.scenarioId,
      scenarioTitle: payload.scenarioTitle,
      partnerName: payload.partnerName,
      mode: payload.mode,
      durationSeconds: payload.durationSeconds,
      turnCount: payload.turnCount,
      summaryHeadline: payload.summary.headline,
      strengths: payload.summary.strengths,
      focusAreas: payload.summary.focusAreas,
      nextStep: payload.summary.nextStep,
      transcriptPreview: payload.transcriptPreview,
      status: "completed",
      createdAtMs: Date.now(),
    };
    setSessions((prev) => [guestSession, ...prev]);
    return false;
  };

  const handleDeleteSession = async (sessionId: string) => {
    setSessions((prev) => prev.filter((s) => s.id !== sessionId));
    if (user && !sessionId.startsWith("local_sess_")) {
      try {
        await deleteUserSession(user.uid, sessionId);
        showToast("Session deleted.");
      } catch (err) {
        console.error(err);
        showToast("Could not delete session.");
      }
    }
  };

  const handleSelectScenario = (scenario: ScenarioDefinition) => {
    setActiveScenario(scenario);
    setActiveView("studio");
  };

  const handlePracticeAgain = (session: PracticeSessionRecord) => {
    const matched = SCENARIOS.find((s) => s.id === session.scenarioId);
    if (matched) {
      setActiveScenario(matched);
    } else {
      setActiveScenario({
        id: session.scenarioId,
        title: session.scenarioTitle,
        category: "Replay",
        partnerRole: `a friendly native ${session.languageName} speaker`,
        recommendedLevel: session.cefrLevel,
        estimatedMinutes: 8,
        context: `Practice "${session.scenarioTitle}" again in ${session.languageName}.`,
        goals: [
          "Apply the focus areas from your last debrief",
          "Keep the conversation flowing naturally",
          "Try one new idiomatic expression",
        ],
        voiceName: "Zephyr",
      });
    }
    setLanguageCode(session.languageCode);
    setCefrLevel(session.cefrLevel);
    setActiveView("studio");
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-slate-900 flex flex-col">
      <Header
        activeView={activeView}
        onNavigate={setActiveView}
        user={user}
        authReady={authReady}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
      />

      <main className="flex-1">
        {activeView === "studio" && (
          <ConversationStudio
            user={user}
            languageCode={languageCode}
            cefrLevel={cefrLevel}
            scenario={activeScenario}
            savedTermSet={savedTermSet}
            onChangeLanguage={handleChangeLanguage}
            onChangeCefr={handleChangeCefr}
            onOpenScenarios={() => setActiveView("scenarios")}
            onSaveVocabulary={handleSaveVocabulary}
            onCompleteSession={handleCompleteSession}
            onSignIn={handleSignIn}
            onNotify={showToast}
          />
        )}

        {activeView === "foundations" && (
          <FoundationsView
            activeLanguageCode={languageCode}
            savedTermSet={savedTermSet}
            onSaveVocabulary={handleSaveVocabulary}
            onPracticeInStudio={(code) => {
              handleChangeLanguage(code);
              setActiveView("studio");
            }}
            onNotify={showToast}
          />
        )}

        {activeView === "scenarios" && (
          <ScenariosView
            activeScenarioId={activeScenario.id}
            onSelectScenario={handleSelectScenario}
          />
        )}

        {activeView === "vocabulary" && (
          <VocabularyView
            user={user}
            items={vocabulary}
            defaultLanguage={languageCode}
            isLoading={isLoadingData}
            onAddWord={handleSaveVocabulary}
            onReviewWord={handleReviewVocabulary}
            onDeleteWord={handleDeleteVocabulary}
            onSignIn={handleSignIn}
            onNotify={showToast}
          />
        )}

        {activeView === "history" && (
          <HistoryView
            user={user}
            profile={profile}
            sessions={sessions}
            vocabularyCount={vocabulary.length}
            isLoading={isLoadingData}
            onPracticeAgain={handlePracticeAgain}
            onDeleteSession={handleDeleteSession}
            onSignIn={handleSignIn}
          />
        )}
      </main>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 px-4 py-2.5 bg-slate-900 text-white text-sm font-medium rounded-lg shadow-md"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}
