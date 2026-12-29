import { type FormEvent, useState } from 'react';
import { KeyRound, Loader2, Mail, ShieldCheck, X } from 'lucide-react';
import { verifyInviteCode } from '../services/assistantApi';
import { buildProblemReportMailto, SUPPORT_EMAIL } from '../utils/problemReport';
import { hasBetaSyncConsent, setBetaSyncConsent } from '../utils/telemetry';

export const TESTER_NOTICE_KEY = 'library_tester_notice_v1';

export function hasAcceptedTesterNotice(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(TESTER_NOTICE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function markTesterNoticeAccepted(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TESTER_NOTICE_KEY, 'true');
  } catch {
    // Ignore storage errors cleanly
  }
}

interface TesterAccessGateProps {
  open: boolean;
  inviteRequired: boolean;
  themeMode: string;
  onVerified: (info: { label: string; expiresAt: string; betaSyncConsent: boolean }) => void;
  onClose: () => void;
}

export function TesterAccessGate({
  open,
  inviteRequired,
  themeMode,
  onVerified,
  onClose,
}: TesterAccessGateProps) {
  const [code, setCode] = useState('');
  const [confirmedAdult, setConfirmedAdult] = useState(false);
  const [shareBetaSnapshot, setShareBetaSnapshot] = useState(() => hasBetaSyncConsent());
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!confirmedAdult) {
      setError('Please confirm you are 18 or older to continue.');
      return;
    }

    if (!inviteRequired) {
      markTesterNoticeAccepted();
      setBetaSyncConsent(shareBetaSnapshot);
      onVerified({ label: 'Preview', expiresAt: '', betaSyncConsent: shareBetaSnapshot });
      return;
    }

    const trimmed = code.trim();
    if (!trimmed) {
      setError('Please enter your invite code.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await verifyInviteCode({
        code: trimmed,
        confirmedAdult: true,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      markTesterNoticeAccepted();
      setBetaSyncConsent(shareBetaSnapshot);
      setCode('');
      onVerified({
        label: result.label,
        expiresAt: result.expiresAt,
        betaSyncConsent: shareBetaSnapshot,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="tester-access-title"
      data-testid="tester-access-gate"
      className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-[#0D1118]/72 static-blur-surface"
    >
      <div className="w-full max-w-[420px] rounded-[24px] bg-[#FFFDF8] dark:bg-[#171B22] border border-[#8E6747]/30 dark:border-[#D9B568]/30 shadow-[0_26px_64px_-16px_rgba(0,0,0,0.72)] p-5 sm:p-6 flex flex-col gap-4 max-h-[calc(100dvh-32px)] overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-[#E7F2EB] dark:bg-[#193024] text-[#1D4A2E] dark:text-[#6EE09A] inline-flex items-center justify-center shrink-0">
              {inviteRequired ? (
                <KeyRound className="w-4 h-4" aria-hidden="true" />
              ) : (
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              )}
            </span>
            <div className="min-w-0">
              <h2
                id="tester-access-title"
                className="font-display text-[21px] leading-tight font-semibold text-[#1C261F] dark:text-[#F4ECE0]"
              >
                {inviteRequired ? 'Private Beta Access' : 'Before chatting with Saturn'}
              </h2>
              <p className="text-[12px] text-[#6E6050] dark:text-[#A99F92]">
                {inviteRequired
                  ? 'Enter your invite code once to unlock Saturn AI.'
                  : 'Quick age check & data notice for Saturn AI.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close access dialog"
            className="w-8 h-8 rounded-lg bg-[#EFE8DA] dark:bg-[#232832] text-[#4F4337] dark:text-[#C8BCAE] inline-flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
          {inviteRequired && (
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="invite-code-input"
                className="text-[12px] font-semibold text-[#3E3328] dark:text-[#DDD2C1]"
              >
                Invite code
              </label>
              <input
                id="invite-code-input"
                data-testid="invite-code-input"
                type="text"
                autoComplete="off"
                spellCheck={false}
                maxLength={32}
                value={code}
                onChange={(e) => {
                  setCode(e.target.value.toUpperCase());
                  if (error) setError(null);
                }}
                placeholder="LIB-XXXX-XXXX-XXXX"
                className="themed-input w-full min-h-[46px] px-3.5 rounded-xl text-[14.5px] font-mono tracking-wider focus:outline-none"
              />
            </div>
          )}

          {/* Short, honest Google API data notice */}
          <div className="rounded-xl bg-[#F6EFE2] dark:bg-[#1E242D] border border-[#BFAD85]/35 dark:border-white/10 p-3 text-[12px] leading-relaxed text-[#4F4337] dark:text-[#C8BCAE]">
            <p className="font-semibold text-[#1C261F] dark:text-[#F4ECE0] mb-1">
              Good to know
            </p>
            <p>
              Chat messages and the app data Saturn reads go to Google to generate replies.
              On the free tier, they may be reviewed by people and used to improve Google products.
              Please do not enter private or sensitive personal information.
            </p>
          </div>

          <label className="flex items-start gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              data-testid="confirm-adult-checkbox"
              checked={confirmedAdult}
              onChange={(e) => {
                setConfirmedAdult(e.target.checked);
                if (error) setError(null);
              }}
              className="mt-0.5 w-4 h-4 accent-[#1D4A2E] dark:accent-[#4FA975] rounded cursor-pointer shrink-0"
            />
            <span className="text-[13px] font-medium text-[#1C261F] dark:text-[#F4ECE0]">
              I confirm I am 18 or older.
            </span>
          </label>

          <label className="flex items-start gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              data-testid="beta-sync-consent-checkbox"
              checked={shareBetaSnapshot}
              onChange={(e) => setShareBetaSnapshot(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-[#1D4A2E] dark:accent-[#4FA975] rounded cursor-pointer shrink-0"
            />
            <span className="text-[12px] leading-snug text-[#4F4337] dark:text-[#C8BCAE]">
              Optional: share my beta snapshot (name, ambition, tasks, timetable, focus time, and Saturn chats) with the organizer for testing &amp; support. You can turn this off anytime in Profile.
            </span>
          </label>

          {error && (
            <p
              role="alert"
              data-testid="tester-access-error"
              className="rounded-xl bg-[#FFF5F2] dark:bg-[#331B17] border border-[#A63A2B]/30 dark:border-[#F2A391]/25 px-3 py-2 text-[12.5px] font-medium text-[#A63A2B] dark:text-[#F2A391]"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            data-testid="tester-access-submit-btn"
            disabled={submitting}
            className="library-dark-btn w-full min-h-[46px] rounded-xl text-[14px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                <span>Checking code...</span>
              </>
            ) : (
              <span>{inviteRequired ? 'Start with Saturn' : 'Continue to Saturn'}</span>
            )}
          </button>

          <button
            type="button"
            data-testid="tester-access-skip-btn"
            onClick={onClose}
            className="w-full min-h-[40px] rounded-xl text-[12.5px] font-semibold text-[#5C4939] dark:text-[#B9AFA2] hover:bg-[#EFE8DA]/70 dark:hover:bg-white/5 cursor-pointer transition-colors"
          >
            Continue without Saturn (tasks &amp; timer still work)
          </button>
        </form>

        <div className="pt-2 border-t border-[#8E6747]/14 dark:border-white/10 flex items-center justify-between gap-2 text-[11.5px] text-[#6E6050] dark:text-[#9A8F82]">
          <span>Need help?</span>
          <a
            href={buildProblemReportMailto({ themeMode })}
            className="inline-flex items-center gap-1 font-semibold text-[#1D4A2E] dark:text-[#D9B568] hover:underline"
            title={`Email ${SUPPORT_EMAIL}`}
          >
            <Mail className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Report a problem</span>
          </a>
        </div>
      </div>
    </div>
  );
}
