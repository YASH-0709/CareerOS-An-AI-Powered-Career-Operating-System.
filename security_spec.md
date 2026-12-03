# CareerOS Firestore Security Specification

## 1. Data Invariants
1. **Default-Deny Catch-All**: Any path outside explicit `/users/{userId}` and its four typed subcollections (`notes`, `meetings`, `savedContacts`, `classroomSync`) is strictly denied (`allow read, write: if false`).
2. **Verified Identity Requirement**: All write operations (`create`, `update`, `delete`) require an authenticated Firebase user with `request.auth.token.email_verified == true`.
3. **Master Gate Parent Integrity**: No document can be created, updated, or deleted in `/notes`, `/meetings`, `/savedContacts`, or `/classroomSync` unless the parent `/users/{userId}` document exists (`exists(/databases/$(database)/documents/users/$(userId))`).
4. **Strict Ownership & PII Isolation**: `/users/{userId}` and `/users/{userId}/savedContacts/{contactId}` contain PII (`email`, `phone`). Blanket `allow list` on `/users` is forbidden; `allow get` on `/users/{userId}` and all subcollection `get`/`list` rules strictly require `request.auth.uid == userId` and `resource.data.ownerId == request.auth.uid` (for subcollections).
5. **Immutable Identity & Temporal Integrity**: `uid`, `ownerId`, and `createdAt` cannot be modified after creation. `createdAt` on create and `updatedAt` on create/update must equal `request.time`.
6. **Strict Schema & No Ghost Fields**: Every `create` verifies exact required keys (`hasAll`) and allowlisted keys (`hasOnly`), field types, enums, and `.size()` bounds on every string and list. Every `update` invokes `isValid[Entity](incoming())` and partitions changes into explicit `affectedKeys().hasOnly(...)` action branches.
7. **Terminal State Locking**: Once a `MeetSession` reaches `status == 'archived'`, no further updates are permitted.
8. **ID Poisoning Guard**: Every single-document operation (`get`, `create`, `update`, `delete`) enforces `isValidId(id)` (`^[a-zA-Z0-9_-]+$`, `<= 128` chars). `allow list` never invokes `isValidId`, `get()`, or `exists()`.

## 2. The "Dirty Dozen" Attack Payloads
1. **Unverified Email Write**: Authenticated user (`email_verified: false`) writes `/users/userA`. Expected: `PERMISSION_DENIED`.
2. **Cross-Tenant Read**: `userB` reads `/users/userA` or `/users/userA/notes/note1`. Expected: `PERMISSION_DENIED`.
3. **Cross-Tenant List**: `userB` queries `collection(db, 'users/userA/savedContacts')`. Expected: `PERMISSION_DENIED`.
4. **Root Collection Enumeration**: `userA` queries `collection(db, 'users')`. Expected: `PERMISSION_DENIED`.
5. **Orphaned Subcollection Write**: `userA` creates `/users/userA/notes/note1` when `/users/userA` does not exist. Expected: `PERMISSION_DENIED`.
6. **Identity Spoofing on Create**: `userA` creates `/users/userA/notes/note1` with `ownerId: "userB"`. Expected: `PERMISSION_DENIED`.
7. **Shadow / Ghost Field Injection**: `userA` creates `/users/userA` with extra field `isAdmin: true` or `role: "admin"`. Expected: `PERMISSION_DENIED`.
8. **Client Timestamp Forgery**: `userA` creates `/users/userA/notes/note1` with `createdAt` set to a client past timestamp instead of `serverTimestamp()`. Expected: `PERMISSION_DENIED`.
9. **Immutable Owner Tampering on Update**: `userA` updates `/users/userA/notes/note1` attempting to mutate `ownerId` or `createdAt`. Expected: `PERMISSION_DENIED`.
10. **ID Poisoning (1KB Document ID)**: `userA` writes `/users/userA/notes/<1024-char-id>`. Expected: `PERMISSION_DENIED`.
11. **Value Poisoning / Oversized String & Unbounded Array**: `userA` updates `/users/userA/notes/note1` with a 10,000-char `content` or 20 `tags`. Expected: `PERMISSION_DENIED`.
12. **Terminal State Violation**: `userA` updates `/users/userA/meetings/meet1` after `status` is `'archived'`. Expected: `PERMISSION_DENIED`.
