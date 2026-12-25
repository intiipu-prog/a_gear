# A.GEAR Security Specification (Phase 0)

## 1. Data Invariants
1. Every user workspace document and subcollection document (`/users/{userId}/...`) belongs exclusively to an authenticated, email-verified user where `request.auth.uid == userId` and `data.ownerId == request.auth.uid`.
2. Subcollection writes (`notes`, `gears`, `refs`, `options`, `shapes`, `settings`) require the parent `/users/{userId}` document to exist (Master Gate).
3. `createdAt` is strictly validated against `request.time` on creation and immutable on update; `updatedAt` is strictly validated against `request.time` on creation and update.
4. Every string field enforces explicit `.size()` bounds; every array (`heatEntries`, `compEntries`) is bounded to `<= 50` items and checked for element type safety (`[0] is map`).
5. All document IDs (`userId`, `noteId`, `gearId`, `refId`, `optionId`, `shapeId`, `settingId`) must match `^[a-zA-Z0-9_\-]+$` and be `<= 128` characters.
6. No unauthenticated access or cross-user reads/lists are permitted. `/users` collection listing is strictly denied to prevent PII enumeration.

## 2. The "Dirty Dozen" Attack Payloads (All Must Yield PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: `request.auth == null` reading `/users/u1/gears/g1`.
2. **Unverified Email Spoof**: `request.auth.uid == 'u1'`, `email_verified == false` writing `/users/u1`.
3. **Cross-User Read**: User `u2` reading `/users/u1/settings/main`.
4. **Cross-User List Scraping**: User `u2` listing `/users/u1/gears` or listing `/users`.
5. **Identity Spoofing on Create**: User `u1` creating `/users/u1/notes/n1` with `ownerId: 'u2'`.
6. **Shadow Ghost Field Injection**: User `u1` creating `/users/u1/notes/n1` with extra field `isAdmin: true`.
7. **Update-Gap Partial Poisoning**: User `u1` updating `/users/u1/gears/g1` with `ownerId: 'u2'` or `createdAt: request.time`.
8. **Invalid ID Poisoning**: User `u1` creating `/users/u1/notes/bad$id..!` or 200-char ID.
9. **Denial-of-Wallet Oversized String**: User `u1` creating a `NoteItem` with 50,000-char `content`.
10. **Unbounded Array Injection**: User `u1` writing `heatEntries` with 100 entries (`> 50`) or invalid primitive `[123]` instead of map.
11. **Client Timestamp Forgery**: User `u1` creating a document with hardcoded past timestamp instead of `request.time`.
12. **Orphan Subcollection Write**: User `u1` writing `/users/u1/gears/g1` before `/users/u1` exists.
