'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Cloud,
  ExternalLink,
  FileCode2,
  FileText,
  Folder,
  FolderPlus,
  HardDrive,
  Loader2,
  LogOut,
  RefreshCw,
  Save,
  Search,
  Trash2,
  Upload,
  AlertTriangle,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { TimelineData } from '@/lib/studio/schema';
import { generateAss, generateSrt, type CaptionPage } from '@/lib/studio/captions';
import type { RoadmapPhase } from '@/lib/studio/samples';
import {
  getAccessToken,
  signInWithGoogleDrive,
  signOutStudio,
  subscribeAuth,
  testFirestoreConnection,
} from '@/lib/firebase/config';
import {
  deleteEpisodeDoc,
  listEpisodes,
  loadRoadmapState,
  saveNewEpisode,
  savePrivateProfile,
  saveRoadmapState,
  updateEpisodeDoc,
  type CloudEpisodeRecord,
} from '@/lib/firebase/episodes';

interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  size?: string;
  webViewLink?: string;
}

interface ConfirmDialogState {
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => Promise<void>;
}

interface CloudDriveViewProps {
  yamlText: string;
  timeline: TimelineData;
  pages: CaptionPage[];
  roadmap: RoadmapPhase[];
  decisions: {
    voiceServer: string;
    stickmanSource: string;
    githubOrg: string;
  };
  onLoadYaml: (yaml: string, label?: string) => void;
  onApplyCloudRoadmap: (payload: {
    completedTaskIds: string[];
    voiceServer: string;
    stickmanSource: string;
    githubOrg: string;
  }) => void;
}

function formatBytes(sizeStr?: string): string {
  const bytes = Number(sizeStr);
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

function formatTimestamp(ms?: number | string): string {
  if (!ms) return '—';
  const d = typeof ms === 'number' ? new Date(ms) : new Date(ms);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function GoogleGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true" className="shrink-0">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

export function CloudDriveView({
  yamlText,
  timeline,
  pages,
  roadmap,
  decisions,
  onLoadYaml,
  onApplyCloudRoadmap,
}: CloudDriveViewProps) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [driveTokenReady, setDriveTokenReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Firestore episodes state
  const [episodes, setEpisodes] = useState<CloudEpisodeRecord[]>([]);
  const [episodesLoading, setEpisodesLoading] = useState(false);
  const [savingEpisode, setSavingEpisode] = useState(false);
  const [syncingRoadmap, setSyncingRoadmap] = useState(false);
  const [activeEpisodeId, setActiveEpisodeId] = useState<string | null>(null);

  // Google Drive state
  const [driveFiles, setDriveFiles] = useState<DriveFileItem[]>([]);
  const [driveLoading, setDriveLoading] = useState(false);
  const [driveSearch, setDriveSearch] = useState('');
  const [driveNeedsReauth, setDriveNeedsReauth] = useState(false);
  const [uploadingDrive, setUploadingDrive] = useState<string | null>(null);
  const [studioFolderId, setStudioFolderId] = useState<string | null>(null);

  const [confirmState, setConfirmState] = useState<ConfirmDialogState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const episodeSlug =
    timeline.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') || 'episode';

  const loadCloudEpisodes = useCallback(async (uid: string) => {
    setEpisodesLoading(true);
    setErrorBanner(null);
    try {
      const items = await listEpisodes(uid);
      setEpisodes(items);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to load cloud episodes.');
    } finally {
      setEpisodesLoading(false);
    }
  }, []);

  const fetchDriveFiles = useCallback(
    async (queryText: string, folderId?: string | null) => {
      const token = getAccessToken();
      if (!token) {
        setDriveTokenReady(false);
        setDriveNeedsReauth(true);
        return;
      }

      setDriveLoading(true);
      setDriveNeedsReauth(false);
      setErrorBanner(null);
      try {
        const params = new URLSearchParams();
        if (queryText.trim()) params.set('q', queryText.trim());
        if (folderId) params.set('folderId', folderId);
        const res = await fetch(`/api/drive?${params.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        const json = (await res.json()) as { files?: DriveFileItem[]; error?: string };
        if (res.status === 401) {
          setDriveNeedsReauth(true);
          setDriveTokenReady(false);
          return;
        }
        if (!res.ok) {
          throw new Error(json.error || `Drive request failed (${res.status})`);
        }
        setDriveFiles(json.files ?? []);
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : 'Unable to list Google Drive files.');
      } finally {
        setDriveLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    void testFirestoreConnection();
    const unsubscribe = subscribeAuth((nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        const hasToken = Boolean(getAccessToken());
        setDriveTokenReady(hasToken);
        setDriveNeedsReauth(!hasToken);
        void loadCloudEpisodes(nextUser.uid);
        if (hasToken) {
          void fetchDriveFiles('');
        }
      } else {
        setEpisodes([]);
        setDriveFiles([]);
        setDriveTokenReady(false);
        setDriveNeedsReauth(false);
        setStudioFolderId(null);
        setActiveEpisodeId(null);
      }
    });
    return unsubscribe;
  }, [fetchDriveFiles, loadCloudEpisodes]);

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setErrorBanner(null);
    setNotice(null);
    try {
      const { user: signedInUser, accessToken } = await signInWithGoogleDrive();
      setDriveTokenReady(Boolean(accessToken));
      setDriveNeedsReauth(!accessToken);
      await savePrivateProfile({
        ownerId: signedInUser.uid,
        email: signedInUser.email,
        displayName: signedInUser.displayName,
      }).catch(() => {
        // Non-blocking profile sync
      });
      await loadCloudEpisodes(signedInUser.uid);
      if (accessToken) {
        await fetchDriveFiles(driveSearch, studioFolderId);
      }
      setNotice('Connected to Google Drive and Firestore cloud sync.');
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Google sign-in was canceled or failed.'
      );
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    setErrorBanner(null);
    setNotice(null);
    await signOutStudio();
    setNotice('Signed out. Local studio workbench remains available offline.');
  };

  const handleSaveEpisodeToFirestore = async (overwriteId?: string) => {
    if (!user) return;
    setSavingEpisode(true);
    setErrorBanner(null);
    setNotice(null);
    try {
      if (overwriteId) {
        await updateEpisodeDoc(overwriteId, {
          title: timeline.title,
          format: timeline.format,
          fps: timeline.fps,
          yaml: yamlText,
        });
        setNotice(`Updated "${timeline.title}" in Firestore.`);
      } else {
        const createdId = await saveNewEpisode({
          ownerId: user.uid,
          title: timeline.title,
          format: timeline.format,
          fps: timeline.fps,
          yaml: yamlText,
        });
        setActiveEpisodeId(createdId);
        setNotice(`Saved "${timeline.title}" to Firestore.`);
      }
      await loadCloudEpisodes(user.uid);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to save episode.');
    } finally {
      setSavingEpisode(false);
    }
  };

  const handleSyncRoadmapUp = async () => {
    if (!user) return;
    setSyncingRoadmap(true);
    setErrorBanner(null);
    setNotice(null);
    try {
      const completedTaskIds = roadmap.flatMap((phase) =>
        phase.tasks.filter((t) => t.done).map((t) => t.id)
      );
      await saveRoadmapState({
        ownerId: user.uid,
        completedTaskIds,
        voiceServer: decisions.voiceServer,
        stickmanSource: decisions.stickmanSource,
        githubOrg: decisions.githubOrg,
      });
      setNotice(`Synced ${completedTaskIds.length} completed roadmap tasks to Firestore.`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to sync roadmap.');
    } finally {
      setSyncingRoadmap(false);
    }
  };

  const handlePullRoadmapDown = async () => {
    if (!user) return;
    setSyncingRoadmap(true);
    setErrorBanner(null);
    setNotice(null);
    try {
      const state = await loadRoadmapState(user.uid);
      if (!state) {
        setNotice('No roadmap snapshot saved in Firestore yet.');
        return;
      }
      onApplyCloudRoadmap({
        completedTaskIds: state.completedTaskIds,
        voiceServer: state.voiceServer,
        stickmanSource: state.stickmanSource,
        githubOrg: state.githubOrg,
      });
      setNotice(`Loaded ${state.completedTaskIds.length} completed roadmap tasks from Firestore.`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to load roadmap snapshot.');
    } finally {
      setSyncingRoadmap(false);
    }
  };

  const handleCreateStudioFolder = async () => {
    const token = getAccessToken();
    if (!token) {
      setDriveNeedsReauth(true);
      return;
    }
    setUploadingDrive('folder');
    setErrorBanner(null);
    setNotice(null);
    try {
      const res = await fetch('/api/drive', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'create-folder',
          name: 'Motion Canvas Studio',
        }),
      });
      const json = (await res.json()) as { file?: DriveFileItem; error?: string };
      if (res.status === 401) {
        setDriveNeedsReauth(true);
        setDriveTokenReady(false);
        return;
      }
      if (!res.ok) throw new Error(json.error || 'Could not create Drive folder.');
      if (json.file?.id) {
        setStudioFolderId(json.file.id);
        setNotice(`Created folder "${json.file.name}" in Google Drive.`);
      }
      await fetchDriveFiles(driveSearch, json.file?.id ?? null);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Folder creation failed.');
    } finally {
      setUploadingDrive(null);
    }
  };

  const uploadArtifactToDrive = async (
    filename: string,
    content: string,
    mimeType: string
  ) => {
    const token = getAccessToken();
    if (!token) {
      setDriveNeedsReauth(true);
      return;
    }

    const existingFile = driveFiles.find((f) => f.name === filename);

    const runUpload = async () => {
      setUploadingDrive(filename);
      setErrorBanner(null);
      setNotice(null);
      try {
        const res = existingFile
          ? await fetch('/api/drive', {
              method: 'PATCH',
              headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                fileId: existingFile.id,
                content,
                mimeType,
              }),
            })
          : await fetch('/api/drive', {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                action: 'upload-file',
                name: filename,
                content,
                mimeType,
                parentId: studioFolderId ?? undefined,
              }),
            });

        const json = (await res.json()) as { file?: DriveFileItem; error?: string };
        if (res.status === 401) {
          setDriveNeedsReauth(true);
          setDriveTokenReady(false);
          return;
        }
        if (!res.ok) throw new Error(json.error || `Upload failed (${res.status}).`);
        setNotice(
          existingFile
            ? `Updated "${filename}" on Google Drive.`
            : `Uploaded "${filename}" to Google Drive.`
        );
        await fetchDriveFiles(driveSearch, studioFolderId);
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : 'Drive upload failed.');
      } finally {
        setUploadingDrive(null);
      }
    };

    if (existingFile) {
      setConfirmState({
        title: `Overwrite "${filename}"?`,
        description:
          'A file with this exact name is already visible in your Drive listing. Overwriting replaces its content immediately.',
        confirmLabel: 'Overwrite File',
        destructive: true,
        onConfirm: runUpload,
      });
      return;
    }

    await runUpload();
  };

  const handleLoadFromDrive = async (file: DriveFileItem) => {
    const token = getAccessToken();
    if (!token) {
      setDriveNeedsReauth(true);
      return;
    }
    setErrorBanner(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/drive?fileId=${encodeURIComponent(file.id)}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const json = (await res.json()) as { content?: string; error?: string };
      if (res.status === 401) {
        setDriveNeedsReauth(true);
        setDriveTokenReady(false);
        return;
      }
      if (!res.ok || typeof json.content !== 'string') {
        throw new Error(json.error || 'Unable to download Drive file.');
      }
      onLoadYaml(json.content, file.name);
      setNotice(`Loaded "${file.name}" into the Studio editor.`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Could not open Drive file.');
    }
  };

  const executeConfirm = async () => {
    if (!confirmState) return;
    setConfirmBusy(true);
    try {
      await confirmState.onConfirm();
    } finally {
      setConfirmBusy(false);
      setConfirmState(null);
    }
  };

  if (!authReady) {
    return (
      <div className="max-w-6xl mx-auto p-6 space-y-4">
        <div className="h-8 w-56 rounded bg-[#151922] animate-pulse" />
        <div className="h-44 w-full rounded-md bg-[#12151C] border border-[#232936] animate-pulse" />
      </div>
    );
  }

  // Signed-out gate: zero fake/seeded Firestore or Google Drive records
  if (!user) {
    return (
      <div className="max-w-3xl mx-auto px-6 py-14 space-y-8">
        <div className="border border-[#232936] bg-[#12151C] rounded-lg p-8 space-y-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-[0.12em] text-[#F59E0B]">
              <Cloud className="w-4 h-4" />
              <span>Cloud Sync &amp; Google Drive</span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-[#F8FAFC]">
              Connect your Google account to sync episodes
            </h1>
            <p className="text-sm text-[#94A3B8] max-w-xl leading-relaxed">
              Sign in with Google to save episode scripts and roadmap progress in
              Firestore, and upload or open <span className="font-mono text-[#E2E8F0]">episode.yaml</span>,{' '}
              <span className="font-mono text-[#E2E8F0]">timeline.json</span>,{' '}
              <span className="font-mono text-[#E2E8F0]">.srt</span>, and{' '}
              <span className="font-mono text-[#E2E8F0]">.ass</span> artifacts directly in your
              Google Drive.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div className="rounded-md border border-[#232936] bg-[#0B0D11] p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#F8FAFC]">
                <Cloud className="w-3.5 h-3.5 text-[#F59E0B]" />
                <span>Firestore Episode Library</span>
              </div>
              <p className="text-xs text-[#8B95A7] leading-relaxed">
                Private per-user storage for episode YAML scripts and Phase 0–7 fork checklist progress.
              </p>
            </div>
            <div className="rounded-md border border-[#232936] bg-[#0B0D11] p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#F8FAFC]">
                <HardDrive className="w-3.5 h-3.5 text-[#F59E0B]" />
                <span>Google Drive Workspace</span>
              </div>
              <p className="text-xs text-[#8B95A7] leading-relaxed">
                Session-only OAuth access kept strictly in memory. Every overwrite or delete requires confirmation.
              </p>
            </div>
          </div>

          {errorBanner && (
            <div className="flex items-start gap-2.5 rounded-md border border-[#59232B] bg-[#241317] px-3.5 py-2.5 text-xs text-[#FCA5A5]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorBanner}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-4 pt-2">
            <button
              type="button"
              disabled={signingIn}
              onClick={handleGoogleSignIn}
              className="h-10 px-5 rounded bg-white text-[#1F1F1F] hover:bg-[#F1F5F9] active:bg-[#E2E8F0] border border-[#CBD5E1] text-sm font-medium inline-flex items-center gap-3 transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B]"
            >
              {signingIn ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#475569]" />
              ) : (
                <GoogleGlyph />
              )}
              <span>Sign in with Google</span>
            </button>

            <span className="text-xs text-[#64748B]">
              The local YAML editor and Canvas preview always work offline without signing in.
            </span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Header row */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#232936] pb-4">
        <div>
          <h1 className="text-xl font-bold text-[#F8FAFC] tracking-tight">
            Cloud &amp; Google Drive
          </h1>
          <p className="text-xs text-[#8B95A7] font-mono mt-1">
            Signed in as {user.email || user.displayName || user.uid}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              void loadCloudEpisodes(user.uid);
              if (driveTokenReady) void fetchDriveFiles(driveSearch, studioFolderId);
            }}
            className="h-9 px-3 rounded-md border border-[#2C3445] bg-[#12151C] text-xs font-medium text-[#CBD5E1] hover:border-[#F59E0B] hover:text-[#FBBF24] inline-flex items-center gap-1.5 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={handleSignOut}
            className="h-9 px-3 rounded-md border border-[#2C3445] bg-[#12151C] text-xs font-medium text-[#CBD5E1] hover:border-[#59232B] hover:text-[#FCA5A5] inline-flex items-center gap-1.5 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {errorBanner && (
        <div className="flex items-start gap-2.5 rounded-md border border-[#59232B] bg-[#241317] px-3.5 py-2.5 text-xs text-[#FCA5A5]">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="break-words">{errorBanner}</span>
        </div>
      )}

      {notice && (
        <div className="rounded-md border border-[#1E3A2F] bg-[#0F241C] px-3.5 py-2 text-xs text-[#6EE7B7]">
          {notice}
        </div>
      )}

      {/* Two-column workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Firestore Saved Episodes */}
        <section className="rounded-md border border-[#232936] bg-[#12151C] flex flex-col overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-[#232936]">
            <div className="flex items-center gap-2">
              <Cloud className="w-4 h-4 text-[#F59E0B]" />
              <h2 className="text-sm font-semibold text-[#F8FAFC]">
                Firestore Episodes
              </h2>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={savingEpisode}
                onClick={() => handleSaveEpisodeToFirestore()}
                className="h-8 px-3 rounded bg-[#F59E0B] text-[#0B0D11] text-xs font-semibold hover:bg-[#FBBF24] inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {savingEpisode ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>Save Current</span>
              </button>
            </div>
          </div>

          <div className="p-4 flex-1 space-y-3">
            {episodesLoading ? (
              <div className="space-y-2.5">
                <div className="h-14 rounded bg-[#181D27] animate-pulse" />
                <div className="h-14 rounded bg-[#181D27] animate-pulse" />
              </div>
            ) : episodes.length === 0 ? (
              <div className="py-10 text-center space-y-1.5">
                <p className="text-sm text-[#CBD5E1] font-medium">No episodes saved in Firestore yet</p>
                <p className="text-xs text-[#64748B]">
                  Click Save Current to store &ldquo;{timeline.title}&rdquo; privately under your account.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#1E2430] border border-[#232936] rounded-md overflow-hidden">
                {episodes.map((ep) => {
                  const isActive = activeEpisodeId === ep.id;
                  return (
                    <div
                      key={ep.id}
                      className={`px-3.5 py-2.5 flex items-center justify-between gap-3 ${
                        isActive ? 'bg-[#191E29]' : 'bg-[#0E1117]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[#F8FAFC] truncate">
                          {ep.title}
                        </div>
                        <div className="text-[11px] font-mono text-[#64748B] tabular-nums">
                          {ep.format} · {ep.fps} fps · {formatTimestamp(ep.updatedAt?.toMillis?.())}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveEpisodeId(ep.id);
                            onLoadYaml(ep.yaml, ep.title);
                            setNotice(`Loaded "${ep.title}" into Studio.`);
                          }}
                          className="h-7 px-2.5 rounded border border-[#2C3445] text-[11px] text-[#CBD5E1] hover:border-[#F59E0B] hover:text-[#FBBF24]"
                        >
                          Open
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmState({
                              title: `Update "${ep.title}"?`,
                              description:
                                'Replace this Firestore record with your current episode.yaml in the Studio editor.',
                              confirmLabel: 'Overwrite',
                              onConfirm: async () => {
                                await handleSaveEpisodeToFirestore(ep.id);
                              },
                            })
                          }
                          className="h-7 px-2.5 rounded border border-[#2C3445] text-[11px] text-[#CBD5E1] hover:border-[#F59E0B] hover:text-[#FBBF24]"
                        >
                          Update
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${ep.title}`}
                          onClick={() =>
                            setConfirmState({
                              title: `Delete "${ep.title}"?`,
                              description:
                                'This permanently deletes the episode record from Firestore.',
                              confirmLabel: 'Delete Episode',
                              destructive: true,
                              onConfirm: async () => {
                                await deleteEpisodeDoc(ep.id);
                                if (activeEpisodeId === ep.id) setActiveEpisodeId(null);
                                await loadCloudEpisodes(user.uid);
                                setNotice(`Deleted "${ep.title}" from Firestore.`);
                              },
                            })
                          }
                          className="h-7 w-7 inline-flex items-center justify-center rounded border border-[#2C3445] text-[#8B95A7] hover:border-[#59232B] hover:text-[#FCA5A5]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Roadmap cloud sync bar */}
            <div className="pt-3 mt-3 border-t border-[#1E2430] flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-[#8B95A7]">Phase 0–7 Roadmap Sync</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={syncingRoadmap}
                  onClick={handlePullRoadmapDown}
                  className="h-8 px-2.5 rounded border border-[#2C3445] text-xs text-[#CBD5E1] hover:border-[#F59E0B] hover:text-[#FBBF24] disabled:opacity-50"
                >
                  Pull from Cloud
                </button>
                <button
                  type="button"
                  disabled={syncingRoadmap}
                  onClick={handleSyncRoadmapUp}
                  className="h-8 px-2.5 rounded border border-[#2C3445] text-xs text-[#CBD5E1] hover:border-[#F59E0B] hover:text-[#FBBF24] disabled:opacity-50"
                >
                  Push to Cloud
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Google Drive Workspace */}
        <section className="rounded-md border border-[#232936] bg-[#12151C] flex flex-col overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-[#232936]">
            <div className="flex items-center gap-2">
              <HardDrive className="w-4 h-4 text-[#F59E0B]" />
              <h2 className="text-sm font-semibold text-[#F8FAFC]">
                Google Drive
              </h2>
            </div>

            {driveTokenReady && (
              <button
                type="button"
                disabled={uploadingDrive !== null}
                onClick={handleCreateStudioFolder}
                className="h-8 px-2.5 rounded border border-[#2C3445] text-xs text-[#CBD5E1] hover:border-[#F59E0B] hover:text-[#FBBF24] inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                <span>New Studio Folder</span>
              </button>
            )}
          </div>

          <div className="p-4 flex-1 space-y-4">
            {driveNeedsReauth || !driveTokenReady ? (
              <div className="rounded-md border border-[#423315] bg-[#1A150B] p-4 space-y-3">
                <p className="text-xs text-[#FCD34D] leading-relaxed">
                  Google Drive access tokens stay in memory only and clear on reload or expiry.
                  Reconnect to browse, upload, or open files in Drive.
                </p>
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={handleGoogleSignIn}
                  className="h-9 px-4 rounded bg-white text-[#1F1F1F] hover:bg-[#F1F5F9] text-xs font-medium inline-flex items-center gap-2.5"
                >
                  {signingIn ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <GoogleGlyph />
                  )}
                  <span>Reconnect Google Drive</span>
                </button>
              </div>
            ) : (
              <>
                {/* Upload current artifacts bar */}
                <div className="flex flex-wrap items-center gap-2">
                  {[
                    {
                      name: `${episodeSlug}.yaml`,
                      label: 'Upload YAML',
                      mime: 'application/x-yaml',
                      content: yamlText,
                    },
                    {
                      name: `${episodeSlug}.timeline.json`,
                      label: 'Upload timeline.json',
                      mime: 'application/json',
                      content: JSON.stringify(timeline, null, 2),
                    },
                    {
                      name: `${episodeSlug}.srt`,
                      label: 'Upload .srt',
                      mime: 'text/plain',
                      content: generateSrt(pages),
                    },
                    {
                      name: `${episodeSlug}.ass`,
                      label: 'Upload .ass',
                      mime: 'text/plain',
                      content: generateAss(timeline, pages),
                    },
                  ].map((item) => (
                    <button
                      key={item.name}
                      type="button"
                      disabled={uploadingDrive !== null}
                      onClick={() => uploadArtifactToDrive(item.name, item.content, item.mime)}
                      className="h-8 px-2.5 rounded border border-[#2C3445] bg-[#0E1117] text-[11px] font-medium text-[#CBD5E1] hover:border-[#F59E0B] hover:text-[#FBBF24] inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      {uploadingDrive === item.name ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Upload className="w-3 h-3" />
                      )}
                      <span>{item.label}</span>
                    </button>
                  ))}
                </div>

                {/* Search */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void fetchDriveFiles(driveSearch, studioFolderId);
                  }}
                  className="flex items-center gap-2"
                >
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={driveSearch}
                      onChange={(e) => setDriveSearch(e.target.value)}
                      placeholder="Search Drive files..."
                      className="w-full h-9 pl-8 pr-3 rounded-md border border-[#232936] bg-[#0B0D11] text-xs text-[#E6E9EF] placeholder:text-[#64748B] focus:outline-none focus:border-[#F59E0B]"
                    />
                  </div>
                  <button
                    type="submit"
                    className="h-9 px-3 rounded-md border border-[#2C3445] text-xs text-[#CBD5E1] hover:border-[#F59E0B] hover:text-[#FBBF24]"
                  >
                    Search
                  </button>
                </form>

                {studioFolderId && (
                  <div className="flex items-center justify-between text-[11px] font-mono text-[#FBBF24] bg-[#1A150B] border border-[#423315] rounded px-3 py-1.5">
                    <span>Filtering by folder: Motion Canvas Studio</span>
                    <button
                      type="button"
                      onClick={() => {
                        setStudioFolderId(null);
                        void fetchDriveFiles(driveSearch, null);
                      }}
                      className="underline hover:text-[#FDE68A]"
                    >
                      Show all
                    </button>
                  </div>
                )}

                {driveLoading ? (
                  <div className="space-y-2.5">
                    <div className="h-12 rounded bg-[#181D27] animate-pulse" />
                    <div className="h-12 rounded bg-[#181D27] animate-pulse" />
                    <div className="h-12 rounded bg-[#181D27] animate-pulse" />
                  </div>
                ) : driveFiles.length === 0 ? (
                  <div className="py-10 text-center space-y-1.5">
                    <p className="text-sm text-[#CBD5E1] font-medium">No matching Drive files</p>
                    <p className="text-xs text-[#64748B]">
                      Upload an episode YAML or subtitle artifact above to see it here.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-[#1E2430] border border-[#232936] rounded-md overflow-hidden max-h-[340px] overflow-y-auto">
                    {driveFiles.map((file) => {
                      const isFolder = file.mimeType === 'application/vnd.google-apps.folder';
                      const isYamlLike =
                        file.name.endsWith('.yaml') || file.name.endsWith('.yml');

                      return (
                        <div
                          key={file.id}
                          className="px-3.5 py-2.5 flex items-center justify-between gap-3 bg-[#0E1117]"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {isFolder ? (
                              <Folder className="w-4 h-4 text-[#F59E0B] shrink-0" />
                            ) : isYamlLike ? (
                              <FileCode2 className="w-4 h-4 text-[#60A5FA] shrink-0" />
                            ) : (
                              <FileText className="w-4 h-4 text-[#8B95A7] shrink-0" />
                            )}
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-[#F8FAFC] truncate">
                                {file.name}
                              </div>
                              <div className="text-[11px] font-mono text-[#64748B] tabular-nums">
                                {formatBytes(file.size)} · {formatTimestamp(file.modifiedTime)}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {isFolder ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setStudioFolderId(file.id);
                                  void fetchDriveFiles('', file.id);
                                }}
                                className="h-7 px-2 rounded border border-[#2C3445] text-[11px] text-[#CBD5E1] hover:border-[#F59E0B] hover:text-[#FBBF24]"
                              >
                                Open
                              </button>
                            ) : (
                              isYamlLike && (
                                <button
                                  type="button"
                                  onClick={() => handleLoadFromDrive(file)}
                                  className="h-7 px-2 rounded border border-[#2C3445] text-[11px] text-[#CBD5E1] hover:border-[#F59E0B] hover:text-[#FBBF24]"
                                >
                                  Load YAML
                                </button>
                              )
                            )}

                            {file.webViewLink && (
                              <a
                                href={file.webViewLink}
                                target="_blank"
                                rel="noreferrer"
                                aria-label={`View ${file.name} in Google Drive`}
                                className="h-7 w-7 inline-flex items-center justify-center rounded border border-[#2C3445] text-[#8B95A7] hover:border-[#F59E0B] hover:text-[#FBBF24]"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            )}

                            <button
                              type="button"
                              aria-label={`Delete ${file.name}`}
                              onClick={() =>
                                setConfirmState({
                                  title: `Delete "${file.name}" from Google Drive?`,
                                  description:
                                    'This permanently removes the file from your Google Drive account and cannot be undone here.',
                                  confirmLabel: 'Delete Permanently',
                                  destructive: true,
                                  onConfirm: async () => {
                                    const token = getAccessToken();
                                    if (!token) {
                                      setDriveNeedsReauth(true);
                                      return;
                                    }
                                    const res = await fetch(
                                      `/api/drive?fileId=${encodeURIComponent(file.id)}`,
                                      {
                                        method: 'DELETE',
                                        headers: { Authorization: `Bearer ${token}` },
                                      }
                                    );
                                    if (res.status === 401) {
                                      setDriveNeedsReauth(true);
                                      setDriveTokenReady(false);
                                      return;
                                    }
                                    if (!res.ok) {
                                      const json = (await res.json()) as { error?: string };
                                      throw new Error(json.error || 'Delete failed.');
                                    }
                                    setNotice(`Deleted "${file.name}" from Google Drive.`);
                                    await fetchDriveFiles(driveSearch, studioFolderId);
                                  },
                                })
                              }
                              className="h-7 w-7 inline-flex items-center justify-center rounded border border-[#2C3445] text-[#8B95A7] hover:border-[#59232B] hover:text-[#FCA5A5]"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        </section>
      </div>

      {/* Explicit custom confirmation modal for destructive/overwrite actions */}
      {confirmState && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="cloud-confirm-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget && !confirmBusy) setConfirmState(null);
          }}
        >
          <div className="w-full max-w-md rounded-lg border border-[#2C3445] bg-[#12151C] shadow-2xl p-5 space-y-4">
            <div className="space-y-1.5">
              <h3
                id="cloud-confirm-title"
                className="text-base font-semibold text-[#F8FAFC]"
              >
                {confirmState.title}
              </h3>
              <p className="text-xs text-[#94A3B8] leading-relaxed">
                {confirmState.description}
              </p>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setConfirmState(null)}
                className="h-9 px-3.5 rounded-md border border-[#2C3445] text-xs font-medium text-[#CBD5E1] hover:bg-[#1E2430] disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={executeConfirm}
                className={`h-9 px-3.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 ${
                  confirmState.destructive
                    ? 'bg-[#B91C1C] text-white hover:bg-[#DC2626]'
                    : 'bg-[#F59E0B] text-[#0B0D11] hover:bg-[#FBBF24]'
                }`}
              >
                {confirmBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{confirmState.confirmLabel}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
