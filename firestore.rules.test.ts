/**
 * Security test specification for Parlo Firestore Rules.
 * Verifies the Dirty Dozen adversarial payloads against firestore.rules.
 */

export interface AdversarialCase {
  id: string;
  name: string;
  operation: "get" | "list" | "create" | "update" | "delete";
  path: string;
  auth: { uid: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: "PERMISSION_DENIED";
}

export const DIRTY_DOZEN_CASES: AdversarialCase[] = [
  {
    id: "DD-01",
    name: "Cross-User Profile Read",
    operation: "get",
    path: "/users/userA",
    auth: { uid: "userB", email_verified: true },
    expected: "PERMISSION_DENIED",
  },
  {
    id: "DD-02",
    name: "Shadow Field Injection on Profile Create",
    operation: "create",
    path: "/users/userA",
    auth: { uid: "userA", email_verified: true },
    payload: {
      uid: "userA",
      displayName: "Alex",
      preferredLanguage: "es",
      nativeLanguage: "English",
      cefrLevel: "B1",
      totalSessions: 0,
      totalMinutes: 0,
      currentStreak: 0,
      lastPracticeDate: "",
      isAdmin: true,
    },
    expected: "PERMISSION_DENIED",
  },
  {
    id: "DD-03",
    name: "Unverified Email Write",
    operation: "create",
    path: "/users/userA",
    auth: { uid: "userA", email_verified: false },
    payload: { uid: "userA", displayName: "Alex" },
    expected: "PERMISSION_DENIED",
  },
  {
    id: "DD-04",
    name: "Identity Spoofing on Session Create",
    operation: "create",
    path: "/users/userA/sessions/sess_1",
    auth: { uid: "userA", email_verified: true },
    payload: { ownerId: "userB", status: "completed" },
    expected: "PERMISSION_DENIED",
  },
  {
    id: "DD-05",
    name: "Orphaned Session Write without Parent Profile",
    operation: "create",
    path: "/users/userOrphan/sessions/sess_1",
    auth: { uid: "userOrphan", email_verified: true },
    payload: { ownerId: "userOrphan", status: "completed" },
    expected: "PERMISSION_DENIED",
  },
  {
    id: "DD-06",
    name: "ID Poisoning with Invalid Path Characters",
    operation: "create",
    path: "/users/userA/vocabulary/bad.id$slash",
    auth: { uid: "userA", email_verified: true },
    payload: { ownerId: "userA", term: "hola" },
    expected: "PERMISSION_DENIED",
  },
  {
    id: "DD-07",
    name: "Client Timestamp Forgery",
    operation: "create",
    path: "/users/userA/vocabulary/v1",
    auth: { uid: "userA", email_verified: true },
    payload: { ownerId: "userA", createdAt: "2020-01-01T00:00:00Z" },
    expected: "PERMISSION_DENIED",
  },
  {
    id: "DD-08",
    name: "Terminal Completed Session Mutation",
    operation: "update",
    path: "/users/userA/sessions/sess_1",
    auth: { uid: "userA", email_verified: true },
    payload: { durationSeconds: 9999 },
    expected: "PERMISSION_DENIED",
  },
  {
    id: "DD-09",
    name: "Array Bombing on Session Transcript",
    operation: "create",
    path: "/users/userA/sessions/sess_2",
    auth: { uid: "userA", email_verified: true },
    payload: { ownerId: "userA", transcriptPreview: new Array(50).fill("line") },
    expected: "PERMISSION_DENIED",
  },
  {
    id: "DD-10",
    name: "Value Poisoning on Vocabulary Review",
    operation: "update",
    path: "/users/userA/vocabulary/v1",
    auth: { uid: "userA", email_verified: true },
    payload: { mastery: "invalid_tier", reviewCount: "999" },
    expected: "PERMISSION_DENIED",
  },
  {
    id: "DD-11",
    name: "Immutable Field Mutation on Vocabulary Update",
    operation: "update",
    path: "/users/userA/vocabulary/v1",
    auth: { uid: "userA", email_verified: true },
    payload: { languageCode: "ja", mastery: "mastered" },
    expected: "PERMISSION_DENIED",
  },
  {
    id: "DD-12",
    name: "Blanket User Collection Listing",
    operation: "list",
    path: "/users",
    auth: { uid: "userA", email_verified: true },
    expected: "PERMISSION_DENIED",
  },
];
