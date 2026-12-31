import { useEffect, useState } from 'react';
import { ArrowRight, Check, Lock, RotateCcw, Share2, X } from 'lucide-react';
import type { CosmicGuideId, CosmicMoment, MilestonePlanet } from '../utils/stellarProgression';
import { COSMIC_GUIDE_CONTENT, formatFocusHoursCompact } from '../utils/stellarProgression';
import {
  playCosmicUnlockFanfareSfx,
  playCosmicWarpSfx,
} from '../services/soundEffects';
import { CosmicStage3D } from './CosmicStage3D';

interface CosmicMomentOverlayProps {
  moment: CosmicMoment | null;
  queueCount: number;
  themeMode: 'light' | 'dark';
  liteEffects: boolean;
  soundEnabled: boolean;
  onDismiss: () => void;
  onDisableGuides?: () => void;
  onShareMoment?: (text: string) => void;
}

export function CosmicMomentOverlay({
  moment,
  queueCount,
  themeMode,
  liteEffects,
  soundEnabled,
  onDismiss,
  onDisableGuides,
  onShareMoment,
}: CosmicMomentOverlayProps) {
  useEffect(() => {
    if (!moment) return;
    if (moment.kind === 'celebration') {
      playCosmicUnlockFanfareSfx(soundEnabled);
    } else {
      playCosmicWarpSfx(soundEnabled);
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter') {
        e.preventDefault();
        onDismiss();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [moment?.id, soundEnabled, onDismiss]);

  if (!moment) return null;

  const isLight = themeMode === 'light';
  const isCelebration = moment.kind === 'celebration';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={moment.title}
      data-testid="cosmic-moment-overlay"
      className={`fixed inset-0 z-[85] flex items-center justify-center p-4 sm:p-6 ${
        isLight ? 'bg-[#F8F7F4]/96 text-[#14161A]' : 'bg-[#090B0E]/96 text-[#F4F1EA]'
      }`}
    >
      <div
        className={`cosmic-moment-enter relative w-full max-w-[680px] rounded-[28px] overflow-hidden border ${
          isLight
            ? 'bg-[#FFFFFF] border-[#14161A]/12 shadow-[0_28px_80px_rgba(20,22,26,0.12)]'
            : 'bg-[#0D1015] border-[#D6B97A]/22 shadow-[0_32px_90px_rgba(0,0,0,0.68)]'
        }`}
      >
        {/* Top utility row */}
        <div className="absolute top-4 left-5 right-4 z-10 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className={`font-mono text-[10.5px] uppercase tracking-[0.22em] ${
                isLight ? 'text-[#8C6F34]' : 'text-[#D6B97A]'
              }`}
            >
              {moment.eyebrow}
            </span>
            {queueCount > 0 && (
              <span
                className={`font-mono text-[10px] px-1.5 py-0.5 rounded border tabular-nums ${
                  isLight
                    ? 'border-[#14161A]/12 text-[#5A5F68]'
                    : 'border-[#F4F1EA]/16 text-[#A8A39A]'
                }`}
              >
                +{queueCount}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Close"
            className={`w-9 h-9 rounded-full inline-flex items-center justify-center cursor-pointer border transition-colors ${
              isLight
                ? 'border-[#14161A]/12 text-[#454A52] hover:bg-[#14161A]/5'
                : 'border-[#F4F1EA]/14 text-[#B8B2A6] hover:bg-[#F4F1EA]/8'
            }`}
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* 3D Celestial Stage */}
        <div
          className={`relative w-full h-[250px] sm:h-[290px] border-b ${
            isLight
              ? 'bg-[radial-gradient(circle_at_50%_46%,rgba(214,185,122,0.18),rgba(248,247,244,0.9)_68%)] border-[#14161A]/8'
              : 'bg-[radial-gradient(circle_at_50%_46%,rgba(214,185,122,0.16),rgba(9,11,14,0.96)_68%)] border-[#D6B97A]/12'
          }`}
        >
          <CosmicStage3D
            mode={isCelebration ? 'celebration' : 'tab_intro'}
            preset={moment.visualPreset}
            themeMode={themeMode}
            luminosity={isCelebration ? 1 : 0.72}
            liteEffects={liteEffects}
            className="w-full h-full"
          />

          {/* Subtle champagne readout badge on celebrations */}
          {moment.statLabel && moment.statValue && (
            <div
              className={`absolute bottom-4 right-5 text-right pointer-events-none select-none`}
            >
              <div
                className={`font-mono text-[9.5px] uppercase tracking-[0.2em] ${
                  isLight ? 'text-[#6A6E76]' : 'text-[#9F9A90]'
                }`}
              >
                {moment.statLabel}
              </div>
              <div
                className={`font-display text-[26px] leading-none mt-0.5 tabular-nums ${
                  isLight ? 'text-[#8C6F34]' : 'text-[#E7CA89]'
                }`}
              >
                {moment.statValue}
              </div>
            </div>
          )}
        </div>

        {/* Editorial Minimalist Body */}
        <div className="px-6 sm:px-8 pt-6 pb-6 sm:pb-7">
          <h2 className="font-display text-[26px] sm:text-[32px] leading-[1.08] font-medium tracking-tight">
            {moment.title}
          </h2>
          <p
            className={`mt-2 text-[14px] sm:text-[15px] leading-relaxed max-w-[56ch] ${
              isLight ? 'text-[#4B5058]' : 'text-[#B9B3A7]'
            }`}
          >
            {moment.motto}
          </p>

          {moment.highlights && moment.highlights.length > 0 && (
            <div
              className={`mt-5 divide-y border-t border-b ${
                isLight
                  ? 'divide-[#14161A]/8 border-[#14161A]/8'
                  : 'divide-[#F4F1EA]/10 border-[#F4F1EA]/10'
              }`}
            >
              {moment.highlights.map((item) => (
                <div
                  key={item.label}
                  className="py-2.5 flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-0.5 sm:gap-4"
                >
                  <span
                    className={`font-mono text-[10.5px] uppercase tracking-[0.18em] shrink-0 ${
                      isLight ? 'text-[#8C6F34]' : 'text-[#D6B97A]'
                    }`}
                  >
                    {item.label}
                  </span>
                  <span
                    className={`text-[13px] sm:text-right ${
                      isLight ? 'text-[#2D3138]' : 'text-[#E4DFD5]'
                    }`}
                  >
                    {item.value}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Action Bar */}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              {moment.shareableText && onShareMoment && (
                <button
                  type="button"
                  onClick={() => {
                    onShareMoment(moment.shareableText!);
                    onDismiss();
                  }}
                  className={`min-h-[42px] px-4 rounded-xl border text-[12.5px] font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors ${
                    isLight
                      ? 'border-[#14161A]/15 text-[#14161A] hover:bg-[#14161A]/5'
                      : 'border-[#D6B97A]/28 text-[#EAE4D7] hover:bg-[#D6B97A]/10'
                  }`}
                >
                  <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Share 48h Story
                </button>
              )}
              {moment.kind === 'guide' && onDisableGuides && (
                <button
                  type="button"
                  onClick={onDisableGuides}
                  className={`text-[12px] font-medium cursor-pointer underline-offset-4 hover:underline ${
                    isLight ? 'text-[#6A6E76]' : 'text-[#979288]'
                  }`}
                >
                  Skip future guides
                </button>
              )}
            </div>

            <button
              type="button"
              data-testid="cosmic-moment-continue-btn"
              onClick={onDismiss}
              className={`min-h-[44px] px-6 rounded-xl text-[13px] font-semibold inline-flex items-center gap-2 cursor-pointer transition-transform active:scale-[0.98] ${
                isLight
                  ? 'bg-[#14161A] text-[#F8F7F4] hover:bg-[#23272E]'
                  : 'bg-[#F4F1EA] text-[#090B0E] hover:bg-[#E7CFA0]'
              }`}
            >
              <span>{moment.primaryLabel || 'Continue'}</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface CosmicShowcaseModalProps {
  open: boolean;
  planets: MilestonePlanet[];
  luminosityPct: number;
  activeStreak: number;
  lifetimeTasks: number;
  lifetimeFocusMinutes: number;
  themeMode: 'light' | 'dark';
  liteEffects: boolean;
  onClose: () => void;
  onReplayGuide: (guideId: CosmicGuideId) => void;
}

const GUIDE_ORDER: CosmicGuideId[] = [
  'shelves',
  'timetable',
  'universes',
  'focus',
  'orbiter',
  'saturn',
  'keepers',
  'books',
];

export function CosmicShowcaseModal({
  open,
  planets,
  luminosityPct,
  activeStreak,
  lifetimeTasks,
  lifetimeFocusMinutes,
  themeMode,
  liteEffects,
  onClose,
  onReplayGuide,
}: CosmicShowcaseModalProps) {
  const [selectedPlanetId, setSelectedPlanetId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const isLight = themeMode === 'light';
  const unlockedCount = planets.filter((p) => p.unlocked).length;
  const activePlanet = planets.find((p) => p.id === selectedPlanetId) ?? planets[0] ?? null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Observatory Showcase"
      data-testid="cosmic-showcase-modal"
      className={`fixed inset-0 z-[82] flex items-center justify-center p-3 sm:p-6 ${
        isLight ? 'bg-[#F8F7F4]/95 text-[#14161A]' : 'bg-[#090B0E]/95 text-[#F4F1EA]'
      }`}
    >
      <div
        className={`cosmic-moment-enter w-full max-w-[920px] max-h-[92vh] overflow-y-auto rounded-[28px] border ${
          isLight
            ? 'bg-[#FFFFFF] border-[#14161A]/12 shadow-[0_28px_80px_rgba(20,22,26,0.14)]'
            : 'bg-[#0D1015] border-[#D6B97A]/20 shadow-[0_32px_90px_rgba(0,0,0,0.72)]'
        }`}
      >
        <div
          className={`flex items-center justify-between px-6 py-4 border-b ${
            isLight ? 'border-[#14161A]/8' : 'border-[#F4F1EA]/10'
          }`}
        >
          <div>
            <div
              className={`font-mono text-[10px] uppercase tracking-[0.22em] ${
                isLight ? 'text-[#8C6F34]' : 'text-[#D6B97A]'
              }`}
            >
              Stellar Observatory · {unlockedCount}/8 Orbits
            </div>
            <h2 className="font-display text-[22px] sm:text-[26px] leading-tight mt-0.5">
              Milestones & Cosmic Guides
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Observatory"
            className={`w-9 h-9 rounded-full inline-flex items-center justify-center border cursor-pointer ${
              isLight
                ? 'border-[#14161A]/14 text-[#454A52] hover:bg-[#14161A]/5'
                : 'border-[#F4F1EA]/15 text-[#B8B2A6] hover:bg-[#F4F1EA]/8'
            }`}
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Interactive 3D Planetary System */}
        <div
          className={`relative h-[260px] sm:h-[310px] border-b ${
            isLight
              ? 'bg-[radial-gradient(circle_at_50%_48%,rgba(214,185,122,0.16),rgba(248,247,244,0.92)_74%)] border-[#14161A]/8'
              : 'bg-[radial-gradient(circle_at_50%_48%,rgba(214,185,122,0.14),rgba(9,11,14,0.98)_74%)] border-[#D6B97A]/12'
          }`}
        >
          <CosmicStage3D
            mode="ambient_system"
            themeMode={themeMode}
            luminosity={luminosityPct / 100}
            planets={planets}
            highlightPlanetId={selectedPlanetId}
            liteEffects={liteEffects}
            onSelectPlanet={(p) => setSelectedPlanetId(p.id)}
            className="w-full h-full"
          />

          <div className="absolute bottom-3.5 left-5 right-5 flex items-end justify-between gap-4 pointer-events-none">
            <div>
              <div className={`font-mono text-[9.5px] uppercase tracking-[0.2em] ${isLight ? 'text-[#6A6E76]' : 'text-[#9F9A90]'}`}>
                Today’s Star Luminosity
              </div>
              <div className="font-display text-[22px] leading-none mt-0.5 tabular-nums">
                {luminosityPct}%
              </div>
            </div>
            <div className="flex items-center gap-5 text-right font-mono tabular-nums">
              <div>
                <div className={`text-[9px] uppercase tracking-[0.18em] ${isLight ? 'text-[#6A6E76]' : 'text-[#9F9A90]'}`}>Streak</div>
                <div className="text-[14px] font-semibold">{activeStreak}d</div>
              </div>
              <div>
                <div className={`text-[9px] uppercase tracking-[0.18em] ${isLight ? 'text-[#6A6E76]' : 'text-[#9F9A90]'}`}>Tasks</div>
                <div className="text-[14px] font-semibold">{lifetimeTasks}</div>
              </div>
              <div>
                <div className={`text-[9px] uppercase tracking-[0.18em] ${isLight ? 'text-[#6A6E76]' : 'text-[#9F9A90]'}`}>Focus</div>
                <div className="text-[14px] font-semibold">{formatFocusHoursCompact(lifetimeFocusMinutes)}</div>
              </div>
            </div>
          </div>
        </div>

        {/* 8 Orbital Planets Grid */}
        <div className="p-5 sm:p-6 space-y-6">
          <div>
            <div className="flex items-baseline justify-between mb-3">
              <h3 className={`font-mono text-[10.5px] uppercase tracking-[0.2em] ${isLight ? 'text-[#8C6F34]' : 'text-[#D6B97A]'}`}>
                Permanent Orbits
              </h3>
              {activePlanet && (
                <span className={`text-[12px] ${isLight ? 'text-[#555A63]' : 'text-[#AEA89D]'}`}>
                  Selected: <strong className="font-semibold">{activePlanet.name}</strong> · {activePlanet.requirement}
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {planets.map((p) => {
                const selected = selectedPlanetId === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedPlanetId(p.id)}
                    className={`p-3 rounded-2xl border text-left transition-colors cursor-pointer ${
                      selected
                        ? isLight
                          ? 'border-[#8C6F34] bg-[#8C6F34]/8'
                          : 'border-[#D6B97A] bg-[#D6B97A]/10'
                        : isLight
                          ? 'border-[#14161A]/10 hover:border-[#14161A]/24'
                          : 'border-[#F4F1EA]/10 hover:border-[#D6B97A]/35'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className="w-3.5 h-3.5 rounded-full shrink-0 border"
                        style={{
                          backgroundColor: p.unlocked ? p.palette.base : 'transparent',
                          borderColor: p.unlocked ? p.palette.accent : isLight ? 'rgba(20,22,26,0.28)' : 'rgba(244,241,234,0.28)',
                        }}
                      />
                      {p.unlocked ? (
                        <Check className={`w-3.5 h-3.5 ${isLight ? 'text-[#8C6F34]' : 'text-[#D6B97A]'}`} aria-hidden="true" />
                      ) : (
                        <Lock className="w-3 h-3 opacity-45" aria-hidden="true" />
                      )}
                    </div>
                    <div className="mt-2 font-display text-[14.5px] leading-tight">{p.label}</div>
                    <div className={`text-[11px] mt-0.5 ${isLight ? 'text-[#5C616B]' : 'text-[#9F9A90]'}`}>
                      {p.requirement}
                    </div>
                    <div className={`mt-2 h-1 rounded-full overflow-hidden ${isLight ? 'bg-[#14161A]/8' : 'bg-[#F4F1EA]/10'}`}>
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${Math.round(p.progress * 100)}%`,
                          backgroundColor: isLight ? '#8C6F34' : '#D6B97A',
                        }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Replay Feature Guides */}
          <div>
            <h3 className={`font-mono text-[10.5px] uppercase tracking-[0.2em] mb-3 ${isLight ? 'text-[#8C6F34]' : 'text-[#D6B97A]'}`}>
              Replay 3D Guides
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {GUIDE_ORDER.map((gid) => {
                const g = COSMIC_GUIDE_CONTENT[gid];
                return (
                  <button
                    key={gid}
                    type="button"
                    onClick={() => {
                      onClose();
                      onReplayGuide(gid);
                    }}
                    className={`min-h-[42px] px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2 text-[12px] font-medium cursor-pointer transition-colors ${
                      isLight
                        ? 'border-[#14161A]/10 hover:bg-[#14161A]/4 text-[#23272F]'
                        : 'border-[#F4F1EA]/10 hover:bg-[#F4F1EA]/6 text-[#E4DFD5]'
                    }`}
                  >
                    <span className="truncate">{gid === 'saturn' ? 'Saturn 🪐' : g.title.replace('The Living ', '').replace('Your Daily ', '')}</span>
                    <RotateCcw className="w-3.5 h-3.5 shrink-0 opacity-60" aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
