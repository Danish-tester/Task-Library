import { useEffect, useState } from 'react';
import {
  Ban,
  Flame,
  Flag,
  Orbit,
  Shield,
  Sparkles,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { OverlaySheet } from './OverlaySheet';
import { fetchMemberCard, type MemberCardPayload } from '../utils/memberCardClient';
import { requestOrAcceptBinaryStar } from '../utils/universeCollabClient';
import { blockVoyager, reportContent } from '../utils/universeSocialClient';

const ACCENT_RING: Record<string, string> = {
  slate: 'bg-[#346B8A] text-white',
  walnut: 'bg-[#4A3728] text-[#FFF9F0]',
  emerald: 'bg-[#2D6E48] text-white',
  brass: 'bg-[#B99242] text-[#17110A]',
  coral: 'bg-[#A63A2B] text-white',
};

interface MemberCardSheetProps {
  libraryId: string | null;
  universeId?: string;
  isSignedIn: boolean;
  onClose: () => void;
  onOpenOrbiter: (libraryId?: string) => void;
  onRequireSignIn?: () => void;
  onNotify?: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

export function MemberCardSheet({
  libraryId,
  universeId = '',
  isSignedIn,
  onClose,
  onOpenOrbiter,
  onRequireSignIn,
  onNotify,
}: MemberCardSheetProps) {
  const [card, setCard] = useState<MemberCardPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (!libraryId) {
      setCard(null);
      setError(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchMemberCard(libraryId)
      .then((next) => {
        if (!cancelled) setCard(next);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load member.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [libraryId]);

  const handleToggleFollow = async () => {
    if (!card) return;
    if (!isSignedIn) {
      onRequireSignIn?.();
      return;
    }
    setBusy('follow');
    try {
      const res = await fetch('/api/leaderboard/follow', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ targetLibraryId: card.libraryId }),
      });
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(d.error || 'Could not update follow.');
      }
      const nextFollow = !card.isFollowing;
      setCard((prev) =>
        prev
          ? {
              ...prev,
              isFollowing: nextFollow,
              followersCount: Math.max(0, prev.followersCount + (nextFollow ? 1 : -1)),
            }
          : prev,
      );
      onNotify?.(nextFollow ? `Following ${card.name}` : `Unfollowed ${card.name}`, 'success');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Follow failed.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleBinaryStar = async () => {
    if (!card) return;
    if (!isSignedIn) {
      onRequireSignIn?.();
      return;
    }
    setBusy('binary');
    try {
      await requestOrAcceptBinaryStar(card.libraryId);
      setCard((prev) =>
        prev
          ? {
              ...prev,
              binaryStarStatus:
                prev.binaryStarStatus === 'pending_in' ? 'active' : 'pending_out',
            }
          : prev,
      );
      onNotify?.(
        card.binaryStarStatus === 'pending_in'
          ? `Binary Star linked with ${card.name}!`
          : `Sent Binary Star request to ${card.name}`,
        'success',
      );
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Could not update Binary Star.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleReport = async () => {
    if (!card || !isSignedIn) {
      onRequireSignIn?.();
      return;
    }
    setBusy('report');
    try {
      await reportContent({
        targetUserId: card.libraryId,
        universeId,
        itemType: 'user',
        itemId: card.libraryId,
        reason: 'other',
        details: 'Reported from Member Card sheet',
      });
      onNotify?.('Report sent to library moderators.', 'info');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Could not submit report.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleBlock = async () => {
    if (!card || !isSignedIn) {
      onRequireSignIn?.();
      return;
    }
    setBusy('block');
    try {
      await blockVoyager(card.libraryId);
      onNotify?.(`Blocked ${card.name}. Their posts will be hidden.`, 'info');
      onClose();
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Could not block user.', 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <OverlaySheet
      open={Boolean(libraryId)}
      onClose={onClose}
      title={card ? card.name : 'Voyager Card'}
      subtitle={card ? `${card.libraryId} · ${card.batchRoman} ${card.batchTitle}` : 'Library profile'}
      widthClass="sm:max-w-[440px]"
    >
      {loading && (
        <div className="py-12 text-center text-[13px] text-[var(--ink-muted)]">
          Loading member card…
        </div>
      )}
      {!loading && error && (
        <div className="py-10 text-center space-y-2">
          <p className="text-[13.5px] font-medium text-[#A63A2B] dark:text-[#F2A391]">{error}</p>
          <p className="text-[12px] text-[var(--ink-muted)]">
            Ask them to sync their Library ID profile first.
          </p>
        </div>
      )}
      {!loading && card && (
        <div className="space-y-5">
          {/* Header Identity */}
          <div className="flex items-start gap-3.5">
            <div
              className={`w-14 h-14 rounded-2xl font-display text-[22px] font-semibold flex items-center justify-center shrink-0 ${
                ACCENT_RING[card.avatarAccent] ?? ACCENT_RING.emerald
              }`}
            >
              {card.name.charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-display text-[20px] font-semibold text-[var(--ink-strong)] leading-tight truncate">
                  {card.name}
                </h3>
                {card.orbitShieldActive && (
                  <span
                    title="Orbit Shield enabled"
                    className="inline-flex items-center gap-1 text-[10.5px] font-mono text-[#D9B568]"
                  >
                    <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                    Shielded
                  </span>
                )}
              </div>
              <p className="font-mono text-[11.5px] text-[var(--ink-muted)] tabular-nums mt-0.5">
                {card.libraryId} · #{card.rank} · Lv {card.legacyLevel} {card.legacyTitle}
              </p>
              {card.mainGoal && (
                <p className="text-[12.5px] text-[var(--ink-body)] mt-1.5 leading-snug">
                  {card.mainGoal}
                </p>
              )}
              {card.bio && (
                <p className="text-[12px] text-[var(--ink-muted)] mt-1 leading-relaxed">{card.bio}</p>
              )}
            </div>
          </div>

          {/* Unboxed Tabular Stats Row */}
          <div className="grid grid-cols-4 gap-2 py-3 border-y border-[var(--surface-border)] text-center">
            <div>
              <div className="font-mono text-[15px] font-bold text-[var(--ink-strong)] tabular-nums">
                {card.weeklyXp.toLocaleString()}
              </div>
              <div className="text-[10.5px] text-[var(--ink-muted)]">7d XP</div>
            </div>
            <div>
              <div className="font-mono text-[15px] font-bold text-[var(--ink-strong)] tabular-nums">
                {card.xp.toLocaleString()}
              </div>
              <div className="text-[10.5px] text-[var(--ink-muted)]">Season</div>
            </div>
            <div>
              <div className="font-mono text-[15px] font-bold text-[#D9B568] tabular-nums inline-flex items-center justify-center gap-0.5">
                <Flame className="w-3.5 h-3.5" aria-hidden="true" />
                {card.activeStreak}
              </div>
              <div className="text-[10.5px] text-[var(--ink-muted)]">Streak</div>
            </div>
            <div>
              <div className="font-mono text-[15px] font-bold text-[var(--ink-strong)] tabular-nums">
                {card.focusMinutes}m
              </div>
              <div className="text-[10.5px] text-[var(--ink-muted)]">Focus</div>
            </div>
          </div>

          {/* Joined Galaxies */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-[var(--ink-muted)]">
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#D9B568]" aria-hidden="true" />
                Galaxies ({card.joinedGalaxies.length})
              </span>
              <span className="tabular-nums normal-case tracking-normal">
                {card.followersCount} followers · {card.followingCount} following
              </span>
            </div>
            {card.joinedGalaxies.length === 0 ? (
              <p className="text-[12.5px] text-[var(--ink-muted)]">Not in any Galaxy yet.</p>
            ) : (
              <div className="divide-y divide-[var(--surface-border)]">
                {card.joinedGalaxies.slice(0, 5).map((g) => (
                  <div key={g.universeId} className="flex items-center justify-between py-2 text-[13px]">
                    <span className="font-medium text-[var(--ink-strong)] truncate">{g.name}</span>
                    <span className="font-mono text-[11px] text-[var(--ink-muted)] capitalize shrink-0 ml-2">
                      {g.role}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Actions */}
          {!card.isSelf && (
            <div className="space-y-2 pt-1">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busy === 'follow'}
                  onClick={handleToggleFollow}
                  className={`min-h-[42px] px-3 rounded-xl text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                    card.isFollowing
                      ? 'library-blue-btn'
                      : 'library-dark-btn'
                  }`}
                >
                  {card.isFollowing ? (
                    <UserCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <UserPlus className="w-4 h-4 shrink-0" aria-hidden="true" />
                  )}
                  {card.isFollowing ? 'Following' : 'Follow'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenOrbiter(card.libraryId);
                  }}
                  className="library-blue-btn min-h-[42px] px-3 rounded-xl text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Orbit className="w-4 h-4 shrink-0" aria-hidden="true" />
                  Open in Orbiter
                </button>
              </div>

              <button
                type="button"
                disabled={busy === 'binary' || card.binaryStarStatus === 'pending_out' || card.binaryStarStatus === 'active'}
                onClick={handleBinaryStar}
                className="w-full min-h-[40px] px-3 rounded-xl border border-[var(--surface-border)] text-[12.5px] font-semibold text-[var(--ink-strong)] hover:bg-black/5 dark:hover:bg-white/5 inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Users className="w-4 h-4 text-[#D9B568]" aria-hidden="true" />
                {card.binaryStarStatus === 'active'
                  ? 'Binary Star Active'
                  : card.binaryStarStatus === 'pending_out'
                    ? 'Binary Star Request Sent'
                    : card.binaryStarStatus === 'pending_in'
                      ? 'Accept Binary Star Request'
                      : 'Request Binary Star'}
              </button>

              <div className="flex items-center justify-end gap-4 pt-1 text-[11.5px] text-[var(--ink-muted)]">
                <button
                  type="button"
                  disabled={busy === 'report'}
                  onClick={handleReport}
                  className="inline-flex items-center gap-1 hover:text-[var(--ink-strong)] cursor-pointer"
                >
                  <Flag className="w-3.5 h-3.5" aria-hidden="true" />
                  Report
                </button>
                <button
                  type="button"
                  disabled={busy === 'block'}
                  onClick={handleBlock}
                  className="inline-flex items-center gap-1 hover:text-[#A63A2B] dark:hover:text-[#F2A391] cursor-pointer"
                >
                  <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                  Block
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </OverlaySheet>
  );
}
