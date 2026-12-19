# Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
- **Episodes (`/episodes/{episodeId}`)**: Every episode belongs to exactly one `ownerId` matching `request.auth.uid` (`email_verified == true` required on writes). Only the owner can `get`, `list`, `create`, `update`, or `delete`. `ownerId` and `createdAt` are immutable. `yaml` is strictly bounded to `<= 65536` bytes.
- **Roadmap State (`/roadmapStates/{userId}`)**: Keyed by `userId == request.auth.uid`. `completedTaskIds` is bounded to `<= 100` entries with string element check. Only the owner can read or write.
- **Private Profile (`/users/{userId}/private/profile`)**: PII (`email`) is strictly isolated in a private sub-document readable and writable only when `userId == request.auth.uid`.
- **Global Safety Net**: Catch-all `match /{document=**} { allow read, write: if false; }` denies every unlisted path.

## 2. The "Dirty Dozen" Adversarial Payloads
1. Unauthenticated read/list of `/episodes` -> `PERMISSION_DENIED`
2. Unverified email user writing `/episodes/{id}` -> `PERMISSION_DENIED`
3. Spoofed `ownerId: "victim-uid"` on episode create -> `PERMISSION_DENIED`
4. Shadow/ghost field `isAdmin: true` injected on episode create -> `PERMISSION_DENIED`
5. Cross-user `get` or `delete` on another user's episode -> `PERMISSION_DENIED`
6. Mutating immutable `ownerId` or `createdAt` during update -> `PERMISSION_DENIED`
7. Client-forged `createdAt` or `updatedAt` not matching `request.time` -> `PERMISSION_DENIED`
8. Resource poisoning: `yaml` payload exceeding `65536` chars -> `PERMISSION_DENIED`
9. Invalid document ID containing path/junk characters or length > 128 -> `PERMISSION_DENIED`
10. Unbounded array poisoning: `completedTaskIds` with > 100 items -> `PERMISSION_DENIED`
11. Reading another user's `/users/{victim}/private/profile` -> `PERMISSION_DENIED`
12. Blanket query `getDocs(collection(db, 'episodes'))` without `where('ownerId', '==', uid)` -> `PERMISSION_DENIED`
