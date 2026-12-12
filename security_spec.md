# Parlo Firestore Security Specification

## 1. Data Invariants
1. **Strict Ownership & PII Isolation**: Every user profile (`/users/{userId}`), practice session (`/users/{userId}/sessions/{sessionId}`), and vocabulary card (`/users/{userId}/vocabulary/{vocabId}`) belongs exclusively to `userId == request.auth.uid`. Blanket collection listing of `/users` is denied.
2. **Master Gate**: Subcollection writes (`sessions`, `vocabulary`) require that the parent `/users/{userId}` document exists.
3. **Verified Identity**: All writes require `request.auth != null && request.auth.token.email_verified == true`.
4. **Terminal State Locking**: Completed `PracticeSession` documents (`status == 'completed'`) cannot be modified after creation.
5. **Temporal & Structural Integrity**: All `createdAt` and `updatedAt` timestamps must match `request.time`. All string fields have explicit `.size()` ceilings and bounded arrays.

## 2. The Dirty Dozen Adversarial Payloads
1. **Cross-User Profile Read**: Authenticated User B attempts `get(/users/userA)` -> DENIED.
2. **Shadow Field Injection on Profile Create**: User A includes `"isAdmin": true` in `/users/userA` create payload -> DENIED by `hasOnly`.
3. **Unverified Email Write**: User with `email_verified: false` attempts to create `/users/userA` -> DENIED.
4. **Identity Spoofing on Session Create**: User A writes `ownerId: "userB"` inside `/users/userA/sessions/s1` -> DENIED.
5. **Orphaned Session Write**: User A attempts to create `/users/userA/sessions/s1` before `/users/userA` exists -> DENIED by Master Gate `exists()`.
6. **ID Poisoning**: User A writes document with 300-character ID or invalid characters `../admin` -> DENIED by `isValidId()`.
7. **Timestamp Forgery**: User A supplies a past client timestamp for `createdAt` instead of `request.time` -> DENIED.
8. **Terminal State Mutation**: User A attempts to update a completed session `/users/userA/sessions/s1` -> DENIED.
9. **Array Bombing**: User A submits 50 strings inside `strengths` or `transcriptPreview` -> DENIED by `.size()` cap.
10. **Value Poisoning on Vocab Review Update**: User A updates `mastery` to `"godmode"` or `reviewCount` to `"999"` (string) -> DENIED by `isValidVocabularyItem()`.
11. **Immutable Field Tampering**: User A attempts to change `createdAt` or `languageCode` during a vocabulary review update -> DENIED by `affectedKeys().hasOnly(...)` and immutability check.
12. **Blanket User Listing**: User A attempts `list(/users)` -> DENIED (`allow list: if false`).
