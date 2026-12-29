import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  resolveTapReaction,
  reactionToDurationMs,
  type SaturnAvatarVariant,
  type SaturnMood,
  type SaturnReaction,
} from '../utils/saturnPet';

export type SaturnMoment = SaturnReaction;

export interface SaturnAvatarProps {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  state?: 'idle' | 'thinking' | 'speaking';
  avatarVariant?: SaturnAvatarVariant;
  mood?: SaturnMood;
  ambientGlow?: boolean;
  className?: string;
  moment?: SaturnMoment;
  liteEffects?: boolean;
  interactive?: boolean;
  orbitMoon?: boolean;
  landing?: boolean;
  onTapPurr?: () => void;
  onReaction?: (reaction: SaturnReaction) => void;
  onSleepNotice?: () => void;
}

const SIZE_MAP = {
  xs: { box: 'w-6 h-6', px: 24 },
  sm: { box: 'w-11 h-11', px: 44 },
  md: { box: 'w-14 h-14', px: 56 },
  lg: { box: 'w-24 h-24', px: 96 },
};

interface AvatarPalette {
  sphere: [string, string, string, string];
  bands: [string, string, string, string, string];
  rimBounce: string;
  rimStroke: string;
  ringBack: [string, string, string, string];
  ringFront: [string, string, string, string, string];
  ringLip: string;
  glowCore: string;
  glowMid: string;
  moonFill: string;
  moonLight: string;
  moonShadow: string;
  eyeColor: string;
  blush: string;
}

const PALETTES: Record<SaturnAvatarVariant, AvatarPalette> = {
  classic: {
    sphere: ['#FFF4CF', '#F0C36A', '#BA7E30', '#4A2D10'],
    bands: ['#FFF2CE', '#8D5B22', '#F7DFA1', '#6E461C', '#38210C'],
    rimBounce: '#5AD190',
    rimStroke: '#F8E3A8',
    ringBack: ['#8A6228', '#E2BD6B', '#C49A48', '#4FA975'],
    ringFront: ['#C29442', '#FAE3A4', '#E4B85E', '#A17830', '#4FA975'],
    ringLip: '#FFF4D2',
    glowCore: 'rgba(245,217,147,0.48)',
    glowMid: 'rgba(79,169,117,0.2)',
    moonFill: '#49B176',
    moonLight: '#DCFAEA',
    moonShadow: '#1D5236',
    eyeColor: '#26180A',
    blush: '#F07F73',
  },
  astro: {
    sphere: ['#E8F7FF', '#73B2D9', '#34638E', '#142B47'],
    bands: ['#DDF2FF', '#28527A', '#A8DCF5', '#1F4163', '#10243B'],
    rimBounce: '#7BE3F6',
    rimStroke: '#BEEBFF',
    ringBack: ['#2E5F8A', '#7CC8E8', '#529DC4', '#A5F3FC'],
    ringFront: ['#4D94BE', '#C9F2FF', '#7ED0F0', '#3C76A1', '#7BDFF2'],
    ringLip: '#F0FBFF',
    glowCore: 'rgba(123,223,242,0.46)',
    glowMid: 'rgba(77,126,168,0.24)',
    moonFill: '#CBD5E1',
    moonLight: '#F8FAFC',
    moonShadow: '#475569',
    eyeColor: '#132238',
    blush: '#F497A9',
  },
  scholar: {
    sphere: ['#F2F7DF', '#98BA88', '#507855', '#1E3524'],
    bands: ['#E8F0CE', '#3E6244', '#C4D9A7', '#2E4C35', '#1A2D1F'],
    rimBounce: '#F0C86E',
    rimStroke: '#E5EBC7',
    ringBack: ['#4F6F4E', '#DFC072', '#B7974A', '#6FA67B'],
    ringFront: ['#8C7A3D', '#F7E3A8', '#D4B161', '#6F8A56', '#E5C677'],
    ringLip: '#FFF6D8',
    glowCore: 'rgba(232,198,119,0.44)',
    glowMid: 'rgba(93,138,102,0.24)',
    moonFill: '#E5BE6C',
    moonLight: '#FFF7DA',
    moonShadow: '#7A5B22',
    eyeColor: '#18241A',
    blush: '#EE957C',
  },
  cozy: {
    sphere: ['#FFF1E6', '#EEAD8A', '#C46C50', '#5A2A1E'],
    bands: ['#FFE8DA', '#9E533B', '#F7C9B0', '#7D3E2D', '#472118'],
    rimBounce: '#FCE6C9',
    rimStroke: '#FFD9C2',
    ringBack: ['#9E5C4D', '#F2B8A6', '#D99482', '#F7E3CC'],
    ringFront: ['#C97D6A', '#FFE3D8', '#F2B099', '#A86252', '#F5DFC6'],
    ringLip: '#FFF4ED',
    glowCore: 'rgba(247,191,158,0.48)',
    glowMid: 'rgba(246,228,200,0.22)',
    moonFill: '#F7E8D2',
    moonLight: '#FFFFFF',
    moonShadow: '#B59B7C',
    eyeColor: '#361912',
    blush: '#F26F7D',
  },
};

export const SaturnAvatar: React.FC<SaturnAvatarProps> = ({
  size = 'md',
  state = 'idle',
  avatarVariant = 'classic',
  mood = 'calm',
  ambientGlow = true,
  className = '',
  moment = 'none',
  liteEffects = false,
  interactive = false,
  orbitMoon = false,
  landing = false,
  onTapPurr,
  onReaction,
  onSleepNotice,
}) => {
  const uid = useId().replace(/:/g, '');
  const dims = SIZE_MAP[size];
  const palette = PALETTES[avatarVariant] ?? PALETTES.classic;

  const rootRef = useRef<HTMLSpanElement | null>(null);
  const strokeDistanceRef = useRef(0);
  const lastPointerRef = useRef<{ x: number; y: number } | null>(null);
  const momentTimerRef = useRef<number | null>(null);
  const sleepTimerRef = useRef<number | null>(null);
  const idleTimerRef = useRef<number | null>(null);
  const tapCountRef = useRef(0);
  const lastTapMsRef = useRef(0);

  const [localMoment, setLocalMoment] = useState<SaturnReaction>('none');
  const [eyeOffset, setEyeOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [showSleepingBubble, setShowSleepingBubble] = useState(false);

  const clearMomentTimer = () => {
    if (momentTimerRef.current !== null) {
      window.clearTimeout(momentTimerRef.current);
      momentTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      clearMomentTimer();
      if (sleepTimerRef.current !== null) window.clearTimeout(sleepTimerRef.current);
      if (idleTimerRef.current !== null) window.clearTimeout(idleTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (liteEffects || moment === 'focus' || moment === 'nightcap') {
      if (idleTimerRef.current !== null) {
        window.clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
      setLocalMoment('none');
      setEyeOffset({ x: 0, y: 0 });
      return;
    }
    if (!interactive) return;

    const resetIdleTimer = () => {
      if (idleTimerRef.current !== null) window.clearTimeout(idleTimerRef.current);
      setLocalMoment((prev) => {
        if (prev === 'nap') {
          clearMomentTimer();
          momentTimerRef.current = window.setTimeout(() => setLocalMoment('none'), 520);
          return 'wake';
        }
        return prev;
      });
      idleTimerRef.current = window.setTimeout(() => {
        setLocalMoment((prev) => (prev === 'none' ? 'nap' : prev));
      }, 34_000);
    };

    const handleGlobalMove = (ev: PointerEvent) => {
      if (!rootRef.current) return;
      const rect = rootRef.current.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = ev.clientX - cx;
      const dy = ev.clientY - cy;
      const dist = Math.hypot(dx, dy) || 1;
      const maxPull = 2.15;
      setEyeOffset({
        x: Math.max(-maxPull, Math.min(maxPull, (dx / Math.max(dist, 42)) * maxPull)),
        y: Math.max(-maxPull, Math.min(maxPull, (dy / Math.max(dist, 42)) * maxPull)),
      });
    };

    resetIdleTimer();
    window.addEventListener('pointerdown', resetIdleTimer, { passive: true });
    window.addEventListener('pointermove', handleGlobalMove, { passive: true });
    return () => {
      if (idleTimerRef.current !== null) window.clearTimeout(idleTimerRef.current);
      window.removeEventListener('pointerdown', resetIdleTimer);
      window.removeEventListener('pointermove', handleGlobalMove);
    };
  }, [interactive, liteEffects, moment]);

  const effectiveMoment: SaturnReaction = liteEffects
    ? 'none'
    : localMoment !== 'none'
      ? localMoment
      : moment;

  const effectiveMood: SaturnMood =
    effectiveMoment === 'dizzy'
      ? 'dizzy'
      : effectiveMoment === 'pout'
        ? 'pouty'
        : effectiveMoment === 'startled'
          ? 'startled'
          : effectiveMoment === 'stroke'
            ? 'shy'
            : effectiveMoment === 'play' || effectiveMoment === 'flip'
              ? 'playful'
              : effectiveMoment === 'treat' || effectiveMoment === 'tap' || effectiveMoment === 'wave'
                ? 'happy'
                : effectiveMoment === 'allDone'
                  ? 'excited'
                  : effectiveMoment === 'taskDone'
                    ? 'proud'
                    : effectiveMoment === 'nap' || effectiveMoment === 'nightcap' || effectiveMoment === 'yawn'
                      ? 'sleepy'
                      : effectiveMoment === 'focus'
                        ? 'focused'
                        : mood;

  const handleTap = useCallback(() => {
    if (!interactive) return;
    if (liteEffects) {
      setShowSleepingBubble(true);
      if (sleepTimerRef.current !== null) window.clearTimeout(sleepTimerRef.current);
      sleepTimerRef.current = window.setTimeout(() => setShowSleepingBubble(false), 2400);
      onSleepNotice?.();
      return;
    }

    const nowMs = Date.now();
    const elapsed = lastTapMsRef.current > 0 ? nowMs - lastTapMsRef.current : 9999;
    lastTapMsRef.current = nowMs;

    const wasDizzyOrPouty = localMoment === 'dizzy' || localMoment === 'pout';
    const res = resolveTapReaction(tapCountRef.current, elapsed, wasDizzyOrPouty);
    tapCountRef.current = res.nextCount;

    clearMomentTimer();
    setLocalMoment(res.reaction);
    if (res.reaction === 'tap') {
      onTapPurr?.();
    }
    onReaction?.(res.reaction);
    momentTimerRef.current = window.setTimeout(() => {
      setLocalMoment('none');
    }, res.durationMs || reactionToDurationMs(res.reaction) || 1050);
  }, [interactive, liteEffects, localMoment, onReaction, onSleepNotice, onTapPurr]);

  const handlePointerMoveStroke = useCallback(
    (ev: React.PointerEvent<HTMLSpanElement>) => {
      if (!interactive || liteEffects) return;
      if (lastPointerRef.current) {
        const d = Math.hypot(
          ev.clientX - lastPointerRef.current.x,
          ev.clientY - lastPointerRef.current.y,
        );
        strokeDistanceRef.current += d;
        if (strokeDistanceRef.current > 44) {
          strokeDistanceRef.current = 0;
          clearMomentTimer();
          setLocalMoment('stroke');
          onReaction?.('stroke');
          momentTimerRef.current = window.setTimeout(() => {
            setLocalMoment('none');
          }, 2200);
        }
      }
      lastPointerRef.current = { x: ev.clientX, y: ev.clientY };
    },
    [interactive, liteEffects, onReaction],
  );

  const handlePointerLeave = useCallback(() => {
    lastPointerRef.current = null;
    strokeDistanceRef.current = 0;
  }, []);

  const bodyAnimClass = liteEffects
    ? ''
    : landing
      ? 'saturn-land-anim'
      : effectiveMoment === 'dizzy'
        ? 'saturn-moment-dizzy'
        : effectiveMoment === 'pout'
          ? 'saturn-moment-pout'
          : effectiveMoment === 'flip'
            ? 'saturn-moment-flip'
            : effectiveMoment === 'play'
              ? 'saturn-moment-play'
              : effectiveMoment === 'treat'
                ? 'saturn-moment-treat'
                : effectiveMoment === 'wave'
                  ? 'saturn-moment-wave'
                  : effectiveMoment === 'stroke'
                    ? 'saturn-moment-stroke'
                    : effectiveMoment === 'startled'
                      ? 'saturn-moment-startled'
                      : effectiveMoment === 'tap'
                        ? 'saturn-moment-tap'
                        : effectiveMoment === 'taskDone'
                          ? 'saturn-moment-taskDone'
                          : effectiveMoment === 'allDone'
                            ? 'saturn-moment-allDone'
                            : effectiveMoment === 'yawn'
                              ? 'saturn-moment-yawn'
                              : effectiveMoment === 'wake'
                                ? 'saturn-moment-wake'
                                : effectiveMoment === 'focus'
                                  ? ''
                                  : state === 'thinking'
                                    ? 'saturn-body-thinking'
                                    : state === 'speaking'
                                      ? 'saturn-body-speaking'
                                      : effectiveMoment === 'nap' || effectiveMoment === 'nightcap'
                                        ? ''
                                        : effectiveMood === 'excited'
                                          ? 'saturn-mood-excited'
                                          : effectiveMood === 'proud'
                                            ? 'saturn-mood-proud'
                                            : effectiveMood === 'playful'
                                              ? 'saturn-mood-playful'
                                              : effectiveMood === 'shy'
                                                ? 'saturn-mood-shy'
                                                : 'saturn-mood-idle-f8';

  const haloAnimClass =
    liteEffects || effectiveMoment === 'focus'
      ? ''
      : state === 'thinking'
        ? 'saturn-halo-thinking'
        : state === 'speaking'
          ? 'saturn-halo-speaking'
          : 'saturn-halo-idle';

  const showEyes = size !== 'xs';
  const isDizzy = effectiveMood === 'dizzy';
  const isPouty = effectiveMood === 'pouty';
  const isStartled = effectiveMood === 'startled';
  const isShy = effectiveMood === 'shy';
  const isProud = effectiveMood === 'proud' || effectiveMood === 'excited';
  const isHappy =
    effectiveMood === 'happy' || effectiveMood === 'playful' || effectiveMood === 'excited';
  const eyesClosed =
    liteEffects ||
    effectiveMoment === 'stroke' ||
    effectiveMoment === 'nap' ||
    effectiveMoment === 'nightcap' ||
    effectiveMoment === 'yawn';
  const showBlush =
    showEyes &&
    !liteEffects &&
    (isShy || isHappy || isPouty || effectiveMoment === 'treat' || effectiveMoment === 'tap');
  const showHeadphones = moment === 'focus' && size !== 'xs';
  const showNightcap = moment === 'nightcap' && size !== 'xs';
  const showHeart =
    !liteEffects && (effectiveMoment === 'tap' || effectiveMoment === 'stroke') && size !== 'xs';
  const showStars =
    !liteEffects &&
    (effectiveMoment === 'allDone' ||
      effectiveMoment === 'taskDone' ||
      effectiveMoment === 'dizzy' ||
      effectiveMoment === 'play' ||
      effectiveMoment === 'treat' ||
      effectiveMood === 'proud') &&
    size !== 'xs';
  const showZzz =
    !liteEffects &&
    (effectiveMoment === 'nap' || effectiveMoment === 'nightcap' || effectiveMood === 'sleepy') &&
    size !== 'xs';
  const showTreat = !liteEffects && effectiveMoment === 'treat' && size !== 'xs';
  const showPuff = !liteEffects && (effectiveMoment === 'pout' || isPouty) && size !== 'xs';

  const sphereId = `sat-sphere-${uid}`;
  const clipId = `sat-clip-${uid}`;
  const ringBackId = `sat-ring-back-${uid}`;
  const ringFrontId = `sat-ring-front-${uid}`;
  const glowId = `sat-glow-${uid}`;
  const bandShadeId = `sat-shade-${uid}`;
  const rimId = `sat-rim-${uid}`;
  const moonId = `sat-moon-${uid}`;
  const glassId = `sat-glass-${uid}`;

  return (
    <span
      ref={rootRef}
      data-testid={interactive ? 'saturn-interactive' : undefined}
      data-avatar={avatarVariant}
      data-mood={effectiveMood}
      onClick={interactive ? handleTap : undefined}
      onPointerMove={interactive ? handlePointerMoveStroke : undefined}
      onPointerLeave={interactive ? handlePointerLeave : undefined}
      onKeyDown={
        interactive
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleTap();
              }
            }
          : undefined
      }
      role={interactive ? 'button' : undefined}
      tabIndex={interactive ? 0 : undefined}
      aria-label={interactive ? `Saturn companion (${avatarVariant}, ${effectiveMood})` : undefined}
      className={`relative inline-flex shrink-0 items-center justify-center select-none ${dims.box} ${
        interactive
          ? 'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#174026] dark:focus-visible:ring-[#EAC572] rounded-full'
          : ''
      } ${className}`}
      aria-hidden={interactive ? undefined : true}
    >
      {ambientGlow && size !== 'xs' && (
        <span
          className={`pointer-events-none absolute -inset-2.5 rounded-full blur-md ${haloAnimClass}`}
          style={{
            background: `radial-gradient(circle, ${palette.glowCore} 0%, ${palette.glowMid} 52%, transparent 74%)`,
          }}
        />
      )}

      {showSleepingBubble && liteEffects && (
        <span
          data-testid="saturn-sleeping-notice"
          className={`pointer-events-none absolute top-full mt-1.5 z-40 whitespace-nowrap rounded-lg px-2.5 py-1 text-[11px] font-medium bg-[#151F19] text-[#FAF3E8] dark:bg-[#232832] dark:text-[#F5DC9B] border border-[#D9B568]/35 shadow-md ${
            size === 'lg' ? 'left-1/2 -translate-x-1/2' : 'left-0'
          }`}
        >
          Saturn is sleeping...
        </span>
      )}

      {showHeart && (
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          className="pointer-events-none absolute -top-2 right-0 w-3.5 h-3.5 z-20 saturn-float-heart fill-[#F06F7B]"
        >
          <path d="M8 14s-5.5-3.4-5.5-7.2C2.5 4.7 4.2 3.2 6 3.2c1 0 1.6.5 2 1.2.4-.7 1-1.2 2-1.2 1.8 0 3.5 1.5 3.5 3.6C13.5 10.6 8 14 8 14z" />
        </svg>
      )}

      {showStars && (
        <>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -top-1.5 -left-1 text-[11px] text-[#F2CA66] z-20 saturn-float-star"
          >
            ✦
          </span>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -top-2 right-0 text-[10px] text-[#6AD69A] z-20 saturn-float-star"
          >
            ✧
          </span>
        </>
      )}

      {showTreat && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-1 right-1 text-[12px] text-[#F9D676] z-30 saturn-float-treat"
        >
          ★
        </span>
      )}

      {showPuff && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-1 left-0 text-[10px] font-bold text-[#F08A77] z-30 saturn-float-puff"
        >
          ~
        </span>
      )}

      {isStartled && !liteEffects && size !== 'xs' && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-2.5 right-0 font-display text-[13px] font-bold text-[#F2CA66] z-30 saturn-float-star"
        >
          !
        </span>
      )}

      {showZzz && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-1.5 right-0 font-mono text-[10px] font-semibold text-[#E8C87A] z-20 saturn-float-zzz"
        >
          z
        </span>
      )}

      <svg
        viewBox="0 0 120 120"
        width={dims.px}
        height={dims.px}
        className={`relative z-10 overflow-visible ${bodyAnimClass}`}
        role="img"
      >
        <defs>
          <radialGradient id={glowId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={palette.ringLip} stopOpacity="0.45" />
            <stop offset="56%" stopColor={palette.rimBounce} stopOpacity="0.16" />
            <stop offset="100%" stopColor={palette.rimBounce} stopOpacity="0" />
          </radialGradient>

          {/* True 3D volumetric sphere shading */}
          <radialGradient id={sphereId} cx="30%" cy="26%" r="76%">
            <stop offset="0%" stopColor={palette.sphere[0]} />
            <stop offset="28%" stopColor={palette.sphere[1]} />
            <stop offset="65%" stopColor={palette.sphere[2]} />
            <stop offset="100%" stopColor={palette.sphere[3]} />
          </radialGradient>

          <radialGradient id={rimId} cx="78%" cy="76%" r="48%">
            <stop offset="0%" stopColor={palette.rimBounce} stopOpacity="0.34" />
            <stop offset="65%" stopColor={palette.rimBounce} stopOpacity="0.06" />
            <stop offset="100%" stopColor={palette.rimBounce} stopOpacity="0" />
          </radialGradient>

          <linearGradient id={bandShadeId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.22" />
            <stop offset="48%" stopColor="#000000" stopOpacity="0.04" />
            <stop offset="100%" stopColor="#0C0F14" stopOpacity="0.62" />
          </linearGradient>

          <linearGradient id={ringBackId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={palette.ringBack[0]} stopOpacity="0.3" />
            <stop offset="30%" stopColor={palette.ringBack[1]} stopOpacity="0.82" />
            <stop offset="65%" stopColor={palette.ringBack[2]} stopOpacity="0.6" />
            <stop offset="100%" stopColor={palette.ringBack[3]} stopOpacity="0.34" />
          </linearGradient>

          <linearGradient id={ringFrontId} x1="0%" y1="0%" x2="100%" y2="12%">
            <stop offset="0%" stopColor={palette.ringFront[0]} stopOpacity="0.82" />
            <stop offset="24%" stopColor={palette.ringFront[1]} stopOpacity="0.98" />
            <stop offset="52%" stopColor={palette.ringFront[2]} stopOpacity="0.95" />
            <stop offset="78%" stopColor={palette.ringFront[3]} stopOpacity="0.86" />
            <stop offset="100%" stopColor={palette.ringFront[4]} stopOpacity="0.68" />
          </linearGradient>

          <radialGradient id={moonId} cx="32%" cy="28%" r="72%">
            <stop offset="0%" stopColor={palette.moonLight} />
            <stop offset="42%" stopColor={palette.moonFill} />
            <stop offset="100%" stopColor={palette.moonShadow} />
          </radialGradient>

          <linearGradient id={glassId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.72" />
            <stop offset="50%" stopColor="#8DE5FF" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#2B6791" stopOpacity="0.58" />
          </linearGradient>

          <clipPath id={clipId}>
            <circle cx="60" cy="60" r="27" />
          </clipPath>
        </defs>

        <circle cx="60" cy="60" r="46" fill={`url(#${glowId})`} />

        {size === 'lg' && (
          <g className="fill-[#F8EED3] opacity-80">
            <circle cx="15" cy="24" r="1.5" />
            <circle cx="102" cy="20" r="1.2" />
            <circle cx="109" cy="84" r="1.4" />
            <circle cx="18" cy="95" r="1.1" opacity="0.68" />
            <circle cx="88" cy="13" r="0.9" opacity="0.58" />
            <circle cx="28" cy="16" r="0.85" opacity="0.62" />
          </g>
        )}

        <g transform="rotate(-16 60 60)">
          {/* Back ring arc */}
          <path
            d="M 7 60 A 53 15.8 0 0 1 113 60"
            fill="none"
            stroke={`url(#${ringBackId})`}
            strokeWidth={size === 'xs' ? 6 : 8.5}
            strokeLinecap="round"
          />
          <path
            d="M 15.5 60 A 44.5 12.8 0 0 1 104.5 60"
            fill="none"
            stroke="#16120D"
            strokeOpacity="0.52"
            strokeWidth={size === 'xs' ? 1 : 1.8}
          />
          <path
            d="M 21 60 A 39 10.6 0 0 1 99 60"
            fill="none"
            stroke={palette.ringLip}
            strokeOpacity="0.45"
            strokeWidth={size === 'xs' ? 1.6 : 2.6}
          />

          {/* Planet base sphere */}
          <circle cx="60" cy="60" r="27" fill={`url(#${sphereId})`} />

          {/* Atmospheric bands, cast shadow, specular & bounced rim */}
          <g clipPath={`url(#${clipId})`}>
            <ellipse cx="60" cy="41.5" rx="35" ry="5.5" fill={palette.bands[0]} opacity="0.3" />
            <ellipse cx="60" cy="50.5" rx="35" ry="4.6" fill={palette.bands[1]} opacity="0.28" />
            <ellipse cx="60" cy="60" rx="35" ry="6.2" fill={palette.bands[2]} opacity="0.32" />
            <ellipse cx="60" cy="70.5" rx="35" ry="5.2" fill={palette.bands[3]} opacity="0.34" />
            <ellipse cx="60" cy="80.5" rx="35" ry="5.8" fill={palette.bands[4]} opacity="0.4" />
            {/* Ring cast shadow across planet */}
            <path
              d="M 28 57 Q 60 67.5 92 57 L 92 62.5 Q 60 72.5 28 62.5 Z"
              fill="#191108"
              opacity="0.28"
            />
            {/* Cool bounced rim glow on lower-right limb */}
            <circle cx="60" cy="60" r="27" fill={`url(#${rimId})`} />
            {/* Directional limb terminator shadow */}
            <circle cx="60" cy="60" r="27" fill={`url(#${bandShadeId})`} />
            {/* Crisp glossy cartoon specular highlight */}
            <ellipse
              cx="45.5"
              cy="43"
              rx="10"
              ry="6"
              transform="rotate(-28 45.5 43)"
              fill="#FFFFFF"
              opacity="0.34"
            />
            <circle cx="40.5" cy="49.5" r="2.1" fill="#FFFFFF" opacity="0.28" />
          </g>

          {/* Outer luminous rim stroke */}
          <circle
            cx="60"
            cy="60"
            r="27"
            fill="none"
            stroke={palette.rimStroke}
            strokeOpacity="0.42"
            strokeWidth="0.95"
          />

          {/* Cozy Avatar Knit Scarf (sits neatly along lower equator) */}
          {avatarVariant === 'cozy' && size !== 'xs' && (
            <g transform="rotate(16 60 60)">
              <path
                d="M 35 67 Q 60 76 85 67 L 83 75 Q 60 84 37 75 Z"
                fill="#F7E8D2"
                stroke="#B89474"
                strokeWidth="0.9"
              />
              <path d="M 42 70 Q 44 74 43 76.5 M 52 72.5 Q 53 76 52 78.5 M 62 73 Q 63 77 62 79.5 M 72 71.5 Q 73 75 72 77.5" stroke="#D9A88F" strokeWidth="1.2" strokeLinecap="round" opacity="0.8" />
              {/* Dangling scarf tail */}
              <path d="M 71 73 L 76 87 L 83 85 L 78 71 Z" fill="#F2DEC2" stroke="#B89474" strokeWidth="0.85" />
              <line x1="74" y1="81" x2="81" y2="79" stroke="#D98C6C" strokeWidth="1.6" />
              <path d="M 76.5 87 L 75.5 91 M 79.5 86 L 79 90.5 M 82.5 85 L 82.5 89.5" stroke="#F7E8D2" strokeWidth="1.3" strokeLinecap="round" />
            </g>
          )}

          {/* Scholar Avatar Tiny Quill / Bookmark Crest */}
          {avatarVariant === 'scholar' && size !== 'xs' && (
            <g transform="rotate(16 60 60)">
              <path
                d="M 65 34 Q 77 20 84 22 Q 79 31 69 36 Z"
                fill="#4FA975"
                stroke="#E8C677"
                strokeWidth="0.9"
              />
              <path d="M 66 35 Q 74 27 81 24" fill="none" stroke="#F7E8BE" strokeWidth="0.85" strokeLinecap="round" />
            </g>
          )}

          {/* Expressive Cartoon Face */}
          {showEyes && (
            <g transform="rotate(16 60 60)">
              {/* Rosy blush cheeks */}
              {showBlush && (
                <g opacity={isShy || isPouty ? 0.72 : 0.48}>
                  <ellipse cx="44.5" cy="60.5" rx="4.2" ry="2.2" fill={palette.blush} />
                  <ellipse cx="72.5" cy="60.5" rx="4.2" ry="2.2" fill={palette.blush} />
                </g>
              )}

              {/* Subtle eyebrows for mood swings */}
              {!eyesClosed && !isDizzy && (
                <g
                  stroke={palette.eyeColor}
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  fill="none"
                  opacity="0.72"
                >
                  {isPouty ? (
                    <>
                      <path d="M 48 48.2 L 54.5 50.6" />
                      <path d="M 69 48.2 L 62.5 50.6" />
                    </>
                  ) : isStartled ? (
                    <>
                      <path d="M 48 47.6 Q 51.5 45.2 54.8 47.4" />
                      <path d="M 62.2 47.4 Q 65.5 45.2 69 47.6" />
                    </>
                  ) : isProud ? (
                    <>
                      <path d="M 48.5 49.4 Q 51.8 47.2 55 48.8" />
                      <path d="M 62 48.8 Q 65.2 47.2 68.5 49.4" />
                    </>
                  ) : effectiveMood === 'curious' ? (
                    <>
                      <path d="M 48.5 49.6 Q 51.5 48.2 54.5 49.4" />
                      <path d="M 62.5 48 Q 65.5 46.2 68.8 47.8" />
                    </>
                  ) : null}
                </g>
              )}

              {/* Eyes */}
              {isDizzy ? (
                <g stroke={palette.eyeColor} strokeWidth="1.6" fill="none" strokeLinecap="round">
                  <g className={!liteEffects ? 'saturn-spiral-spin' : ''}>
                    <path d="M 51.5 54.8 m -3.5 0 a 3.5 3.5 0 1 0 7 0 a 2.3 2.3 0 1 0 -4.6 0 a 1.1 1.1 0 1 0 2.2 0" />
                  </g>
                  <g className={!liteEffects ? 'saturn-spiral-spin' : ''}>
                    <path d="M 65.5 54.8 m -3.5 0 a 3.5 3.5 0 1 0 7 0 a 2.3 2.3 0 1 0 -4.6 0 a 1.1 1.1 0 1 0 2.2 0" />
                  </g>
                </g>
              ) : eyesClosed ? (
                <g
                  stroke={palette.eyeColor}
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  fill="none"
                  opacity="0.88"
                >
                  {effectiveMoment === 'stroke' ? (
                    <>
                      <path d="M 48 56.2 Q 51.5 52.2 55 56.2" />
                      <path d="M 62 56.2 Q 65.5 52.2 69 56.2" />
                    </>
                  ) : (
                    <>
                      <path d="M 48.2 55.6 Q 51.5 58 54.8 55.6" />
                      <path d="M 62.2 55.6 Q 65.5 58 68.8 55.6" />
                    </>
                  )}
                </g>
              ) : (
                <g className={!liteEffects ? 'saturn-eye-blink' : ''}>
                  <g transform={`translate(${eyeOffset.x.toFixed(2)} ${eyeOffset.y.toFixed(2)})`}>
                    <ellipse
                      cx="51.5"
                      cy="54.8"
                      rx={isStartled ? 3.5 : 3.1}
                      ry={isStartled ? 4.2 : 3.6}
                      fill={palette.eyeColor}
                    />
                    <ellipse
                      cx="65.5"
                      cy="54.8"
                      rx={isStartled ? 3.5 : 3.1}
                      ry={isStartled ? 4.2 : 3.6}
                      fill={palette.eyeColor}
                    />
                    {/* Dual glossy cartoon catchlights */}
                    <circle cx="50.4" cy="53.3" r="1.2" fill="#FFFFFF" opacity="0.96" />
                    <circle cx="52.6" cy="56.1" r="0.58" fill="#FFFFFF" opacity="0.72" />
                    <circle cx="64.4" cy="53.3" r="1.2" fill="#FFFFFF" opacity="0.96" />
                    <circle cx="66.6" cy="56.1" r="0.58" fill="#FFFFFF" opacity="0.72" />
                  </g>
                </g>
              )}

              {/* Scholar Round Brass Spectacles (sits nicely over eyes) */}
              {avatarVariant === 'scholar' && (
                <g fill="none" stroke="#E8C677" strokeWidth="1.45">
                  <circle cx="51.5" cy="55" r="5.6" fill="rgba(255,250,230,0.12)" />
                  <circle cx="65.5" cy="55" r="5.6" fill="rgba(255,250,230,0.12)" />
                  <path d="M 57.1 54.6 Q 58.5 53.2 59.9 54.6" />
                  <path d="M 45.9 54.4 L 36 53.2" strokeWidth="1.2" />
                  <path d="M 71.1 54.4 L 81 53.2" strokeWidth="1.2" />
                </g>
              )}

              {/* Expressive Mouth */}
              {effectiveMoment === 'yawn' ? (
                <ellipse cx="58.5" cy="62.2" rx="3" ry="3.8" fill={palette.eyeColor} opacity="0.78" />
              ) : isDizzy ? (
                <path
                  d="M 54.5 62.6 Q 56.5 60.5 58.5 62.6 T 62.5 62.6"
                  fill="none"
                  stroke={palette.eyeColor}
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              ) : isPouty ? (
                <path
                  d="M 55.2 63.4 Q 58.5 60.4 61.8 63.4"
                  fill="none"
                  stroke={palette.eyeColor}
                  strokeWidth="1.65"
                  strokeLinecap="round"
                />
              ) : isStartled ? (
                <ellipse cx="58.5" cy="62.5" rx="2.4" ry="2.9" fill={palette.eyeColor} opacity="0.82" />
              ) : effectiveMoment === 'treat' || effectiveMoment === 'allDone' || effectiveMoment === 'play' ? (
                <path
                  d="M 54.2 60.6 Q 58.5 66.2 62.8 60.6 Z"
                  fill="#9E3B3B"
                  stroke={palette.eyeColor}
                  strokeWidth="1.15"
                  strokeLinejoin="round"
                />
              ) : isHappy || isProud || effectiveMoment === 'tap' || effectiveMoment === 'taskDone' || effectiveMoment === 'wave' ? (
                <path
                  d="M 54.8 60.8 Q 58.5 64.5 62.2 60.8"
                  fill="none"
                  stroke={palette.eyeColor}
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  opacity="0.85"
                />
              ) : (
                <path
                  d="M 56.2 61.4 Q 58.5 62.8 60.8 61.4"
                  fill="none"
                  stroke={palette.eyeColor}
                  strokeWidth="1.35"
                  strokeLinecap="round"
                  opacity="0.62"
                />
              )}
            </g>
          )}

          {/* Astro Avatar Metallic Pilot Goggles perched on forehead */}
          {avatarVariant === 'astro' && size !== 'xs' && !showNightcap && (
            <g transform="rotate(16 60 60)">
              <path
                d="M 35 46 Q 60 39 85 46"
                fill="none"
                stroke="#334155"
                strokeWidth="3.2"
                strokeLinecap="round"
              />
              <circle cx="50.5" cy="43.5" r="6.2" fill={`url(#${glassId})`} stroke="#E2E8F0" strokeWidth="1.6" />
              <circle cx="67.5" cy="43.5" r="6.2" fill={`url(#${glassId})`} stroke="#E2E8F0" strokeWidth="1.6" />
              <path d="M 56.7 43.2 L 61.3 43.2" stroke="#94A3B8" strokeWidth="2.2" />
              <path d="M 47.5 41.2 L 50.5 39.8" stroke="#FFFFFF" strokeWidth="1.2" strokeLinecap="round" opacity="0.85" />
              <path d="M 64.5 41.2 L 67.5 39.8" stroke="#FFFFFF" strokeWidth="1.2" strokeLinecap="round" opacity="0.85" />
            </g>
          )}

          {/* Cozy Headphones for Focus Timer */}
          {showHeadphones && (
            <g transform="rotate(16 60 60)">
              <path
                d="M 33 56 A 27 28 0 0 1 87 56"
                fill="none"
                stroke="#174026"
                strokeWidth="3.4"
                strokeLinecap="round"
              />
              <rect x="28.5" y="50.5" width="7.5" height="13" rx="3.2" fill="#2B6B46" stroke="#F0D07D" strokeWidth="1.15" />
              <rect x="84" y="50.5" width="7.5" height="13" rx="3.2" fill="#2B6B46" stroke="#F0D07D" strokeWidth="1.15" />
            </g>
          )}

          {/* Cozy Nightcap for Late Night Dark Oak */}
          {showNightcap && (
            <g transform="rotate(16 60 60)">
              <path
                d="M 41 40 Q 54 13 83 27 L 72 41 Z"
                fill="#1D354A"
                stroke="#E8C677"
                strokeWidth="1.1"
              />
              <rect x="39.5" y="37" width="36" height="6.2" rx="3.1" fill="#F8F1E4" opacity="0.96" />
              <circle cx="83.5" cy="27.5" r="3.6" fill="#F8F1E4" />
            </g>
          )}

          {/* Front ring arc with sculpted Cassini gap & dust glint */}
          <path
            d="M 7 60 A 53 15.8 0 0 0 113 60"
            fill="none"
            stroke={`url(#${ringFrontId})`}
            strokeWidth={size === 'xs' ? 6 : 8.5}
            strokeLinecap="round"
          />
          <path
            d="M 15.5 60 A 44.5 12.8 0 0 0 104.5 60"
            fill="none"
            stroke="#140F0A"
            strokeOpacity="0.62"
            strokeWidth={size === 'xs' ? 1 : 1.85}
          />
          <path
            d="M 21 60 A 39 10.6 0 0 0 99 60"
            fill="none"
            stroke={palette.ringLip}
            strokeOpacity="0.58"
            strokeWidth={size === 'xs' ? 1.5 : 2.5}
          />
        </g>

        {/* Cratered 3D Orbiting Moon (or tiny satellite for Astro!) */}
        {(size === 'md' || size === 'lg') && (
          <g
            className={
              !liteEffects && (effectiveMoment === 'taskDone' || effectiveMoment === 'allDone' || effectiveMoment === 'play')
                ? 'saturn-moon-loop'
                : !liteEffects && (effectiveMood === 'excited' || effectiveMood === 'playful')
                  ? 'saturn-moon-orbit-fast'
                  : orbitMoon && !liteEffects
                    ? 'saturn-moon-orbit-slow'
                    : state === 'thinking' && !liteEffects
                      ? 'saturn-body-speaking'
                      : ''
            }
          >
            {avatarVariant === 'astro' ? (
              <g transform="translate(101 35)">
                <rect x="-2.4" y="-2.4" width="4.8" height="4.8" rx="1" fill="#E2E8F0" stroke="#334155" strokeWidth="0.7" />
                <line x1="-6.8" y1="0" x2="-2.4" y2="0" stroke="#7BDFF2" strokeWidth="1.6" />
                <line x1="2.4" y1="0" x2="6.8" y2="0" stroke="#7BDFF2" strokeWidth="1.6" />
                <circle cx="0" cy="-4.6" r="0.9" fill="#FBBF24" />
              </g>
            ) : (
              <>
                <circle cx="101" cy="36" r={size === 'lg' ? 4.8 : 3.6} fill={`url(#${moonId})`} />
                <circle cx="102.2" cy="37.2" r={size === 'lg' ? 1.15 : 0.85} fill={palette.moonShadow} opacity="0.45" />
                <circle cx="99.6" cy="34.5" r={size === 'lg' ? 1.55 : 1.15} fill="#FFFFFF" opacity="0.78" />
              </>
            )}
          </g>
        )}
      </svg>
    </span>
  );
};
