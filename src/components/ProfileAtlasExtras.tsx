import { type FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Lock,
  LockOpen,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { DailyHistoryRecord, UserProfile } from '../types/assistant';
import {
  buildChapterCardSvg,
  buildStarMapNodes,
  type StarMapNode,
} from '../utils/seasonAtlas';
import {
  createTimeCapsule,
  deleteTimeCapsule,
  fetchTimeCapsules,
  type TimeCapsuleView,
} from '../utils/atlasExtrasClient';
import { OverlaySheet } from './OverlaySheet';

interface ProfileAtlasExtrasProps {
  profile: UserProfile;
  activeDateIso: string;
  history: readonly DailyHistoryRecord[];
  todayCompletedTasks: number;
  todayFocusMinutes: number;
  seasonLabel: string;
  batchTitle: string;
  seasonXp: number;
  legacyLevel: number;
  activeStreak: number;
}

function defaultUnlockDateIso(): string {
  const dt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
  return dt.toISOString().slice(0, 10);
}

export function ProfileAtlasExtras({
  profile,
  activeDateIso,
  history,
  todayCompletedTasks,
  todayFocusMinutes,
  seasonLabel,
  batchTitle,
  seasonXp,
  legacyLevel,
  activeStreak,
}: ProfileAtlasExtrasProps) {
  const nodes = useMemo(
    () =>
      buildStarMapNodes({
        history,
        todayDateIso: activeDateIso,
        todayCompletedTasks,
        todayFocusMinutes,
      }),
    [history, activeDateIso, todayCompletedTasks, todayFocusMinutes],
  );
  const [selectedNode, setSelectedNode] = useState<StarMapNode | null>(null);
  const unlockedDaysCount = nodes.filter((n) => n.unlocked).length;

  const totalFocusMinutes =
    todayFocusMinutes + history.reduce((sum, h) => sum + (h.focusMinutes || 0), 0);
  const totalTasksCompleted =
    todayCompletedTasks + history.reduce((sum, h) => sum + (h.completedTasks || 0), 0);

  const [copiedSummary, setCopiedSummary] = useState(false);

  const chapterSvg = useMemo(
    () =>
      buildChapterCardSvg({
        name: profile.name || 'Voyager',
        libraryId: profile.libraryId,
        seasonLabel,
        batchTitle,
        seasonXp,
        legacyLevel,
        activeStreak,
        focusMinutes: totalFocusMinutes,
        tasksCompleted: totalTasksCompleted,
        generatedDateIso: activeDateIso,
      }),
    [
      profile.name,
      profile.libraryId,
      seasonLabel,
      batchTitle,
      seasonXp,
      legacyLevel,
      activeStreak,
      totalFocusMinutes,
      totalTasksCompleted,
      activeDateIso,
    ],
  );

  const handleDownloadCard = () => {
    const blob = new Blob([chapterSvg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `task-library-chapter-${activeDateIso}.svg`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleCopySummary = () => {
    const summary = `${profile.name || 'Voyager'} · ${batchTitle} (Lv ${legacyLevel}) · ${seasonXp} Season XP · ${activeStreak}d streak · ${totalFocusMinutes}m focus · ${totalTasksCompleted} tasks (${seasonLabel})`;
    if (navigator.clipboard) {
      void navigator.clipboard.writeText(summary).catch(() => {});
    }
    setCopiedSummary(true);
    window.setTimeout(() => setCopiedSummary(false), 1800);
  };

  // Time Capsules (server-sealed until unlockDateIso)
  const [capsules, setCapsules] = useState<TimeCapsuleView[]>([]);
  const [capsuleError, setCapsuleError] = useState<string | null>(null);
  const [capsuleSheetOpen, setCapsuleSheetOpen] = useState(false);
  const [capTitle, setCapTitle] = useState('');
  const [capBody, setCapBody] = useState('');
  const [capDate, setCapDate] = useState(() => defaultUnlockDateIso());
  const [capSaving, setCapSaving] = useState(false);

  const loadCapsules = useCallback(async () => {
    if (!profile.libraryId) {
      setCapsules([]);
      return;
    }
    setCapsuleError(null);
    try {
      const list = await fetchTimeCapsules();
      setCapsules(list);
    } catch (err) {
      setCapsuleError(err instanceof Error ? err.message : 'Could not load Time Capsules.');
    }
  }, [profile.libraryId]);

  useEffect(() => {
    void loadCapsules();
  }, [loadCapsules]);

  const handleCreateCapsule = async (e: FormEvent) => {
    e.preventDefault();
    setCapsuleError(null);
    setCapSaving(true);
    try {
      const created = await createTimeCapsule({
        title: capTitle.trim(),
        body: capBody.trim(),
        unlockDateIso: capDate,
      });
      setCapsules((prev) => [created, ...prev].sort((a, b) => a.unlockDateIso.localeCompare(b.unlockDateIso)));
      setCapsuleSheetOpen(false);
      setCapTitle('');
      setCapBody('');
      setCapDate(defaultUnlockDateIso());
    } catch (err) {
      setCapsuleError(err instanceof Error ? err.message : 'Could not seal Time Capsule.');
    } finally {
      setCapSaving(false);
    }
  };

  const handleDeleteCapsule = async (id: string) => {
    try {
      await deleteTimeCapsule(id);
      setCapsules((prev) => prev.filter((c) => c.capsuleId !== id));
    } catch (err) {
      setCapsuleError(err instanceof Error ? err.message : 'Could not remove capsule.');
    }
  };

  const edges = useMemo(() => {
    const pairs: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
    for (let i = 1; i < nodes.length; i++) {
      if (nodes[i].unlocked && nodes[i - 1].unlocked) {
        pairs.push({
          x1: nodes[i - 1].x,
          y1: nodes[i - 1].y,
          x2: nodes[i].x,
          y2: nodes[i].y,
        });
      }
    }
    return pairs;
  }, [nodes]);

  return (
    <div data-testid="profile-atlas-extras" className="flex flex-col gap-5">
      {/* 1. Star Map (Last 28 Real Days) */}
      <section aria-label="Star Map" className="themed-card rounded-2xl p-4 sm:p-5 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6E6050] dark:text-[#D9B568] inline-flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Star Map · Last 28 Days</span>
            </p>
            <p className="text-[12.5px] text-[#5E5144] dark:text-[#A99F92] mt-0.5">
              {unlockedDaysCount} of 28 stars lit from your real completed tasks and focus sessions.
            </p>
          </div>
          {selectedNode && (
            <span className="font-mono text-[11.5px] px-2.5 py-1 rounded-lg bg-[#EFE8DA] dark:bg-[#1E222A] text-[#1C261F] dark:text-[#FFE7A3]">
              {selectedNode.label}: {selectedNode.completedTasks} tasks · {selectedNode.focusMinutes}m
            </span>
          )}
        </div>

        <div className="rounded-2xl bg-[#10151E] border border-[#D9B568]/25 p-3">
          <svg
            viewBox="0 0 100 100"
            className="w-full h-44 sm:h-52"
            role="img"
            aria-label={`Star map showing ${unlockedDaysCount} active days out of 28`}
          >
            {edges.map((e, i) => (
              <line
                key={i}
                x1={e.x1}
                y1={e.y1}
                x2={e.x2}
                y2={e.y2}
                stroke="#F5CE6B"
                strokeOpacity="0.45"
                strokeWidth="0.6"
              />
            ))}
            {nodes.map((node) => {
              const isSelected = selectedNode?.dateIso === node.dateIso;
              return (
                <g key={node.dateIso}>
                  {node.unlocked && (
                    <circle
                      cx={node.x}
                      cy={node.y}
                      r={isSelected ? 4.2 : 2.8 + node.intensity * 1.4}
                      fill="#F5CE6B"
                      fillOpacity={0.18 + node.intensity * 0.2}
                    />
                  )}
                  <circle
                    cx={node.x}
                    cy={node.y}
                    r={isSelected ? 2.1 : node.unlocked ? 1.55 : 0.9}
                    fill={node.unlocked ? '#FFE7A3' : '#536072'}
                    className="cursor-pointer"
                    onClick={() => setSelectedNode(node)}
                  />
                </g>
              );
            })}
          </svg>
        </div>
      </section>

      {/* 2. Chapter Card (Exportable Real Snapshot) */}
      <section aria-label="Chapter Card" className="themed-card rounded-2xl p-4 sm:p-5 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6E6050] dark:text-[#D9B568]">
              Chapter Card · Shareable Snapshot
            </p>
            <p className="text-[12.5px] text-[#5E5144] dark:text-[#A99F92]">
              Download a crisp SVG card or copy a plain-text summary of your progress.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopySummary}
              className="min-h-[40px] px-3 rounded-xl bg-[#EFE8DA] dark:bg-[#1E222A] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {copiedSummary ? <Check className="w-3.5 h-3.5 text-[#1D4A2E] dark:text-[#6BCB92]" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedSummary ? 'Copied' : 'Copy'}</span>
            </button>
            <button
              type="button"
              data-testid="download-chapter-card-btn"
              onClick={handleDownloadCard}
              className="library-dark-btn min-h-[40px] px-3.5 rounded-xl text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Download Card</span>
            </button>
          </div>
        </div>

        <div className="rounded-2xl bg-[#11161F] border border-[#D9B568]/30 p-4 text-[#F4ECE0] flex flex-col gap-2">
          <p className="font-mono text-[10px] tracking-[0.14em] text-[#D9B568] uppercase">
            Task Library · {seasonLabel}
          </p>
          <p className="font-display text-[22px] font-semibold leading-tight">
            {profile.name || 'Voyager'}
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-white/10 font-mono text-[12px]">
            <div>
              <span className="block text-[10px] text-[#9A8F82]">TIER</span>
              <span className="font-bold text-[#FFE7A3]">{batchTitle} · Lv {legacyLevel}</span>
            </div>
            <div>
              <span className="block text-[10px] text-[#9A8F82]">SEASON XP</span>
              <span className="font-bold text-[#FFE7A3]">{seasonXp.toLocaleString()}</span>
            </div>
            <div>
              <span className="block text-[10px] text-[#9A8F82]">FOCUS</span>
              <span className="font-bold text-[#9ED3FF]">{totalFocusMinutes}m</span>
            </div>
            <div>
              <span className="block text-[10px] text-[#9A8F82]">TASKS</span>
              <span className="font-bold text-[#7CE0A6]">{totalTasksCompleted}</span>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Time Capsule (Server-Sealed Future Notes) */}
      <section aria-label="Time Capsule" className="themed-card rounded-2xl p-4 sm:p-5 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6E6050] dark:text-[#D9B568] inline-flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Time Capsule · Notes to Future You</span>
            </p>
            <p className="text-[12.5px] text-[#5E5144] dark:text-[#A99F92]">
              Sealed on the server until the unlock date (UTC) — stays private to your account.
            </p>
          </div>
          {profile.libraryId && (
            <button
              type="button"
              data-testid="open-time-capsule-btn"
              onClick={() => {
                setCapsuleError(null);
                setCapsuleSheetOpen(true);
              }}
              className="library-blue-btn min-h-[40px] px-3 rounded-xl text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Seal Note</span>
            </button>
          )}
        </div>

        {capsuleError && (
          <p role="alert" className="text-[12.5px] text-[#A63A2B] dark:text-[#F2A391]">
            {capsuleError}
          </p>
        )}

        {!profile.libraryId ? (
          <p className="text-[12.5px] text-[#6E6050] dark:text-[#A99F92]">
            Sign in with your Library ID to seal a Time Capsule.
          </p>
        ) : capsules.length === 0 ? (
          <p className="text-[12.5px] text-[#6E6050] dark:text-[#A99F92]">
            No Time Capsules sealed yet. Write a quick note to your future self for exam day or next month.
          </p>
        ) : (
          <div className="flex flex-col divide-y divide-[#8E6747]/12 dark:divide-white/10">
            {capsules.map((cap) => (
              <div key={cap.capsuleId} className="py-2.5 flex items-start justify-between gap-2.5">
                <div className="min-w-0">
                  <p className="text-[13.5px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] inline-flex items-center gap-1.5">
                    {cap.unlocked ? (
                      <LockOpen className="w-3.5 h-3.5 text-[#1D4A2E] dark:text-[#6BCB92] shrink-0" aria-hidden="true" />
                    ) : (
                      <Lock className="w-3.5 h-3.5 text-[#8E6747] dark:text-[#D9B568] shrink-0" aria-hidden="true" />
                    )}
                    <span className="truncate">{cap.title}</span>
                  </p>
                  <p className="text-[11.5px] font-mono text-[#6E6050] dark:text-[#A99F92]">
                    {cap.unlocked ? `Opened · ${cap.unlockDateIso}` : `Sealed until ${cap.unlockDateIso} (UTC)`}
                  </p>
                  {cap.unlocked && cap.body && (
                    <p className="text-[13px] text-[#3E3328] dark:text-[#E8DFD1] mt-1 leading-relaxed whitespace-pre-wrap">
                      {cap.body}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  aria-label={`Delete Time Capsule ${cap.title}`}
                  onClick={() => void handleDeleteCapsule(cap.capsuleId)}
                  className="w-9 h-9 rounded-lg text-[#A63A2B] dark:text-[#F2A391] hover:bg-[#FBEAE5] dark:hover:bg-[#331B17] inline-flex items-center justify-center cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <OverlaySheet
        open={capsuleSheetOpen}
        onClose={() => setCapsuleSheetOpen(false)}
        title="Seal a Time Capsule"
        subtitle="Your message stays hidden on the server until the unlock date."
      >
        <form onSubmit={(e) => void handleCreateCapsule(e)} className="flex flex-col gap-3.5">
          {capsuleError && (
            <p role="alert" className="text-[12.5px] text-[#A63A2B] dark:text-[#F2A391]">
              {capsuleError}
            </p>
          )}
          <label className="flex flex-col gap-1 text-[12.5px] font-semibold">
            <span>Title</span>
            <input
              type="text"
              required
              minLength={2}
              maxLength={70}
              value={capTitle}
              onChange={(e) => setCapTitle(e.target.value)}
              placeholder="After finals"
              className="themed-input min-h-[44px] px-3 rounded-xl text-[13.5px] font-normal"
            />
          </label>
          <label className="flex flex-col gap-1 text-[12.5px] font-semibold">
            <span>Unlock Date (UTC)</span>
            <input
              type="date"
              required
              value={capDate}
              onChange={(e) => setCapDate(e.target.value)}
              className="themed-input min-h-[44px] px-3 rounded-xl text-[13px] font-normal"
            />
          </label>
          <label className="flex flex-col gap-1 text-[12.5px] font-semibold">
            <span>Message to Future You</span>
            <textarea
              required
              minLength={5}
              maxLength={600}
              rows={4}
              value={capBody}
              onChange={(e) => setCapBody(e.target.value)}
              placeholder="Write what you hope you remembered to stick with..."
              className="themed-input p-3 rounded-xl text-[13px] font-normal"
            />
          </label>
          <button
            type="submit"
            disabled={capSaving}
            className="library-dark-btn min-h-[44px] rounded-xl text-[13.5px] font-semibold cursor-pointer"
          >
            {capSaving ? 'Sealing...' : 'Seal Time Capsule'}
          </button>
        </form>
      </OverlaySheet>
    </div>
  );
}
