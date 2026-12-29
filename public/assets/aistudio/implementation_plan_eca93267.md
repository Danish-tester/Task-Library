# User Profile, Smart Onboarding, Future-Date Guard & Weighted Stats

Upgrade **The Library (DayFlow Assistant)** by moving all settings and permissions into a dedicated **User Profile panel**, adding a true first-launch **Name & Goal Welcome flow** paired with an **interactive checklist tutorial**, introducing **task delete controls**, **4 selectable sound effect packs**, a **friendly future-date block popup** on Timetable cubes, and a **70% Primary / 30% Secondary weighted Statistics scoring system** — all while preserving the warm Library visual theme.

## User Review & Critical Decisions

> [!IMPORTANT]
> All four product decisions below were confirmed in Phase 1 and override any conflicting defaults.

- **Future-Date Cube Guard**: Tapping tomorrow or any future date cube opens a **friendly popup that blocks early ticking**, keeping streaks and consistency honest until that day arrives.
- **Sound Effect Variants**: **4 selectable sound packs** (`Wood`, `Soft`, `Crisp`, `Retro`) inside the Profile panel with live preview buttons and a master SFX toggle.
- **Statistics Marking Formula**: **Weighted `70% Primary Timetable` + `30% Secondary Shelves`** score (automatically re-normalizing to `100%` of the active side when either side has nothing scheduled, so a clean Secondary list never unfairly lowers your score).
- **Tutorial Experience**: **Interactive checklist cards with quick tips** shown after entering your name and main goal, walking cleanly through: *Shelves & Tasks → Add Button → Timetable / Board → Assistant → Stats*.
- **Profile Entry Point (Recommended Default)**: A compact **avatar initials button in the top-right header** beside the progress ring. It stays reachable from both Shelves and Timetable without crowding the 4-button bottom dock.

---

## 1. Overview & Core Concept

- **What It Does**: Gives every user a personal identity (name, main goal, avatar tint, daily target), centralizes all app settings and permissions inside one calm Profile drawer, guides genuine first-time visitors smoothly through the app, protects Timetable integrity against accidental future ticks, lets users cleanly delete any task directly from the shelf, adds tactile audio variety, and upgrades Statistics into a clear, intention-driven progress ledger.
- **Target Persona**: Daily habit builders and focused students/creators who want a calm, honest, personalized routine board that remembers who they are and what they are working toward.
- **Key Value**: Removes clutter from the main Shelves view, makes first launch warm and unmistakable, prevents accidental future check-offs, and ties every metric directly to what matters most (70% pinned Primary habits, 30% supporting Secondary tasks).

---

## 2. User Experience & Visual Design

### Key User Flows

1. **First-Launch Detection & Welcome Flow**
   - On launch, the app checks saved local data for a completed profile (`profile.name` present and `onboardingCompleted` saved).
   - **Saved profile present** → opens straight onto **Shelves** with a subtle personalized greeting (`Good morning, <Name>` or goal caption).
   - **No saved profile / cleared data** → opens the warm full-screen **Welcome Screen** asking for:
     - **Your Name** (required, clean inline validation)
     - **Your Main Goal** (required, e.g., *"Finish Physics fair & build AI habit"*)
     - Optional checkbox: *"Pin this goal to my Timetable too"* (checked by default so users see immediate value on Day 1).
   - Submitting saves the profile immediately and opens the **Interactive Checklist Tutorial** — 5 tappable step cards (*01. Shelves & Tasks*, *02. Add Button*, *03. Timetable / Board*, *04. Assistant*, *05. Stats*) with concise plain-English explanations, one quick tip per card, a **Try / Peek** button that lets you view that part, a manual check-off toggle, and **Skip / Finish**.

2. **Top-Right Profile & Settings Panel**
   - Replaces the old *Alerts & Settings* collapsible box previously sitting below the bookcase, leaving Shelves clean and focused.
   - Displays avatar initials badge, user name, main goal, and compact **All-Time Weighted Score & Active Streak** summary line.
   - Organized into clean sections separated by subtle hairline dividers (no nested card sandwiches):
     - **Identity & Goal**: Edit Name, Main Goal, Avatar Accent (`Slate`, `Walnut`, `Emerald`, `Brass`, `Coral`), and optional **Daily Focus Target** (`15–120m` slider/stepper).
     - **Notifications & Permissions**: Clear live permission status (`Allowed`, `Not Set`, `Blocked`), one-tap **Enable / Test Notification** button with friendly in-app feedback, plus **Normal (`5m & On time`) vs Rapid (`5m · 3m · 2m · 1m · On time`)** alert mode switcher.
     - **Sound Effects**: Master SFX toggle + 4-way **Sound Pack selector** (`Wood`, `Soft`, `Crisp`, `Retro`) with an instant **Play Preview** button so users hear each pack right away.
     - **Preferences & Data**: `Lite Effects` toggle, **Replay Checklist Tutorial**, **Android App SDK**, **Export Backup (JSON)**, and **Reset App Data** (2-step inline confirm — resetting clears profile data so next launch naturally runs the Welcome flow again).

3. **Task Delete Buttons on Shelves**
   - Each book card gains a clean, compact delete icon trigger (accessible on hover on desktop and clearly reachable on mobile without shrinking the tap-to-complete book face).
   - Tapping delete reveals a lightweight inline 2-tap confirm (`Confirm` / `Cancel`) so stray taps never destroy tasks.
   - Deleting a **Secondary task** removes it from the shelf immediately with an **Undo** toast; deleting a **Primary `Pinned Routine` book** unpins/removes the linked goal from both the shelf and Timetable with an **Undo** toast.

4. **Future-Date Guard Popup on Timetable**
   - In **Week**, **Month**, and **90-Day** views, tomorrow and future dates remain visually muted/outlined and still respond to taps.
   - Tapping any future cell opens a warm, centered **Not Today Yet** dialog showing the goal title, the tapped future date, how many days remain until it arrives, and a single clear **`Got it`** button (plus subtle explanation that waiting protects streak honesty).

5. **Upgraded Weighted Statistics (70% Primary / 30% Secondary)**
   - **Hero Score Ring** displays the **Weighted Overall Score (`0–100`)** alongside a plain-English **Momentum Tier** (`Starting Out`, `Building`, `Steady`, `Strong`, `Locked In`) and the user's **Main Goal** banner line.
   - **70 / 30 Breakdown Strip** shows exact visual contributions side-by-side:
     - *Primary Timetable (`70%` weight)*: adherence %, active/best streak, cubes ticked.
     - *Secondary Shelves (`30%` weight)*: today's completed/total ratio, open task count.
   - **Horizon Switcher (`7D | 30D | 90D`)** smoothly recalculates the weighted score, Primary breakdown, and per-goal **14-day mini cube rows**.
   - **Clear Empty/Partial Handling**: If no Secondary tasks exist yet (or no Primary goals), the active side gracefully scales to `100%` weight and states it transparently right under the score.
   - **Past Days History** archive stays below with expandable day snapshots and delete controls.

### Visual Identity & Theme

- **Aesthetic Direction**: Strictly preserves **The Library** warm coastal-paper editorial stationery aesthetic — airy sunlit parchment canvas, espresso walnut ink, coastal slate-blue secondary actions, emerald completion cubes, coral overdue cues, and brushed champagne brass accents for Primary pinned items.
- **Color Tokens**: Existing CSS palette unchanged (`#FBF7F0 → #E5D6BF`, `#382519` / `#4A3728`, `#3C7DA1` / `#DCEBF3`, `#8E6747`, `#3F8F63`, `#C4553E`).
- **Typography**: Keeps existing pairing (`Cormorant Garamond` display headings, `Parisienne` subtle script accent, `DM Sans` body & controls, `JetBrains Mono` with `tabular-nums` for clocks, dates, percentages, and cube headers).
- **Anti-Clutter & Ergonomics**:
  - Unboxed inline metadata separated by `·` rather than pill badge clusters.
  - All touch targets `≥ 44px` on mobile, single-line labels on buttons and tabs, hairline dividers instead of nested cards.
  - Routine transitions `≤ 200ms` using `transform` and `opacity` only; respects `Lite Effects` and `prefers-reduced-motion`.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1 — Profile Placement (Top-Right Header Button)**
  - *Chosen Approach*: Compact circular avatar-initials button positioned top-right next to the daily progress ring, opening a clean slide-over Profile & Settings sheet.
  - *Why*: Keeps the existing 4-button bottom dock (`Planner | Stats | Assistant | Add`) crisp and symmetrical, makes settings accessible from both Shelves and Timetable, and declutters the bottom of the bookcase.
  - *Alternatives Considered*: Adding a 5th bottom dock button (crowded on 390px phones) or leaving a settings drawer below the bookcase (user asked to shift it into a dedicated profile).

- **Decision 2 — First-Launch Detection Algorithm**
  - *Chosen Approach*: Gate onboarding on actual saved profile presence (`userProfile.name` non-empty and `onboardingCompleted === true`) inside persistent state, rather than a disconnected standalone flag.
  - *Why*: Guarantees fresh users and users who reset/clear data always see the Welcome Name + Goal screen and checklist tutorial, while returning users with saved data skip straight to Shelves.

- **Decision 3 — Sound Synthesis Packs (Zero External Audio Dependencies)**
  - *Chosen Approach*: Extend the existing Web Audio synthesizer to branch cleanly across 4 distinct acoustic profiles (`Wood`: warm resonant marimba/latch tones; `Soft`: mellow low-pass sine chimes; `Crisp`: bright short bell ticks; `Retro`: clean playful 8-bit square/triangle arpeggios).
  - *Why*: Instant zero-latency playback offline and on Android, zero broken CDN links, and seamless music ducking.

- **Decision 4 — Companion Personalization**
  - *Chosen Approach*: Feed the user's saved `name` and `mainGoal` into the existing Companion context snapshot, quick greeting, and local fallback replies so the friend-like Assistant actually knows who it's talking to and what they care about.

---

## 4. Technical Architecture & Data Strategy

```text
┌──────────────────────────────────────────────────────────────────────┐
│                      Browser localStorage Store                      │
│  userProfile { name, mainGoal, avatarAccent, dailyFocusTarget, ... } │
│  preferences { soundEnabled, soundPack, notificationMode, ... }      │
│  pinnedGoals[]   ·   shelves[]   ·   tasks[]   ·   history[]         │
└───────────────────────────────┬──────────────────────────────────────┘
                                │
             ┌──────────────────┴──────────────────┐
             ▼                                     ▼
┌──────────────────────────┐         ┌──────────────────────────┐
│  Pure Logic & Scoring    │         │   Web Audio SFX Engine   │
│  • First-launch detector │         │   • Wood / Soft / Crisp  │
│  • Future-date checker   │         │     / Retro synth packs  │
│  • Weighted 70/30 Stats  │         │   • Music ducking &      │
│  • Pinned Routine sync   │         │     live pack preview    │
└────────────┬─────────────┘         └────────────┬─────────────┘
             │                                    │
             ▼                                    ▼
┌──────────────────────────────────────────────────────────────────────┐
│                           App State Root                             │
│  • Welcome & Onboarding gate (Name + Goal -> Optional Pin)           │
│  • Interactive Checklist Tutorial (5 tappable steps + quick tips)    │
│  • Undo stack for blueprint embeds AND task deletions                │
│  • Future-Date Blocked Popup state                                   │
│  • Companion Context (+ user name & main goal -> /api/assistant/chat)│
└──────┬───────────────┬──────────────┬───────────────┬────────────────┘
       ▼               ▼              ▼               ▼
┌─────────────┐ ┌─────────────┐ ┌───────────┐ ┌────────────────────┐
│  Shelves    │ │  Timetable  │ │  Profile  │ │  Weighted Stats    │
│  • Header   │ │  • Week     │ │  • Name   │ │  • 70% Primary /   │
│    avatar   │ │  • Month    │ │  • Goal   │ │    30% Secondary   │
│  • Books +  │ │  • 90-Day   │ │  • Alerts │ │  • Momentum Tier   │
│    2-tap    │ │  • Future   │ │  • SFX    │ │  • 14-day cubes    │
│    delete   │ │    guard    │ │    packs  │ │  • Archive history │
│  • No inline│ │    popup    │ │  • Backup │ │                    │
│    settings │ │             │ │  • Reset  │ │                    │
└─────────────┘ └─────────────┘ └───────────┘ └────────────────────┘
```

### Data Model Additions
- **User Profile** (`userProfile` on persisted state): `name`, `mainGoal`, `avatarAccent`, `dailyFocusTargetMinutes`, `onboardingCompleted`, `tutorialDismissed`, `createdAt`.
- **Sound Pack Preference** (`preferences.soundPack`): `'wood' | 'soft' | 'crisp' | 'retro'`.
- **Weighted Score Output** (computed pure function): `overallScore`, `primaryPct`, `secondaryPct`, `primaryWeightApplied`, `secondaryWeightApplied`, `tierLabel`, `tierHint`.

### Interactive Component & State Mapping
- **Welcome Screen → Profile & Pinned Goal**: Validated form saves `userProfile`, optionally adds `mainGoal` as a daily `PinnedGoal` synced into `Pinned Routine`, and advances straight into the Checklist Tutorial.
- **Checklist Tutorial → Live App Navigation**: Each card tracks its checked state locally during the tour, provides a quick button to jump directly to the relevant area (*Shelves*, *Add sheet*, *Timetable*, *Assistant*, *Stats*), and marks onboarding complete on finish/skip.
- **Task Book Delete → Undoable State Update**: Secondary deletion removes the task immediately; Primary `Pinned Routine` deletion unpins/removes the canonical `PinnedGoal` and re-syncs the shelf; both store a snapshot so the Undo toast restores everything cleanly.
- **Timetable Cube Click → Date Guard**: Before toggling any cell in `Week`, `Month`, or `90-Day` views, compare the clicked date (or sprint week start date) against `activeDateIso`. If strictly in the future, prevent mutation, play a gentle muted feedback tone, and open the friendly **Not Today Yet** popup.
- **Profile Panel → Immediate Persistence & Live Effects**: Every edit (name, goal, avatar tint, daily target, notification mode, permission request, sound pack + preview, lite effects) updates persisted state instantly. JSON Export triggers a clean client-side download; Reset Data wipes saved state and re-triggers the Welcome screen cleanly.

### Key Verification Checks
- Fresh empty storage shows Welcome screen asking Name + Main Goal; reloading after completing skips directly to Shelves with personalized greeting.
- Checklist tutorial steps cleanly through all 5 requested parts in order and supports jumping/checking/skipping.
- Deleting a Secondary task or Primary `Pinned Routine` book works with 2-tap safety and restores via Undo toast.
- Tapping tomorrow or any future cube in Week/Month/90-Day opens the friendly block popup and leaves data untouched.
- Switching between `Wood`, `Soft`, `Crisp`, and `Retro` persists across reloads and plays distinct audio cues.
- Weighted `70/30` Statistics score updates accurately as Primary and Secondary items are completed, with zero console errors or horizontal overflow on desktop and mobile.
