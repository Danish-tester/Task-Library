import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyzeRankQuestion, buildRankAnalysisReport } from './rankAnalyst';
import { buildCompanionContext, buildLocalCompanionReply } from './timetable';

test('buildRankAnalysisReport computes tier ETA, daily cap state, and rival gap accurately', () => {
  const report = buildRankAnalysisReport({
    xpSummary: {
      userId: 'LIB-TEST-01',
      seasonNumber: 1,
      seasonXp: 150,
      legacyXp: 420,
      todayIso: '2026-12-30',
      todayXp: 60,
      dailyCap: 160,
      remainingToday: 100,
      recentEvents: [],
    },
    fallbackSeasonXp: 0,
    weeklyXp: 110,
    orbitRank: 2,
    orbitDivision: 'Open Orbit',
    seasonCountdownLabel: '1d 8h left',
    weekCountdownLabel: '4d 8h left',
    topRival: { name: 'Nadia', xp: 470 },
    openGapsCount: 3,
  });

  assert.equal(report.snapshot.seasonXp, 150);
  assert.equal(report.snapshot.legacyXp, 420);
  assert.equal(report.snapshot.remainingToday, 100);
  assert.equal(report.snapshot.batchTitle, 'Explorer');
  assert.equal(report.snapshot.nextTierTitle, 'Scholar');
  assert.equal(report.snapshot.xpToNextTier, 50); // Scholar floor is 200
  assert.equal(report.daysToNextTierAtCap, 1);
  assert.equal(report.snapshot.topRivalGapXp, 320);
  assert.match(report.promptSummary, /Daily Ledger: 60\/160 XP/);
  assert.match(report.promptSummary, /Rival Nadia: 320 XP ahead/);
});

test('buildRankAnalysisReport respects reached 160 XP/day cap', () => {
  const capped = buildRankAnalysisReport({
    xpSummary: {
      userId: 'LIB-CAP-01',
      seasonNumber: 1,
      seasonXp: 300,
      legacyXp: 300,
      todayIso: '2026-12-30',
      todayXp: 160,
      dailyCap: 160,
      remainingToday: 0,
      recentEvents: [],
    },
    fallbackSeasonXp: 0,
    weeklyXp: 160,
    orbitRank: 1,
    seasonCountdownLabel: '1d left',
    weekCountdownLabel: '4d left',
  });

  assert.equal(capped.snapshot.remainingToday, 0);
  assert.equal(capped.suggestedFocusMinutes, 0);
  assert.match(capped.nextBestMove, /cap reached/i);
});

test('analyzeRankQuestion answers cap, legacy, rival, and general rank checks concisely', () => {
  const report = buildRankAnalysisReport({
    xpSummary: {
      userId: 'LIB-TEST-02',
      seasonNumber: 1,
      seasonXp: 210,
      legacyXp: 510,
      todayIso: '2026-12-30',
      todayXp: 40,
      dailyCap: 160,
      remainingToday: 120,
      recentEvents: [],
    },
    fallbackSeasonXp: 0,
    weeklyXp: 90,
    orbitRank: 1,
    seasonCountdownLabel: '1d 8h left',
    weekCountdownLabel: '4d 8h left',
    topRival: { name: 'Bilal', xp: 530 },
  });

  const capReply = analyzeRankQuestion('How much daily cap left today?', report.snapshot, 'buddy');
  assert.match(capReply, /40\/160 XP/);
  assert.match(capReply, /120 XP/);

  const rivalReply = analyzeRankQuestion('How do I catch my rival?', report.snapshot, 'mentor');
  assert.match(rivalReply, /Bilal/);
  assert.match(rivalReply, /320 Season XP/);
  assert.match(rivalReply, /Flight Plan/);

  const legacyReply = analyzeRankQuestion('What is my legacy level?', report.snapshot, 'buddy');
  assert.match(legacyReply, /never resets/i);
});

test('buildLocalCompanionReply reflects Observatory, 48h Universes expiry, and live rankSnapshot', () => {
  const ctx = buildCompanionContext({
    pinnedGoals: [],
    tasks: [],
    activeDateIso: '2026-12-30',
    now: new Date('2026-12-30T10:00:00.000Z'),
  });
  ctx.rankSnapshot = {
    seasonXp: 220,
    legacyXp: 400,
    todayXp: 50,
    remainingToday: 110,
    dailyCap: 160,
    batchTitle: 'Scholar',
    batchRoman: 'VI',
    legacyLevel: 3,
    legacyTitle: 'Wayfarer',
    weeklyXp: 80,
    orbitRank: 1,
    orbitDivision: 'Open Orbit',
    nextTierTitle: 'Archivist',
    xpToNextTier: 180,
    seasonCountdownLabel: '1d 8h left',
    weekCountdownLabel: '4d 8h left',
  };

  const rankReply = buildLocalCompanionReply('Check my rank', ctx);
  assert.match(rankReply, /Scholar/);
  assert.match(rankReply, /50\/160 XP/);

  const profileReply = buildLocalCompanionReply('Where is my library id?', ctx);
  assert.match(profileReply, /Observatory/);

  const uniReply = buildLocalCompanionReply('How do universes and flares work?', ctx);
  assert.match(uniReply, /48 hours/i);
});
