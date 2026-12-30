import fs from 'node:fs';
import path from 'node:path';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import type { XpLedgerEvent } from './xpLedger.ts';
import type { SeasonRecord } from '../src/utils/leaderboard.ts';

export interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId?: string;
}

export type FirestoreAdminState = 'unconfigured' | 'idle' | 'connected' | 'permission_denied' | 'error';

export function loadFirebaseAppletConfig(customPath?: string): FirebaseAppletConfig | null {
  try {
    const configPath = customPath ?? path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(configPath)) return null;
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf8')) as Partial<FirebaseAppletConfig>;
    if (
      !raw ||
      typeof raw.projectId !== 'string' ||
      !raw.projectId.trim() ||
      raw.projectId === 'remixed-project-id'
    ) {
      return null;
    }
    const dbId =
      typeof raw.firestoreDatabaseId === 'string' &&
      raw.firestoreDatabaseId.trim() &&
      raw.firestoreDatabaseId !== 'remixed-firestore-database-id'
        ? raw.firestoreDatabaseId.trim()
        : undefined;
    return {
      projectId: raw.projectId.trim(),
      ...(dbId ? { firestoreDatabaseId: dbId } : {}),
    };
  } catch {
    return null;
  }
}

export function isPermissionDeniedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const rec = err as { code?: unknown; message?: unknown };
  if (rec.code === 7 || rec.code === 'PERMISSION_DENIED' || rec.code === 'permission-denied') {
    return true;
  }
  const msg = typeof rec.message === 'string' ? rec.message : String(err);
  return msg.includes('PERMISSION_DENIED') || msg.includes('Missing or insufficient permissions');
}

export class FirestoreAdminBridge {
  private readonly config: FirebaseAppletConfig | null;
  private db: Firestore | null = null;
  private state: FirestoreAdminState = 'unconfigured';
  private lastError: string | null = null;
  private warnedPermissionDenied = false;

  constructor(customConfigPath?: string) {
    this.config = loadFirebaseAppletConfig(customConfigPath);
    if (!this.config) {
      this.state = 'unconfigured';
      return;
    }
    try {
      const app = getApps().length
        ? getApp()
        : initializeApp({ projectId: this.config.projectId });
      this.db =
        this.config.firestoreDatabaseId && this.config.firestoreDatabaseId !== '(default)'
          ? getFirestore(app, this.config.firestoreDatabaseId)
          : getFirestore(app);
      this.state = 'idle';
    } catch (err) {
      this.state = 'error';
      this.lastError = err instanceof Error ? err.message : String(err);
    }
  }

  public getStatus(): {
    configured: boolean;
    projectId: string | null;
    databaseId: string;
    state: FirestoreAdminState;
    lastError: string | null;
  } {
    return {
      configured: Boolean(this.config && this.db),
      projectId: this.config?.projectId ?? null,
      databaseId: this.config?.firestoreDatabaseId ?? '(default)',
      state: this.state,
      lastError: this.lastError,
    };
  }

  private handleWriteError(op: string, err: unknown): void {
    if (isPermissionDeniedError(err)) {
      this.state = 'permission_denied';
      this.lastError = 'Missing IAM permission (roles/datastore.user) for Firestore Admin SDK.';
      if (!this.warnedPermissionDenied) {
        this.warnedPermissionDenied = true;
        console.warn(
          `[firestore-admin] ${op} returned PERMISSION_DENIED. Grant roles/datastore.user on project ${this.config?.projectId ?? 'unknown'} to enable server-side Firestore sync. Falling back to local XP ledger safely.`,
        );
      }
      return;
    }
    this.state = 'error';
    this.lastError = err instanceof Error ? err.message : String(err);
    console.warn(`[firestore-admin] ${op} failed:`, this.lastError);
  }

  public async probeConnection(): Promise<FirestoreAdminState> {
    if (!this.db) return this.state;
    try {
      await this.db.collection('seasons').limit(1).get();
      this.state = 'connected';
      this.lastError = null;
      return this.state;
    } catch (err) {
      this.handleWriteError('probeConnection', err);
      return this.state;
    }
  }

  public async writeXpEvent(event: XpLedgerEvent): Promise<boolean> {
    if (!this.db) return false;
    const docId = `${event.userId}__${event.eventId}`.slice(0, 128);
    try {
      await this.db
        .collection('xp_events')
        .doc(docId)
        .set({
          eventId: event.eventId,
          userId: event.userId,
          kind: event.kind,
          xpDelta: event.xpDelta,
          dayIso: event.dayIso,
          seasonNumber: event.seasonNumber,
          createdAt: event.createdAt,
        });
      this.state = 'connected';
      this.lastError = null;
      return true;
    } catch (err) {
      this.handleWriteError('writeXpEvent', err);
      return false;
    }
  }

  public async upsertSeason(season: SeasonRecord, endedAt?: string): Promise<boolean> {
    if (!this.db) return false;
    const docId = `season_${Math.max(1, Math.floor(season.number))}`;
    try {
      await this.db
        .collection('seasons')
        .doc(docId)
        .set(
          {
            seasonId: docId,
            number: season.number,
            label: season.label.slice(0, 80),
            isPublic: true,
            startedAt: season.startedAt,
            ...(endedAt ? { endedAt } : {}),
          },
          { merge: true },
        );
      this.state = 'connected';
      this.lastError = null;
      return true;
    } catch (err) {
      this.handleWriteError('upsertSeason', err);
      return false;
    }
  }

  public async upsertLeaderboardSnapshot(snapshot: {
    libraryId: string;
    name: string;
    seasonNumber: number;
    seasonXp: number;
    legacyXp: number;
    rank?: number;
  }): Promise<boolean> {
    if (!this.db) return false;
    try {
      await this.db
        .collection('leaderboard_snapshots')
        .doc(snapshot.libraryId)
        .set(
          {
            memberId: snapshot.libraryId,
            libraryId: snapshot.libraryId,
            displayName: snapshot.name.slice(0, 28),
            seasonNumber: snapshot.seasonNumber,
            seasonXp: Math.max(0, Math.trunc(snapshot.seasonXp)),
            legacyXp: Math.max(0, Math.trunc(snapshot.legacyXp)),
            ...(typeof snapshot.rank === 'number' ? { rank: Math.max(1, Math.trunc(snapshot.rank)) } : {}),
            isPublic: true,
            updatedAt: new Date().toISOString(),
          },
          { merge: true },
        );
      this.state = 'connected';
      this.lastError = null;
      return true;
    } catch (err) {
      this.handleWriteError('upsertLeaderboardSnapshot', err);
      return false;
    }
  }

  public async deleteLeaderboardSnapshot(libraryId: string): Promise<boolean> {
    if (!this.db) return false;
    try {
      await this.db.collection('leaderboard_snapshots').doc(libraryId).delete();
      this.state = 'connected';
      this.lastError = null;
      return true;
    } catch (err) {
      this.handleWriteError('deleteLeaderboardSnapshot', err);
      return false;
    }
  }
}
