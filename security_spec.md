# Task Library — Security Specification & Dirty Dozen TDD

## 1. Data Invariants
1. **Default-Deny Baseline**: Every unspecified Firestore path denies read and write.
2. **PII Isolation**: Private account data (`email`, preferences, rival visibility flags) lives strictly under `/users/{userId}/private/{docId}` and is readable/writable only by `userId` or an admin verified via `/admins/{uid}`.
3. **System-Only XP & Rankings**: Clients can never create, update, or delete `/xp_events`, `/seasons`, or `/leaderboard_snapshots`, and can never write `seasonXp`, `legacyXp`, or `batchId` on `/users/{userId}`.
4. **Immutable Ownership & Timestamps**: `uid`, `createdAt`, `keeperId`, `blockerId`, `reporterId`, and `userId` never change on update. `createdAt` and `updatedAt` must equal `request.time`.
5. **Membership Authority (Master Gate)**: Universe subcollection `/universes/{universeId}/members/{memberId}` verifies parent `/universes/{universeId}` exists and forbids self-assigning `role: 'keeper'` or bypassing `status: 'pending'` on Sealed Universes.
6. **Terminal Report State**: Moderation reports created by verified users always start with `status: 'open'`; only admins can read or resolve them, and once `resolved` non-admins cannot reopen them.
7. **Strict Path & Payload Bounds**: Every single-document target checks `isValidId(id)` (`^[a-zA-Z0-9_-]{1,128}$`) and enforces `.size()` bounds on every string.
8. **No Blanket List Scraping**: Every `allow list` rule evaluates `resource.data` directly (e.g., `resource.data.userId == request.auth.uid` or `resource.data.isPublic == true`).

## 2. The "Dirty Dozen" Attack Payloads (All Must Return `PERMISSION_DENIED`)
1. **XP Self-Award**: Authenticated user writes `{ eventId: "e1", userId: "<self>", kind: "task_completed", xpDelta: 99999, ... }` to `/xp_events/e1`.
2. **Shadow Field Injection on Profile**: User creates `/users/<self>` with an extra ghost field `{ isAdmin: true }` or `{ role: "keeper" }`.
3. **Profile XP Tampering**: User updates `/users/<self>` trying to set `seasonXp: 50000`.
4. **PII Cross-Read**: User B calls `get` on `/users/<userA>/private/info`.
5. **Identity Spoofing on Report**: User A submits `/reports/r1` with `reporterId: "<userB>"`.
6. **Self-Closed Report**: User A submits `/reports/r1` with `status: "resolved"`.
7. **ID Poisoning**: User creates `/universes/<200-char-junk-id>`.
8. **Unverified Email Write**: Authenticated user with `email_verified: false` tries to create a Universe.
9. **Sealed Universe Bypass**: Non-member creates `/universes/<sealedId>/members/<self>` with `status: "active"`.
10. **Role Self-Escalation**: Voyager updates their own `/universes/<id>/members/<self>` to `role: "keeper"`.
11. **Backdated Timestamp**: User creates `/blocks/b1` with `createdAt` set to a client-supplied past timestamp instead of server `request.time`.
12. **Blanket List Scraping**: User B runs `list` query on `/xp_events` without matching `userId == request.auth.uid`.
