export type ShelfAccent = 'amber' | 'emerald' | 'indigo' | 'rose' | 'teal' | 'slate';

export type VoicePreset = 'kore' | 'zephyr' | 'velvet';

export type MusicTrackId =
  | 'gymnopedie-1'
  | 'ambiment'
  | 'deliberate-thought'
  | 'floating-cities'
  | 'midnight-tale'
  | 'relaxing-piano'
  | 'meditation-impromptu-01'
  | 'morning-stroll'
  | 'with-the-sea'
  | 'almost-bliss'
  | 'porch-swing'
  | 'fluidscape'
  | 'clean-soul'
  | 'deep-relaxation'
  | 'ethereal-relaxation'
  | 'meditation-impromptu-02';

export type MusicCategory = 'All' | 'Deep Work' | 'Calm' | 'Nature' | 'Lo-fi' | 'Sleep';

export type FocusDurationMinutes = number;

export type TaskRecurrence = 'once' | 'daily' | 'weekly' | 'weekdays' | 'custom';

export type TaskPriority = 'core' | 'normal';

export type TaskPhase = 'days_1_30' | 'days_31_60' | 'days_61_90';

export type PlannerViewMode = 'board' | 'weekly' | 'monthly' | 'ninety';

export type TimetableViewMode = 'weekly' | 'monthly' | 'ninety';

export interface PinnedGoal {
  id: string;
  title: string;
  time: string; // 24-hour "HH:MM"
  durationMinutes: number;
  goalTag?: string;
  recurrence: TaskRecurrence;
  customWeekdays?: number[]; // 0=Sun .. 6=Sat
  phase: TaskPhase;
  pinned: boolean; // true = active on Timetable & auto-embedded daily
  completedDates: string[]; // Single source of truth ISO "YYYY-MM-DD"
  createdDateIso: string;
}

export interface CompanionMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: number;
  appliedActions?: string[];
}

export interface RoyaltyFreeTrack {
  id: MusicTrackId;
  title: string;
  artist: string;
  moodTag: string;
  category: Exclude<MusicCategory, 'All'>;
  license: string;
  streamUrl: string;
}

export interface TaskShelf {
  id: string;
  name: string;
  timeWindow: string;
  accent: ShelfAccent;
  collapsed: boolean;
  isSystemPinned?: boolean;
}

export interface TaskItem {
  id: string;
  time: string; // 24-hour "HH:MM"
  title: string;
  shelfId: string;
  completed: boolean; // Always derived from completedDates for activeDateIso
  completedDates?: string[]; // Single source of truth: ISO "YYYY-MM-DD"
  pinnedGoalId?: string; // Links auto-projected Pinned Routine shelf items to canonical PinnedGoal
  category?: string;
  recurrence?: TaskRecurrence;
  customWeekdays?: number[]; // 0=Sun .. 6=Sat (used when recurrence === 'custom')
  priority?: TaskPriority;
  estimatedMinutes?: number;
  timeBlock?: string; // e.g. "06:30–07:30"
  phase?: TaskPhase;
  scheduledDateIso?: string; // For one-off ('once') tasks
  notes?: string;
}

export interface ArchivedTaskSnapshot {
  id: string;
  time: string;
  title: string;
  shelfName: string;
  accent: ShelfAccent;
  completed: boolean;
}

export interface ArchivedShelfBreakdown {
  shelfId: string;
  shelfName: string;
  accent: ShelfAccent;
  total: number;
  completed: number;
}

export interface DailyHistoryRecord {
  dateIso: string; // "YYYY-MM-DD"
  totalTasks: number;
  completedTasks: number;
  pendingTasks: number;
  completionRate: number; // 0-100
  productivityScore: number; // 0-100
  focusMinutes: number;
  shelfBreakdown: ArchivedShelfBreakdown[];
  tasks: ArchivedTaskSnapshot[];
}

export type NotificationMode = 'normal' | 'rapid';

export type SoundPackId = 'wood' | 'soft' | 'crisp' | 'retro';

export type AvatarAccent = 'slate' | 'walnut' | 'emerald' | 'brass' | 'coral';

export type ThemeMode = 'light' | 'dark';

export type DarkGlowIntensity = 'subtle' | 'vivid';

export type SaturnStyle = 'buddy' | 'mentor';

export type BestFocusTime = 'morning' | 'afternoon' | 'night';

export interface SaturnMemoryNote {
  id: string;
  text: string;
  updatedAt: number;
}

export interface SaturnMemory {
  enabled: boolean;
  whyItMatters?: string;
  bestFocusTime?: BestFocusTime | '';
  motivators?: string;
  distractions?: string;
  notes?: SaturnMemoryNote[];
}

export interface WorkSchedule {
  enabled: boolean;
  label: string; // e.g. "College", "School", "Office"
  startTime: string; // 24-hour "HH:MM"
  endTime: string; // 24-hour "HH:MM"
  commuteBufferMinutes: number; // 0..120 before start & after end
  windDownTime: string; // 24-hour "HH:MM", evening cutoff for scheduling tasks
  activeWeekdays: number[]; // 0=Sun .. 6=Sat
}

export interface UserProfile {
  name: string;
  mainGoal: string;
  motto?: string;
  avatarAccent: AvatarAccent;
  dailyFocusTargetMinutes: number;
  onboardingCompleted: boolean;
  tutorialDismissed?: boolean;
  createdAt: string; // ISO "YYYY-MM-DD"
  workSchedule?: WorkSchedule;
  whyItMatters?: string;
  bestFocusTime?: BestFocusTime | '';
  saturnMemory?: SaturnMemory;
  libraryId?: string;
  bio?: string;
  winningMomentImage?: string;
  winningMomentCaption?: string;
  pinHash?: string;
  pinSalt?: string;
}

export type SaturnAvatarVariant = 'classic' | 'astro' | 'scholar' | 'cozy';

export type AmbientSoundId = 'off' | 'rain' | 'fireplace' | 'night' | 'library' | 'orbit';

export interface AssistantPreferences {
  soundEnabled: boolean;
  soundPack?: SoundPackId;
  notificationsEnabled: boolean;
  notificationMode?: NotificationMode;
  voicePreset: VoicePreset;
  selectedTrackId: MusicTrackId;
  focusMinutes: FocusDurationMinutes;
  liteEffects?: boolean;
  plannerViewMode?: PlannerViewMode;
  timetableViewMode?: TimetableViewMode;
  sprintStartDateIso?: string;
  themeMode?: ThemeMode;
  darkGlowIntensity?: DarkGlowIntensity;
  saturnStyle?: SaturnStyle;
  saturnAvatar?: SaturnAvatarVariant;
  ambientSound?: AmbientSoundId;
  ambientVolume?: number;
  quietModeDuringFocus?: boolean;
  morningNoteEnabled?: boolean;
  eveningNoteEnabled?: boolean;
  lastMorningNoteDateIso?: string;
  lastEveningNoteDateIso?: string;
  dismissedMorningNoteDateIso?: string;
  dismissedEveningNoteDateIso?: string;
}

export type PlannerWindowTab = 'shelves' | 'planner';

export type AppTab = 'shelves' | 'timetable' | 'focus' | 'universes' | 'assistant' | 'profile';

export type ProfileSubTab = 'stats' | 'moments' | 'identity' | 'preferences';

export interface RoutineTemplateTask {
  offsetMinutes: number;
  title: string;
  note?: string;
  estimatedMinutes?: number;
  priority?: TaskPriority;
  recurrence?: TaskRecurrence;
  phase?: TaskPhase;
}

export interface RoutineTemplateShelf {
  title: string;
  accent: ShelfAccent;
  timeWindow?: string;
  tasks: RoutineTemplateTask[];
}

export interface RoutineTemplate {
  id: string;
  name: string;
  description: string;
  accent: ShelfAccent;
  builtIn: boolean;
  estimatedMinutes: number;
  shelves: RoutineTemplateShelf[];
}

export interface TimeGap {
  startMinutes: number;
  endMinutes: number;
  durationMinutes: number;
  startTime24: string;
  endTime24: string;
  label: string;
}

export interface ScheduleIssue {
  taskId: string;
  title: string;
  shelfId: string;
  shelfName: string;
  kind: 'overdue' | 'overlap' | 'tight' | 'busy';
  currentTime: string;
  suggestedTime: string;
  reason: string;
}

export interface BlueprintTaskItem {
  id: string;
  selected: boolean;
  action: 'create' | 'reschedule';
  existingTaskId?: string;
  title: string;
  time: string;
  originalTime?: string;
  note?: string;
  reason?: string;
  estimatedMinutes?: number;
  priority?: TaskPriority;
  recurrence?: TaskRecurrence;
  recommendedTimeBlock?: string;
  phase?: TaskPhase;
  badge?: 'New' | 'Shifted' | 'Gap Fit';
  placement?: 'primary' | 'secondary';
}

export interface BlueprintShelfItem {
  id: string;
  title: string;
  accent: ShelfAccent;
  timeWindow?: string;
  action: 'create' | 'merge' | 'reschedule';
  existingShelfId?: string;
  selected: boolean;
  tasks: BlueprintTaskItem[];
}

export interface BlueprintPhaseMeta {
  name: string;
  weekRange: string;
  phaseKey: TaskPhase;
}

export interface PlanBlueprint {
  id: string;
  source: 'goal' | 'template' | 'gap_fill' | 'conflict_fix';
  title: string;
  summary: string;
  horizon?: string;
  suggestedShelf?: string;
  overpackedWarning?: string;
  phases?: BlueprintPhaseMeta[];
  shelves: BlueprintShelfItem[];
  createdAt: number;
  offlineFallback?: boolean;
}

export interface PersistedAssistantState {
  activeDateIso: string; // "YYYY-MM-DD"
  todayFocusMinutes: number;
  shelves: TaskShelf[];
  tasks: TaskItem[];
  pinnedGoals?: PinnedGoal[];
  companionMessages?: CompanionMessage[];
  history: DailyHistoryRecord[];
  customTemplates?: RoutineTemplate[];
  weeklyReviewNotes?: Record<string, string>; // key e.g. "sprint-2026-12-21-w1"
  userProfile?: UserProfile;
  preferences: AssistantPreferences;
}

export type CountdownState = 'done' | 'due' | 'imminent' | 'soon' | 'upcoming' | 'overdue';

export interface CountdownDisplay {
  label: string;
  state: CountdownState;
}

export interface ToastNotice {
  id: string;
  title: string;
  detail: string;
  tone: 'indigo' | 'amber' | 'emerald';
  actionLabel?: string;
  onAction?: () => void;
}
