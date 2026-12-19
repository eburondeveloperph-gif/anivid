'use client';

import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import { db } from './config';
import { handleFirestoreError, OperationType } from './errors';

const ID_PATTERN = /^[a-zA-Z0-9_\-]+$/;
const VALID_FORMATS = new Set(['short', 'reel', 'long'] as const);
const VALID_FPS = new Set([30, 60] as const);
const VALID_VOICE_SERVERS = new Set(['Voicebox', 'ZONOS', 'FinalVoice'] as const);

export type EpisodeFormat = 'short' | 'reel' | 'long';
export type VoiceServerChoice = 'Voicebox' | 'ZONOS' | 'FinalVoice';

export interface CloudEpisodeRecord {
  id: string;
  ownerId: string;
  title: string;
  format: EpisodeFormat;
  fps: 30 | 60;
  yaml: string;
  driveFileId?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface CloudRoadmapRecord {
  ownerId: string;
  completedTaskIds: string[];
  voiceServer: VoiceServerChoice;
  stickmanSource: string;
  githubOrg: string;
  updatedAt?: Timestamp | null;
}

function sanitizeId(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/[^a-zA-Z0-9_\-]/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 128);
  return cleaned && ID_PATTERN.test(cleaned) ? cleaned : `ep-${Date.now()}`;
}

function assertValidOwner(ownerId: string): string {
  const trimmed = ownerId.trim();
  if (!trimmed || trimmed.length > 128 || !ID_PATTERN.test(trimmed)) {
    throw new Error('Invalid owner identity for Firestore write.');
  }
  return trimmed;
}

function normalizeDriveFileId(driveFileId?: string): string | undefined {
  if (!driveFileId) return undefined;
  const trimmed = driveFileId.trim();
  if (!trimmed || trimmed.length > 128 || !ID_PATTERN.test(trimmed)) {
    return undefined;
  }
  return trimmed;
}

export async function listEpisodes(ownerId: string): Promise<CloudEpisodeRecord[]> {
  const uid = assertValidOwner(ownerId);
  const path = 'episodes';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      limit(50)
    );
    const snapshot = await getDocs(q);
    return snapshot.docs
      .map((d) => {
        const data = d.data() as Omit<CloudEpisodeRecord, 'id'>;
        return {
          id: d.id,
          ownerId: data.ownerId,
          title: data.title,
          format: data.format,
          fps: data.fps,
          yaml: data.yaml,
          driveFileId: data.driveFileId,
          createdAt: data.createdAt ?? null,
          updatedAt: data.updatedAt ?? null,
        };
      })
      .sort((a, b) => {
        const ta = a.updatedAt?.toMillis?.() ?? 0;
        const tb = b.updatedAt?.toMillis?.() ?? 0;
        return tb - ta;
      });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveNewEpisode(input: {
  ownerId: string;
  id?: string;
  title: string;
  format: EpisodeFormat;
  fps: number;
  yaml: string;
  driveFileId?: string;
}): Promise<string> {
  const ownerId = assertValidOwner(input.ownerId);
  const episodeId = sanitizeId(input.id ?? `ep-${Date.now()}`);
  const title = input.title.trim().slice(0, 160) || 'Untitled Episode';
  const format: EpisodeFormat = VALID_FORMATS.has(input.format) ? input.format : 'short';
  const fps: 30 | 60 = VALID_FPS.has(input.fps as 30 | 60) ? (input.fps as 30 | 60) : 30;
  const yaml = input.yaml.slice(0, 65536);
  if (!yaml.trim()) {
    throw new Error('Cannot save an empty episode.yaml.');
  }

  const driveFileId = normalizeDriveFileId(input.driveFileId);
  const payload: Record<string, unknown> = {
    ownerId,
    title,
    format,
    fps,
    yaml,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (driveFileId) {
    payload.driveFileId = driveFileId;
  }

  const path = `episodes/${episodeId}`;
  try {
    await setDoc(doc(db, 'episodes', episodeId), payload);
    return episodeId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateEpisodeDoc(
  episodeId: string,
  patch: {
    title: string;
    format: EpisodeFormat;
    fps: number;
    yaml: string;
    driveFileId?: string;
  }
): Promise<void> {
  const safeId = sanitizeId(episodeId);
  const path = `episodes/${safeId}`;
  const payload: Record<string, unknown> = {
    title: patch.title.trim().slice(0, 160) || 'Untitled Episode',
    format: VALID_FORMATS.has(patch.format) ? patch.format : 'short',
    fps: VALID_FPS.has(patch.fps as 30 | 60) ? patch.fps : 30,
    yaml: patch.yaml.slice(0, 65536),
    updatedAt: serverTimestamp(),
  };
  const driveFileId = normalizeDriveFileId(patch.driveFileId);
  if (driveFileId) {
    payload.driveFileId = driveFileId;
  }

  try {
    await updateDoc(doc(db, 'episodes', safeId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteEpisodeDoc(episodeId: string): Promise<void> {
  const safeId = sanitizeId(episodeId);
  const path = `episodes/${safeId}`;
  try {
    await deleteDoc(doc(db, 'episodes', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadRoadmapState(ownerId: string): Promise<CloudRoadmapRecord | null> {
  const uid = assertValidOwner(ownerId);
  const path = `roadmapStates/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'roadmapStates', uid));
    if (!snap.exists()) return null;
    const data = snap.data() as CloudRoadmapRecord;
    return {
      ownerId: data.ownerId,
      completedTaskIds: Array.isArray(data.completedTaskIds)
        ? data.completedTaskIds.slice(0, 100)
        : [],
      voiceServer: VALID_VOICE_SERVERS.has(data.voiceServer) ? data.voiceServer : 'Voicebox',
      stickmanSource: String(data.stickmanSource ?? '').slice(0, 120),
      githubOrg: String(data.githubOrg ?? '').slice(0, 120),
      updatedAt: data.updatedAt ?? null,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveRoadmapState(input: {
  ownerId: string;
  completedTaskIds: string[];
  voiceServer: string;
  stickmanSource: string;
  githubOrg: string;
}): Promise<void> {
  const ownerId = assertValidOwner(input.ownerId);
  const path = `roadmapStates/${ownerId}`;
  const completedTaskIds = input.completedTaskIds
    .filter((id): id is string => typeof id === 'string' && id.length > 0)
    .map((id) => id.slice(0, 64))
    .slice(0, 100);
  const voiceServer: VoiceServerChoice = VALID_VOICE_SERVERS.has(
    input.voiceServer as VoiceServerChoice
  )
    ? (input.voiceServer as VoiceServerChoice)
    : 'Voicebox';

  try {
    await setDoc(doc(db, 'roadmapStates', ownerId), {
      ownerId,
      completedTaskIds,
      voiceServer,
      stickmanSource: input.stickmanSource.slice(0, 120),
      githubOrg: input.githubOrg.slice(0, 120),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function savePrivateProfile(input: {
  ownerId: string;
  email: string | null;
  displayName: string | null;
}): Promise<void> {
  const ownerId = assertValidOwner(input.ownerId);
  const path = `users/${ownerId}/private/profile`;
  try {
    await setDoc(doc(db, 'users', ownerId, 'private', 'profile'), {
      ownerId,
      email: (input.email ?? '').slice(0, 254),
      displayName: (input.displayName ?? '').slice(0, 120),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
