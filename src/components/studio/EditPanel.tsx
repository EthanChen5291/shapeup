// ============================================================
// EditPanel — the Barber's Toolbox
// ============================================================

'use client';

import { buildCurrentProfilePayload } from '@/lib/studio/llmPayload';
import { getVisitorId } from '@/lib/analytics/visitorId';
import { MAX_PROMPT_LENGTH } from '@/lib/studio/llmValidation';
import { EditReport, sanitizeEditReport } from '@/lib/studio/editReport';
import { computeChipFlightKeyframes, CHIP_FLIGHT_OPTIONS } from './editPanelChipFlight';
import { filterCuts, nextSelectedChip, resolveApplyPrompt, snapCutListHeight, yieldCutListHeight } from './editPanelChipSelection';
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { useQuery, useMutation } from 'convex/react';
import { api } from '@convex/_generated/api';
import type { Id } from '@convex/_generated/dataModel';
import { HairParams, UserHeadProfile } from '@/types';
import BarberVideoCard, { type BarberVideoDock } from '@/components/studio/BarberVideoCard';
import { PricingPopup } from '@/components/shared/PricingPopup';
import { FREE_MODE } from '@/lib/freeMode';
import HairPreviewBubble, { type CutPreview } from '@/components/studio/HairPreviewBubble';
import { type Gender, loadGender, saveGender } from '@/components/studio/editPanelGender';
import { useT } from '@/lib/i18n';
import { prepareHairReference, type PreparedHairReference } from '@/lib/studio/hairReferenceImage';
import { BUILD_BUSY_ERROR, EDIT_FAILED_ERROR, userFacingError } from '@/lib/userFacingError';
import { editBuildOutcome, editJobPhotoKey, recoverEditJobId, type EditBuildOutcome } from '@/lib/studio/editBuildWatch';
import { useDragSize } from '@/hooks/useDragSize';
import { fitToBox } from '@/lib/studio/fitToBox';
import GenderIcon from '@/components/studio/GenderIcon';


interface EditPanelProps {
  isMobile?: boolean;
  profile: UserHeadProfile;
  onParamsChange: (params: HairParams) => void;
  sessionId: string | null;
  latestImageUrl: string | null;
  /** savedKey: the image is already saved to S3 and linked to the project (lastEditImageS3Key). */
  onImageUpdated: (newUrl: string, savedKey?: string) => void;
  onPlyReady: (plyUrl: string, splatKey?: string) => void;
  onUncertain?: () => void;
  userCredits?: number;
  paywallDisabled?: boolean;
  isAllowlisted?: boolean;
  projectId?: string;
  projectName?: string;
  // Barber video (360° splat clip) — capture lives in the scene; this panel
  // only triggers it and renders progress/result.
  onRequestVideo?: () => void;
  videoState?: 'idle' | 'recording' | 'encoding' | 'ready' | 'error';
  videoProgress?: number;
  videoUrl?: string | null;
  videoExt?: 'mp4' | 'webm';
  /** Requests that produced finished cuts (oldest first) — shown by the Recap button. */
  editPrompts?: { prompt: string; at: number }[];
  /** Extra icon buttons for the 360° card's action row (e.g. the Quick try-ons toggle). */
  cardActions?: React.ReactNode;
  /** Default trending-list height that lines the toolbox's bottom up with the render frame. */
  cutListFitHeight?: number;
  /** Stop a 360° capture that's under way. */
  onCancelVideo?: () => void;
  /** Lets the 360° card float over the render frame when this panel overflows the viewport. */
  videoDock?: BarberVideoDock;
  /** Quick try-ons is on: the prompt card steps aside, the 360° card moves to
      the top and `tryOnPanel` (the style list) shows under it. */
  tryOnActive?: boolean;
  tryOnPanel?: React.ReactNode;
  /** Phones: the 360° card's buttons live in the render's wrench menu, not in this panel. */
  toolsInMenu?: boolean;
}

const UNCERTAIN_PATTERNS = [
  /\bi('?m| am) not sure\b/i,
  /\bi don'?t know\b/i,
  /\bno idea\b/i,
  /\bnot sure\b/i,
  /\bunsure\b/i,
  /\bmaybe\b.*\?/i,
  /\bwhatever\b/i,
  /\bsurprise me\b/i,
  /\banything\b/i,
  /\byou ('?re|are) the (barber|expert)\b/i,
  /\bup to you\b/i,
  /\bno preference\b/i,
];

const PROMPT_PLACEHOLDER = 'Type your next best haircut here!';

// Trending cuts — the refresh button pages through these pools, 3 at a time.
// The gender toggle swaps which pool the chips draw from.
const TRENDING_CUTS_MENS = [
  'low taper fade, textured fringe',
  'textured crop, skin fade',
  'modern mullet, faded sides',
  'blowout taper',
  'edgar cut, high fade',
  'wolf cut, light layers',
  'curtain fringe, mid fade',
  'comma hair, low taper',
  'afro taper, sponge curls',
  'two block, soft layers',
  'slick back undercut',
  'side part pompadour',
  'french crop, hard part',
  'mid taper with waves',
  'buzz cut, clean line-up',
  'fluffy crop, low fade',
  'wavy perm, middle part',
  'broccoli perm, taper fade',
  'textured mod, fringe',
  'k-pop perm, curtain bangs',
  'burst fade, textured fringe',
  'bro flow, swept back',
  'twist out, taper',
  'caesar cut, textured fringe',
  'spiky eboy, mid fade',
  'perm mullet, taper fade',
];

const TRENDING_CUTS_WOMENS = [
  'long layers, curtain bangs',
  'collarbone bob, soft waves',
  'shaggy wolf cut, wispy ends',
  'blunt lob, center part',
  'butterfly layers, face framing',
  'french bob, micro fringe',
  'beachy waves, long layers',
  'pixie cut, textured crop',
  'money piece, balayage layers',
  'curly shag, volume on top',
  'sleek straight, middle part',
  'choppy bixie cut',
  'feathered layers, side bangs',
  'voluminous blowout, soft curls',
  'half-up bun, loose waves',
  'jellyfish cut, blunt crown',
  'butterfly blowout, curtain bangs',
  'birkin layers, wispy bangs',
  'italian bob, blunt ends',
  'octopus cut, choppy layers',
  'hush cut, curtain bangs',
  'C-curl perm, shoulder length',
  'spiral perm, voluminous curls',
  'soft body perm, long layers',
  'modern shag, micro bangs',
  'mixie cut, textured pixie',
];

const TRENDING_CUTS: Record<Gender, string[]> = {
  mens: TRENDING_CUTS_MENS,
  womens: TRENDING_CUTS_WOMENS,
};
const REFERENCE_ONLY_PROMPT = 'Use the haircut in the attached reference photo as the hairstyle inspiration.';

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const PIPELINE_SESSION_PREFIX = 'shapeup-pipeline:';
const PIPELINE_MAX_AGE_MS = 5 * 60 * 1000;

interface PipelineSessionState {
  phase: 'sketch' | 'hairstep';
  sketchProgress: number;
  hairstepProgress: number;
  startedAt: number;
  // Saved prompt lets us auto-restart a sketch-phase pipeline after a refresh
  prompt?: string;
  // The server-side edit build to reconnect to after a refresh (once known).
  jobId?: string;
}

// Past this the panel stops waiting on an edit build and says the builder is
// busy. The server's own deadline is shorter (the route's 300 s maxDuration),
// and the stale-build reaper refunds anything that never reports back.
const EDIT_BUILD_CLIENT_TIMEOUT_MS = 7 * 60 * 1000;

type EditWaitResult =
  | Exclude<EditBuildOutcome, { kind: 'pending' | 'other' }>
  | { kind: 'superseded' | 'timeout' | 'abandoned' };

const CHATTER: Record<'sketch' | 'hairstep', string[]> = {
  sketch: [
    'Sketching the cut…',
    'Reading your curl pattern…',
    'Combing through the details…',
    'Eyeballing the blend…',
  ],
  hairstep: [
    'Sculpting it in 3D…',
    'Setting every strand…',
    'Spinning the chair around…',
    'Holding up the mirror…',
  ],
};

// Line-style scissors — inherits the surrounding text color via currentColor.
// Stroke matches the weight of the reference-photo (image) icon beside Apply.
function ScissorsIcon({ size = 17 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="6" cy="6" r="3" />
      <circle cx="6" cy="18" r="3" />
      <line x1="20" y1="4" x2="8.12" y2="15.88" />
      <line x1="14.47" y1="14.48" x2="20" y2="20" />
      <line x1="8.12" y1="8.12" x2="12" y2="12" />
    </svg>
  );
}

export default function EditPanel({ isMobile = false, profile, onParamsChange, sessionId, latestImageUrl, onImageUpdated, onPlyReady, onUncertain, userCredits, paywallDisabled = false, isAllowlisted = false, projectId, projectName, onRequestVideo, videoState = 'idle', videoProgress = 0, videoUrl, videoExt = 'mp4', editPrompts, cardActions, cutListFitHeight, onCancelVideo, videoDock, tryOnActive = false, tryOnPanel, toolsInMenu = false }: EditPanelProps) {
  const t = useT();
  const [prompt, setPrompt] = useState('');
  const promptTextareaRef = useRef<HTMLTextAreaElement>(null);
  const referenceInputRef = useRef<HTMLInputElement>(null);
  const [hairReference, setHairReference] = useState<PreparedHairReference | null>(null);
  const [referenceError, setReferenceError] = useState<string | null>(null);
  const [isPreparingReference, setIsPreparingReference] = useState(false);
  // Empty-prompt hint: 'hidden' | 'shown' | 'fading'. Shows for 3s then fades out.
  const [emptyHint, setEmptyHint] = useState<'hidden' | 'shown' | 'fading'>('hidden');
  const emptyHintTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const [history, setHistory] = useState<HairParams[]>([profile.currentStyle.params]);
  const [historyIndex, setHistoryIndex] = useState(0);

  const [showPricing, setShowPricing] = useState(false);
  const processingRef = useRef(false);
  const pipelineHadErrorRef = useRef(false);
  const originalImageUrlRef = useRef<string | null>(null);
  const [phase, setPhase] = useState<'idle' | 'sketch' | 'hairstep'>('idle');
  const [pipelineError, setPipelineError] = useState<string | null>(null);
  const [liveStatus, setLiveStatus] = useState('');
  const [freshCut, setFreshCut] = useState(false);

  // Render-station occupancy: the GPU facelift step is capped at N concurrent
  // containers on the primary worker, which silently queues extra requests. We claim a
  // "station" row in Convex around that step and subscribe to its live status so
  // we can tell the user when they're waiting in line vs actually rendering.
  const claimStation = useMutation(api.renderStations.claim);
  const heartbeatStation = useMutation(api.renderStations.heartbeat);
  const releaseStation = useMutation(api.renderStations.release);
  const stationJobIdRef = useRef<Id<'renderStations'> | null>(null);
  const stationHeartbeatRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [stationJobId, setStationJobId] = useState<Id<'renderStations'> | null>(null);
  const station = useQuery(
    api.renderStations.status,
    stationJobId ? { jobId: stationJobId } : 'skip',
  );
  // Only treat as "queued" while the 3D step is actually running — a stale
  // status reading must never block the UI.
  const isQueued = phase === 'hairstep' && station?.status === 'queued';

  // Recovery state: true while we reconnect to an edit build after a mid-hairstep refresh
  const [isRecovering, setIsRecovering] = useState(false);
  const recoveryRef = useRef<{ jobId?: string; startedAt: number; prompt?: string } | null>(null);
  // Carries restored progress into the phase useEffect so it doesn't reset to 0
  const restoredProgressRef = useRef<{ sketch: number; hairstep: number } | null>(null);
  // Set to true on beforeunload so the finally block skips cleanup (preserving sessionStorage for recovery)
  const isUnloadingRef = useRef(false);

  // Kept for the edit pipeline's report capture; consumed by future order logic.
  const [, setLastEditReport] = useState<EditReport | null>(null);

  // Trending-cut suggestions, shown as a scrollable list (shuffled once per mount).
  // The gender toggle swaps which pool we suggest from. It is an account-wide
  // preference: saved on the user document so it applies to every project and
  // device, with a per-browser cache for the first paint.
  const [gender, setGender] = useState<Gender>(() => loadGender());
  const genderRef = useRef(gender);
  genderRef.current = gender;
  const [chipPoolByGender] = useState<Record<Gender, string[]>>(() => ({
    mens: shuffle(TRENDING_CUTS.mens),
    womens: shuffle(TRENDING_CUTS.womens),
  }));
  const chips = chipPoolByGender[gender];
  // Trending list height, dragged from the grip under it. Resized directly during
  // the drag, then saved to the user's account (and cached per browser).
  const cutListScrollRef = useRef<HTMLDivElement>(null);
  const me = useQuery(api.users.getMe);
  const setStudioLayout = useMutation(api.users.setStudioLayout);
  const setSuggestionGender = useMutation(api.users.setSuggestionGender);
  // Account value wins whenever it changes (another device, or first load).
  const remoteGender = me?.suggestionGender;
  useEffect(() => {
    if (!remoteGender || remoteGender === genderRef.current) return;
    setGender(remoteGender);
    saveGender(remoteGender);
  }, [remoteGender]);
  const toggleGender = () => {
    const next: Gender = genderRef.current === 'mens' ? 'womens' : 'mens';
    setGender(next);
    saveGender(next);
    void setSuggestionGender({ gender: next }).catch(() => {});
  };
  const { size: savedCutListHeight, handleProps: cutListResizeHandle, setSize: setCutListHeight } = useDragSize({
    storageKey: 'studio.cutListHeight', initial: 176, min: 0, max: 480, axis: 'y',
    // Drag it (nearly) all the way up and the list folds shut to just its header;
    // drag the grip back down to open it again.
    snap: snapCutListHeight,
    liveRef: cutListScrollRef, liveProperty: 'height',
    remoteValue: me?.studioLayout?.cutListHeight,
    onCommit: (cutListHeight) => { void setStudioLayout({ cutListHeight }).catch(() => {}); },
    // No saved height → fit the toolbox to the render frame; double-click the grip resets to that.
    fallback: cutListFitHeight,
    onReset: () => { void setStudioLayout({ cutListHeight: null }).catch(() => {}); },
  });
  // Room for the "Show your barber" card being dragged back from the dock: while
  // it hovers over the panel the list gives up `cutListYield` px (a preview);
  // dropping it keeps the shorter list (saved like a manual resize).
  // The list snaps to its new height at once (no easing): the panel makes room
  // the moment the card is dragged over it.
  const [cutListYield, setCutListYield] = useState<number | null>(null);
  // Phones always use the studio's screen fit (enough rows that the whole toolbox,
  // down to the "Show your barber" buttons, stays on screen), not a height saved
  // on the account from a desktop session.
  const cutListHeight = isMobile && cutListFitHeight !== undefined
    ? cutListFitHeight
    : cutListYield === null ? savedCutListHeight : (yieldCutListHeight(savedCutListHeight, cutListYield) ?? savedCutListHeight);
  const barberDock = useMemo(() => videoDock && {
    ...videoDock,
    previewReturn: (px: number | null) => {
      setCutListYield(px);
      return true;
    },
    commitReturn: () => {
      if (cutListYield !== null) {
        const h = yieldCutListHeight(savedCutListHeight, cutListYield);
        if (h !== null && h !== savedCutListHeight) setCutListHeight(h);
      }
      setCutListYield(null);
    },
  }, [videoDock, savedCutListHeight, cutListYield, setCutListHeight]);
  const cutListCollapsed = cutListHeight === 0;
  // Clicking "Trending cuts" turns the header into a keyword search over the list.
  const [cutSearchOpen, setCutSearchOpen] = useState(false);
  const [cutQuery, setCutQuery] = useState('');
  const visibleChips = useMemo(() => filterCuts(chips, cutQuery), [chips, cutQuery]);
  const closeCutSearch = () => { setCutSearchOpen(false); setCutQuery(''); };
  // Hovered-chip hairstyle preview bubble (null = dismissed).
  const [chipPreview, setChipPreview] = useState<CutPreview | null>(null);
  // Mobile only: the tap-selected chip (border glows, preview pinned). Mobile
  // can't hover, so selection replaces the desktop fly-to-prompt behavior.
  const [selectedChip, setSelectedChip] = useState<string | null>(null);
  const clearChipSelection = useCallback(() => {
    setSelectedChip(null);
    setChipPreview(null);
  }, []);

  useEffect(() => {
    setHairReference(null);
    setReferenceError(null);
  }, [projectId]);

  const currentParams = history[historyIndex];

  // ── Server-driven edits ───────────────────────────────────────────
  // /api/edit-job answers 202 with a job id and runs the whole edit itself
  // (image edit, then 3D build), writing progress and the result to the
  // project's editBuild* fields. The panel waits on that document (the studio
  // subscribes to the same query, so this adds no extra subscription).
  const projectDoc = useQuery(api.projects.get, projectId ? { projectId: projectId as Id<'projects'> } : 'skip');
  const projectDocRef = useRef(projectDoc);
  projectDocRef.current = projectDoc;
  const editWaitRef = useRef<{
    jobId: string;
    seen: boolean;
    resolve: (r: EditWaitResult) => void;
    timer: ReturnType<typeof setTimeout>;
    /** Called once, with the edited photo's key, when the job has made it. */
    onPhoto?: (key: string) => void;
    photoShown: boolean;
  } | null>(null);

  const settleEditWait = useCallback((result: EditWaitResult) => {
    const wait = editWaitRef.current;
    if (!wait) return;
    editWaitRef.current = null;
    clearTimeout(wait.timer);
    wait.resolve(result);
  }, []);

  const checkEditWait = useCallback((doc: typeof projectDoc) => {
    const wait = editWaitRef.current;
    if (!wait || !doc) return;
    const outcome = editBuildOutcome(doc, wait.jobId);
    if (outcome.kind === 'other') {
      // Until our job shows up the document may still name the previous one;
      // once we've seen ours, a different id means a newer edit replaced it.
      if (wait.seen) settleEditWait({ kind: 'superseded' });
      return;
    }
    wait.seen = true;
    // Before the outcome: a finished job shows its photo, then its head.
    const photoKey = wait.onPhoto && !wait.photoShown ? editJobPhotoKey(doc, wait.jobId) : null;
    if (photoKey) {
      wait.photoShown = true;
      wait.onPhoto?.(photoKey);
    }
    if (outcome.kind !== 'pending') settleEditWait(outcome);
  }, [settleEditWait]);

  const waitForEditBuild = useCallback((jobId: string, onPhoto?: (key: string) => void) => new Promise<EditWaitResult>((resolve) => {
    settleEditWait({ kind: 'abandoned' }); // one wait at a time
    const timer = setTimeout(() => settleEditWait({ kind: 'timeout' }), EDIT_BUILD_CLIENT_TIMEOUT_MS);
    editWaitRef.current = { jobId, seen: false, resolve, timer, onPhoto, photoShown: false };
    checkEditWait(projectDocRef.current);
  }), [checkEditWait, settleEditWait]);

  useEffect(() => { checkEditWait(projectDoc); }, [projectDoc, checkEditWait]);
  useEffect(() => () => settleEditWait({ kind: 'abandoned' }), [settleEditWait]);

  // Show a finished edit build: the new head, or the error.
  const applyEditResult = useCallback((result: EditWaitResult) => {
    if (result.kind === 'ready') {
      onPlyReady(`/api/splat?key=${encodeURIComponent(result.splatS3Key)}`, result.splatS3Key);
      setLiveStatus('3D hairstyle render is ready. Fresh cut.');
    } else if (result.kind === 'failed' || result.kind === 'timeout') {
      pipelineHadErrorRef.current = true;
      // editBuildError is written for users (never upstream detail).
      setPipelineError(result.kind === 'failed' && result.error ? result.error : BUILD_BUSY_ERROR);
    }
  }, [onPlyReady]);

  const pushParams = useCallback(
    (next: HairParams) => {
      const newHistory = [...history.slice(0, historyIndex + 1), next];
      setHistory(newHistory);
      setHistoryIndex(newHistory.length - 1);
      setLiveStatus(`Hair parameters updated. Top length ${next.topLength.toFixed(1)}, side length ${next.sideLength.toFixed(1)}, back length ${next.backLength.toFixed(1)}, messiness ${next.messiness.toFixed(1)}, taper ${next.taper.toFixed(1)}.`);
      onParamsChange(next);
    },
    [history, historyIndex, onParamsChange]
  );
  void pushParams; // retained for slider/param flows

  // ── Pipeline session persistence & refresh recovery ───────────────
  // On mount: restore loading UI if a pipeline was in-flight when the page refreshed.
  useEffect(() => {
    if (!projectId) return;
    const key = `${PIPELINE_SESSION_PREFIX}${projectId}`;
    try {
      const raw = sessionStorage.getItem(key);
      if (!raw) return;
      const saved = JSON.parse(raw) as PipelineSessionState;
      if (Date.now() - saved.startedAt > PIPELINE_MAX_AGE_MS) {
        sessionStorage.removeItem(key);
        return;
      }
      // The edit kept running on the server through either phase (the image
      // edit, then the 3D build): restore the loading UI and reconnect to it.
      // Carry saved progress into the phase useEffect so it doesn't reset to 0.
      restoredProgressRef.current = { sketch: saved.sketchProgress, hairstep: saved.hairstepProgress };
      processingRef.current = true;
      pendingPromptRef.current = saved.prompt ?? '';
      editJobIdRef.current = saved.jobId ?? null;
      setPhase(saved.phase);
      recoveryRef.current = { jobId: saved.jobId, startedAt: saved.startedAt, prompt: saved.prompt };
      setIsRecovering(true);
      setLiveStatus(saved.phase === 'hairstep' ? 'Reconnecting to your 3D render…' : 'Reconnecting to your edit…');
    } catch { /* corrupt entry — ignore */ }
  }, [projectId]);

  // Once the project document is in, reconnect to the edit build that was
  // running when the page refreshed (it kept going on the server).
  useEffect(() => {
    const saved = recoveryRef.current;
    if (!isRecovering || !saved || !projectId || projectDoc === undefined) return;
    recoveryRef.current = null;
    const finish = () => {
      processingRef.current = false;
      setPhase('idle');
      setIsRecovering(false);
      sessionStorage.removeItem(`${PIPELINE_SESSION_PREFIX}${projectId}`);
    };
    const jobId = projectDoc ? recoverEditJobId(projectDoc, saved) : null;
    if (!jobId) {
      // The refresh beat the edit request to the server: nothing is running.
      if (saved.prompt) setPrompt(saved.prompt);
      pipelineHadErrorRef.current = true;
      setPipelineError('Your edit was interrupted by the refresh — tap send to try again.');
      finish();
      return;
    }
    editJobIdRef.current = jobId;
    void waitForEditBuild(jobId, (photoKey) => {
      onImageUpdated(`/api/img?key=${encodeURIComponent(photoKey)}`, photoKey);
      setPhase('hairstep');
    }).then((result) => {
      if (result.kind === 'abandoned') return;
      applyEditResult(result);
      finish();
    });
  }, [isRecovering, projectDoc, projectId, waitForEditBuild, applyEditResult, onImageUpdated]);

  // Persist phase + progress to sessionStorage so a refresh can restore it.
  const pipelineSessionKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (projectId) pipelineSessionKeyRef.current = `${PIPELINE_SESSION_PREFIX}${projectId}`;
  }, [projectId]);

  // Mark unloading so the pipeline finally-block skips cleanup and sessionStorage survives the refresh.
  useEffect(() => {
    const onBeforeUnload = () => { isUnloadingRef.current = true; };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  const runPromptPipeline = async (submittedPrompt: string, referenceImageDataUrl?: string) => {
    if (processingRef.current) return;
    if (!submittedPrompt.trim()) return;

    // Gate behind paywall if out of credits (skipped entirely in FREE_MODE)
    if (!FREE_MODE && !paywallDisabled && !isAllowlisted && typeof userCredits === 'number' && userCredits <= 0) {
      setShowPricing(true);
      return;
    }

    if (onUncertain && UNCERTAIN_PATTERNS.some(p => p.test(submittedPrompt))) {
      onUncertain();
    }
    if (!latestImageUrl) {
      setPipelineError('No image available. Please scan first.');
      return;
    }

    processingRef.current = true;
    pipelineHadErrorRef.current = false;
    pendingPromptRef.current = submittedPrompt;
    editJobIdRef.current = null;
    setPipelineError(null);
    setPhase('sketch');

    // Always edit from the original selfie to prevent facial drift across iterations.
    if (!originalImageUrlRef.current) originalImageUrlRef.current = latestImageUrl;
    const imageForEdit = originalImageUrlRef.current;

    const currentProfile = buildCurrentProfilePayload({
      ...profile,
      currentStyle: { ...profile.currentStyle, params: currentParams },
    });

    // Claim a render station for the GPU step so the UI can show whether this
    // render is running or waiting in line behind the primary worker's container cap.
    // Best-effort: if the claim fails we just don't show queue state.
    const claimRenderStation = async () => {
      try {
        const claim = await claimStation({ sessionId: sessionId ?? undefined });
        stationJobIdRef.current = claim.jobId;
        setStationJobId(claim.jobId);
        if (stationHeartbeatRef.current) clearInterval(stationHeartbeatRef.current);
        stationHeartbeatRef.current = setInterval(() => {
          const id = stationJobIdRef.current;
          if (id) void heartbeatStation({ jobId: id }).catch(() => {});
        }, 3000);
      } catch { /* queue UI is a nicety, never block the render on it */ }
    };

    try {
      if (projectId) {
        // Server-driven: one job makes the edited photo and builds the head
        // from it, saving both (and this prompt, for Recap) to the project, so a
        // closed tab or a refresh at any point doesn't lose the edit. The server
        // also wakes the GPU worker while the image edit runs.
        const fingerprint = await getVisitorId();
        console.log('[EditPanel] submitting to edit-job', { imageUrl: imageForEdit, prompt: submittedPrompt });
        const startRes = await fetch('/api/edit-job', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ projectId, prompt: submittedPrompt, imageUrl: imageForEdit, referenceImageDataUrl, currentProfile, fingerprint }),
        });
        const start = await startRes.json().catch(() => null) as { jobId?: string; error?: string } | null;
        if (startRes.status === 402) {
          setShowPricing(true);
          return;
        }
        if (startRes.status !== 202 || !start?.jobId) {
          console.error(`[EditPanel] edit job did not start (HTTP ${startRes.status}):`, start);
          pipelineHadErrorRef.current = true;
          setPipelineError(userFacingError(startRes.status, start?.error, EDIT_FAILED_ERROR));
          return;
        }
        // Remember the job so a refresh can reconnect to it.
        editJobIdRef.current = start.jobId;
        const sessionKey = pipelineSessionKeyRef.current;
        if (sessionKey) {
          try {
            const raw = sessionStorage.getItem(sessionKey);
            if (raw) sessionStorage.setItem(sessionKey, JSON.stringify({ ...(JSON.parse(raw) as PipelineSessionState), jobId: start.jobId }));
          } catch { /* ignore */ }
        }
        setPrompt('');
        if (referenceImageDataUrl) setHairReference(null);
        const result = await waitForEditBuild(start.jobId, (photoKey) => {
          onImageUpdated(`/api/img?key=${encodeURIComponent(photoKey)}`, photoKey);
          setLiveStatus('Updated hairstyle image generated. Starting 3D render.');
          setPhase('hairstep');
          void claimRenderStation();
        });
        if (result.kind === 'abandoned') return;
        applyEditResult(result);
        return;
      }

      // No project to save to: the browser drives the edit itself.
      // Pre-warm the primary-worker GPU container in parallel with the image edit. Image generation
      // takes ~8-12s and the container's cold start is ~6-8s, so waking it now
      // overlaps that cold start with the image edit instead of stacking it onto the
      // facelift step that follows. Fire-and-forget: a miss just means the facelift
      // call pays the cold start as before, so failures are swallowed.
      void fetch('/api/facelift/warmup', { method: 'POST' }).catch(() => {});

      console.log('[EditPanel] submitting to gemini-hair-edit', { imageUrl: imageForEdit, sessionId, prompt: submittedPrompt });
      const editRes = await fetch('/api/gemini-hair-edit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageUrl: imageForEdit, prompt: submittedPrompt, referenceImageDataUrl, sessionId, currentProfile }),
      });
      console.log('[EditPanel] gemini-hair-edit HTTP status:', editRes.status);
      const editRaw = await editRes.text();
      console.log('[EditPanel] gemini-hair-edit raw response:', editRaw.slice(0, 300));
      let editData: { ok: boolean; newImageUrl?: string; error?: string; editReport?: unknown };
      try { editData = JSON.parse(editRaw); }
      catch {
        console.error(`[EditPanel] gemini-hair-edit returned non-JSON (HTTP ${editRes.status})`);
        pipelineHadErrorRef.current = true;
        setPipelineError(EDIT_FAILED_ERROR);
        return;
      }
      if (!editData.ok || !editData.newImageUrl) {
        console.error('[EditPanel] gemini-hair-edit failed:', editData);
        pipelineHadErrorRef.current = true;
        setPipelineError(userFacingError(editRes.status, editData.error, EDIT_FAILED_ERROR));
        return;
      }
      const newImageUrl = editData.newImageUrl;
      onImageUpdated(newImageUrl);
      setLastEditReport(sanitizeEditReport(editData.editReport ?? null));
      setLiveStatus('Updated hairstyle image generated. Starting 3D render.');
      setPrompt('');
      if (referenceImageDataUrl) setHairReference(null);

      setPhase('hairstep');
      await claimRenderStation();

      // newImageUrl is already a data:image/png;base64,… URL — pass directly to facelift.
      const fingerprint = await getVisitorId();
      const faceliftRes = await fetch('/api/facelift', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ imageDataUrl: newImageUrl, outputName: 'edit-output', fingerprint }),
      });
      const faceliftRaw = await faceliftRes.text();
      let faceliftData: { splatUrl?: string; error?: string; splatS3Key?: string };
      try { faceliftData = JSON.parse(faceliftRaw); }
      catch {
        console.error(`[EditPanel] facelift returned non-JSON (HTTP ${faceliftRes.status}):`, faceliftRaw.slice(0, 500));
        pipelineHadErrorRef.current = true;
        setPipelineError(BUILD_BUSY_ERROR);
        return;
      }
      if (!faceliftData.splatUrl) {
        if (faceliftRes.status === 402) {
          setShowPricing(true);
          return;
        }
        console.error(`[EditPanel] facelift failed (HTTP ${faceliftRes.status}):`, faceliftData);
        pipelineHadErrorRef.current = true;
        setPipelineError(userFacingError(faceliftRes.status, faceliftData.error, BUILD_BUSY_ERROR));
        return;
      }

      onPlyReady(`/api/splat?url=${encodeURIComponent(faceliftData.splatUrl)}`, faceliftData.splatS3Key);
      setLiveStatus('3D hairstyle render is ready. Fresh cut.');
    } catch (err) {
      if (!pipelineHadErrorRef.current) {
        console.error('[EditPanel] pipeline failed:', err);
        pipelineHadErrorRef.current = true;
        setPipelineError(EDIT_FAILED_ERROR);
      }
    } finally {
      // Cancel intervals immediately — don't wait for the useEffect round-trip
      if (sketchIntervalRef.current) { clearInterval(sketchIntervalRef.current); sketchIntervalRef.current = null; }
      if (hairstepIntervalRef.current) { clearInterval(hairstepIntervalRef.current); hairstepIntervalRef.current = null; }
      // Give up the render station so the next person in line advances. The row
      // also ages out on its own if this never runs (crash/refresh).
      if (stationHeartbeatRef.current) { clearInterval(stationHeartbeatRef.current); stationHeartbeatRef.current = null; }
      if (stationJobIdRef.current) {
        const id = stationJobIdRef.current;
        stationJobIdRef.current = null;
        void releaseStation({ jobId: id }).catch(() => {});
        setStationJobId(null);
      }
      // If the page is unloading (user refreshed), skip the phase reset so the sessionStorage
      // entry survives and the recovery logic can restore the loading UI on the next load.
      if (!isUnloadingRef.current) {
        setPhase('idle');
        processingRef.current = false;
      }
    }
  };

  const isBusy = phase !== 'idle';

  // Submit handler: nudge the user with a fading hint when the prompt is empty
  // instead of disabling the Apply button.
  const handleApply = () => {
    if (isBusy || isPreparingReference) return;
    // On mobile a tap-selected suggestion is applied directly (no prompt box).
    const resolvedPrompt = resolveApplyPrompt(isMobile, selectedChip, prompt);
    const promptToApply = resolvedPrompt.trim() || (hairReference ? REFERENCE_ONLY_PROMPT : '');
    if (!promptToApply.trim()) {
      emptyHintTimers.current.forEach(clearTimeout);
      setEmptyHint('shown');
      emptyHintTimers.current = [
        setTimeout(() => setEmptyHint('fading'), 2700),
        setTimeout(() => setEmptyHint('hidden'), 3000),
      ];
      return;
    }
    void runPromptPipeline(promptToApply, hairReference?.dataUrl);
    setPrompt('');
    clearChipSelection();
  };

  const handleReferenceFile = async (file: File | undefined) => {
    if (!file || isBusy) return;
    setReferenceError(null);
    setIsPreparingReference(true);
    try {
      const prepared = await prepareHairReference(file);
      setHairReference(prepared);
      setLiveStatus('Hair reference image attached.');
    } catch (error) {
      setReferenceError(error instanceof Error ? error.message : 'Could not attach that image.');
    } finally {
      setIsPreparingReference(false);
    }
  };

  useEffect(() => () => emptyHintTimers.current.forEach(clearTimeout), []);

  // On unmount mid-render (e.g. navigating away), stop the heartbeat and release
  // the station. If this doesn't run, the row ages out on its own.
  useEffect(() => () => {
    if (stationHeartbeatRef.current) clearInterval(stationHeartbeatRef.current);
    const id = stationJobIdRef.current;
    if (id) void releaseStation({ jobId: id }).catch(() => {});
  }, [releaseStation]);

  // ── Barber chatter ─────────────────────────

  const [chatterIdx, setChatterIdx] = useState(0);
  useEffect(() => {
    if (!isBusy) return;
    setChatterIdx(0);
    const timer = setInterval(() => setChatterIdx(i => i + 1), 2600);
    return () => clearInterval(timer);
  }, [isBusy, phase]);
  const chatterList = CHATTER[phase === 'hairstep' ? 'hairstep' : 'sketch'];
  const chatter = chatterList[chatterIdx % chatterList.length];

  const [sketchProgress, setSketchProgress] = useState(0);
  const [hairstepProgress, setHairstepProgress] = useState(0);
  const sketchIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const hairstepIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const prevPhaseRef = useRef<'idle' | 'sketch' | 'hairstep'>('idle');
  // Tracks the prompt currently being processed so it can be saved to sessionStorage for recovery
  const pendingPromptRef = useRef<string>('');
  // The running edit build's job id, saved with the hairstep entry so a refresh can reconnect.
  const editJobIdRef = useRef<string | null>(null);

  useEffect(() => {
    const prev = prevPhaseRef.current;
    prevPhaseRef.current = phase;

    // Consume any restored progress values (set before setPhase() on refresh recovery)
    const restored = restoredProgressRef.current;
    if (restored) restoredProgressRef.current = null;

    const sessionKey = pipelineSessionKeyRef.current;
    const startedAt = Date.now();

    if (phase === 'sketch') {
      if (sketchIntervalRef.current) clearInterval(sketchIntervalRef.current);
      const initSketch = restored?.sketch ?? 0;
      const initHairstep = restored?.hairstep ?? 0;
      setSketchProgress(initSketch);
      setHairstepProgress(initHairstep);
      const savedPrompt = pendingPromptRef.current;
      // Use the startedAt already in sessionStorage if recovering (don't overwrite it)
      if (sessionKey && !restored) {
        try { sessionStorage.setItem(sessionKey, JSON.stringify({ phase: 'sketch', sketchProgress: initSketch, hairstepProgress: initHairstep, startedAt, prompt: savedPrompt, jobId: editJobIdRef.current ?? undefined } satisfies PipelineSessionState)); } catch { /* ignore */ }
      }
      // 400ms ticks, 2% per tick → ~88% over ~17.6s with 1.4s CSS ease-out transition for silk-smooth animation
      sketchIntervalRef.current = setInterval(() => {
        setSketchProgress(p => {
          const next = p < 88 ? p + 2 : p;
          if (sessionKey) {
            try {
              // Keep the job id (known once the server answers) so a refresh mid-edit can reconnect.
              const raw = sessionStorage.getItem(sessionKey);
              const prev2 = raw ? (JSON.parse(raw) as PipelineSessionState) : null;
              sessionStorage.setItem(sessionKey, JSON.stringify({ phase: 'sketch', sketchProgress: next, hairstepProgress: 0, startedAt: prev2?.startedAt ?? startedAt, prompt: savedPrompt, jobId: editJobIdRef.current ?? prev2?.jobId } satisfies PipelineSessionState));
            } catch { /* ignore */ }
          }
          return next;
        });
      }, 400);
    } else if (phase === 'hairstep') {
      if (sketchIntervalRef.current) { clearInterval(sketchIntervalRef.current); sketchIntervalRef.current = null; }
      setSketchProgress(100);
      if (hairstepIntervalRef.current) clearInterval(hairstepIntervalRef.current);
      const initHairstep = restored?.hairstep ?? 0;
      setHairstepProgress(initHairstep);
      // Use the startedAt already in sessionStorage if recovering (don't overwrite it)
      if (sessionKey && !restored) {
        try { sessionStorage.setItem(sessionKey, JSON.stringify({ phase: 'hairstep', sketchProgress: 100, hairstepProgress: initHairstep, startedAt, jobId: editJobIdRef.current ?? undefined } satisfies PipelineSessionState)); } catch { /* ignore */ }
      }
      // ~133ms ticks, 0.8% per tick → ~84% over ~14s (6x faster than the prior ~84s pace)
      hairstepIntervalRef.current = setInterval(() => {
        setHairstepProgress(p => {
          const next = p < 84 ? p + 0.8 : p;
          if (sessionKey) {
            try {
              const raw = sessionStorage.getItem(sessionKey);
              const prev2 = raw ? (JSON.parse(raw) as PipelineSessionState) : null;
              sessionStorage.setItem(sessionKey, JSON.stringify({ phase: 'hairstep', sketchProgress: 100, hairstepProgress: next, startedAt: prev2?.startedAt ?? startedAt, jobId: editJobIdRef.current ?? prev2?.jobId } satisfies PipelineSessionState));
            } catch { /* ignore */ }
          }
          return next;
        });
      }, 133);
    } else if (phase === 'idle' && prev !== 'idle') {
      // Intervals were already killed in the finally block; kill again defensively
      if (sketchIntervalRef.current) { clearInterval(sketchIntervalRef.current); sketchIntervalRef.current = null; }
      if (hairstepIntervalRef.current) { clearInterval(hairstepIntervalRef.current); hairstepIntervalRef.current = null; }
      if (sessionKey) {
        try { sessionStorage.removeItem(sessionKey); } catch { /* ignore */ }
      }
      if (pipelineHadErrorRef.current) {
        const timer = setTimeout(() => { setSketchProgress(0); setHairstepProgress(0); }, 2200);
        return () => clearTimeout(timer);
      } else {
        // Both bars complete simultaneously when facelift output arrives
        setSketchProgress(100);
        setHairstepProgress(100);
        setFreshCut(true);
        const timer = setTimeout(() => { setSketchProgress(0); setHairstepProgress(0); }, 1600);
        const t2 = setTimeout(() => setFreshCut(false), 2100);
        return () => { clearTimeout(timer); clearTimeout(t2); };
      }
    }
  }, [phase]);

  // Fly a clicked suggestion chip along a quick curved arc into the prompt box,
  // then pop its text into the textarea. Falls back to a plain fill when motion
  // is reduced or the Web Animations API is unavailable (e.g. jsdom).
  const flyChipToPrompt = (chipEl: HTMLElement, chip: string) => {
    const target = promptTextareaRef.current;
    const reduce = typeof window !== 'undefined'
      && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!target || reduce || typeof chipEl.animate !== 'function') {
      setPrompt(chip);
      return;
    }

    const start = chipEl.getBoundingClientRect();
    const end = target.getBoundingClientRect();

    const clone = chipEl.cloneNode(true) as HTMLElement;
    Object.assign(clone.style, {
      position: 'fixed',
      left: `${start.left}px`,
      top: `${start.top}px`,
      width: `${start.width}px`,
      height: `${start.height}px`,
      margin: '0',
      zIndex: '9999',
      pointerEvents: 'none',
      willChange: 'transform, opacity',
    } as Partial<CSSStyleDeclaration>);
    document.body.appendChild(clone);

    const anim = clone.animate(
      computeChipFlightKeyframes(start, end),
      CHIP_FLIGHT_OPTIONS,
    );

    anim.onfinish = () => {
      clone.remove();
      setPrompt(chip);
      // Quick pop on the textarea as the text lands.
      target.classList.remove('prompt-land');
      void target.offsetWidth;
      target.classList.add('prompt-land');
    };
  };

  const promptTextarea = (
    <>
    <textarea
      ref={promptTextareaRef}
      id="hair-edit-prompt"
      aria-label={t('Describe the haircut you want')}
      aria-describedby="hair-edit-prompt-chips"
      className={`prompt-input input-soft w-full rounded-xl px-3 py-2 resize-none ${isMobile ? 'h-16' : 'h-20'}`}
      wrap="soft"
      placeholder={t(PROMPT_PLACEHOLDER)}
      value={prompt}
      maxLength={MAX_PROMPT_LENGTH}
      // The box never scrolls: its capacity is what fits (a paste is trimmed to fit).
      onChange={(e) => {
        const next = e.target.value;
        // Only growing text is held to the box; deleting is always allowed.
        setPrompt(next.length > prompt.length ? fitToBox(e.currentTarget, next) : next);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleApply(); }
      }}
    />
    </>
  );

  const genderIcon = <GenderIcon gender={gender} />;

  const referencePicker = (
    <>
      <input
        ref={referenceInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        disabled={isBusy || isPreparingReference}
        onChange={(event) => {
          void handleReferenceFile(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
      {hairReference ? (
        <div className="hair-reference-thumb" title={t('Hair reference attached')}>
          {/* A local data URL is intentional here: it is already normalized and is never fetched remotely. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={hairReference.dataUrl} alt={t('Selected haircut reference')} />
          <button
            type="button"
            className="hair-reference-remove"
            aria-label={t('Remove haircut reference')}
            disabled={isBusy}
            onClick={() => { setHairReference(null); setReferenceError(null); }}
          >
            ×
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="hair-reference-add"
          aria-label={t('Add a haircut reference photo')}
          title={t('Add haircut reference')}
          disabled={isBusy || isPreparingReference}
          onClick={() => referenceInputRef.current?.click()}
        >
          {isPreparingReference ? <span className="btn-spinner" aria-hidden /> : (
            // Filled image icon (sun + mountains cut out): attaches a haircut reference photo.
            <svg width="19" height="19" viewBox="2.4 2.4 19.2 19.2" aria-hidden>
              <path
                fill="currentColor"
                fillRule="evenodd"
                d="M6 3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3Z M9 7.2a1.8 1.8 0 1 0 0 3.6a1.8 1.8 0 1 0 0-3.6Z M5.8 18.3l4.3-5.1 2.9 3.1 2.4-2.6 2.9 3.4v1.2Z"
              />
            </svg>
          )}
        </button>
      )}
    </>
  );

  const applyButton = (
    <button
      type="submit"
      disabled={isBusy || isPreparingReference}
      aria-label={t('Apply hair edit request')}
      className="btn btn-tomato btn-snap btn-apply flex-1"
      style={{ padding: isMobile ? '10px 12px' : '14px 16px', fontSize: 14, fontWeight: 700, letterSpacing: '0.02em', borderRadius: 12 }}
    >
      {isBusy ? (
        <><span className="btn-spinner" aria-hidden />{phase === 'sketch' ? t('Styling…') : t('Rendering…')}</>
      ) : (
        <span className="inline-flex items-center gap-1.5"><ScissorsIcon />{t('Apply')}</span>
      )}
    </button>
  );

  return (
    <>
    {(!tryOnActive || (isMobile && !toolsInMenu)) && (
    <div className={`flex-shrink-0 rounded-2xl ${isMobile ? 'overflow-visible relative' : 'overflow-hidden'}`} style={{ background: 'var(--biscuit-lt)', border: '1px solid rgba(42,32,26,0.1)', boxShadow: '0 30px 60px -24px rgba(0,0,0,0.45)' }}>
    {!tryOnActive && (
    <aside className={`relative flex flex-col text-[var(--ink)] ${isMobile ? 'gap-3 px-4 pt-4 pb-3' : 'gap-6 px-5 pt-6 pb-2'}`} aria-label={t('Hair editor controls')}>
      <div className="sr-only" aria-live="polite" aria-atomic="true">{liveStatus}</div>

      {/* FRESH CUT stamp — slams in when a render lands */}
      {freshCut && (
        <div className="stamp-fresh" aria-hidden>
          <span>{t('FRESH CUT')}</span>
          <span className="stamp-fresh-sub inline-flex items-center gap-1"><ScissorsIcon size={12} /> {t('shapeup approved')}</span>
        </div>
      )}

      {/* Prompt */}
      <form onSubmit={(e) => { e.preventDefault(); handleApply(); }} className={`flex flex-col ${isMobile ? 'gap-2' : 'gap-3'}`}>
        {isMobile ? (
          <div className="flex flex-wrap gap-2 items-stretch">
            {/* Half the row; on a narrow (e.g. zoomed-in) screen, once it would drop under
                160px it takes its own full line and the buttons wrap below it. */}
            <div className="prompt-frame" style={{ flex: '1 1 50%', minWidth: 160 }}>
              {promptTextarea}
            </div>
            {applyButton}
            {referencePicker}
          </div>
        ) : (
          <div className="prompt-frame">
            {promptTextarea}
          </div>
        )}
        {referenceError && (
          <p role="alert" className="font-sans text-[10.5px] leading-snug text-[var(--cherry)] px-0.5">
            {referenceError}
          </p>
        )}
        <div id="hair-edit-prompt-chips" className="cut-list" role="group" aria-label={t('Trending cuts')}>
          <div className="cut-list-head">
            {cutSearchOpen ? (
              <input
                autoFocus
                type="search"
                className="cut-list-search"
                value={cutQuery}
                placeholder={t('Search cuts…')}
                aria-label={t('Search trending cuts')}
                onChange={(e) => setCutQuery(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); closeCutSearch(); } }}
                onBlur={() => { if (!cutQuery.trim()) closeCutSearch(); }}
              />
            ) : (
              <button type="button" className="cut-list-title" onClick={() => setCutSearchOpen(true)} title={t('Search trending cuts')}>
                {t('Trending cuts')}
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
                  <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
                </svg>
              </button>
            )}
            <button
              type="button"
              onClick={() => { toggleGender(); clearChipSelection(); }}
              className="chip-gender chip-gender-nudge"
              aria-label={`Showing ${gender === 'mens' ? "men's" : "women's"} cuts — tap to switch to ${gender === 'mens' ? "women's" : "men's"} styles`}
              title={`Showing ${gender === 'mens' ? "men's" : "women's"} styles — tap to switch`}
              /* outline + icon share one color: muted blue for men, muted pink for women */
              style={{ color: gender === 'mens' ? '#6d8bb0' : '#c97f95', borderColor: 'currentColor' }}
            >
              {genderIcon}
            </button>
          </div>
          {/* Keyed by gender so the list re-forms (mist → text) whenever it switches. */}
          <div
            key={gender}
            ref={cutListScrollRef}
            className="cut-list-scroll"
            data-collapsed={cutListCollapsed || undefined}
            aria-hidden={cutListCollapsed || undefined}
            style={{ height: cutListHeight }}
          >
            {visibleChips.length === 0 && (
              <p className="cut-list-empty">{t('No cuts match')} “{cutQuery.trim()}”</p>
            )}
            {visibleChips.map((chip, i) => {
              const showPreview = (el: HTMLElement) => {
                const r = el.getBoundingClientRect();
                setChipPreview({ label: chip, left: r.left, right: r.right, centerY: r.top + r.height / 2 });
              };
              const isSelected = isMobile && selectedChip === chip;
              return (
                <button
                  key={chip}
                  type="button"
                  aria-pressed={isMobile ? isSelected : undefined}
                  // Mobile: tap to select (glow border + pinned preview), tap
                  // again to un-select. Desktop: fly the chip into the prompt box.
                  onClick={isMobile
                    ? (e) => {
                        const next = nextSelectedChip(selectedChip, chip);
                        setSelectedChip(next);
                        if (next) showPreview(e.currentTarget); else setChipPreview(null);
                      }
                    : (e) => flyChipToPrompt(e.currentTarget, chip)}
                  // Hover preview is desktop-only — mobile can't hover.
                  onMouseEnter={isMobile ? undefined : (e) => showPreview(e.currentTarget)}
                  onMouseLeave={isMobile ? undefined : () => setChipPreview(null)}
                  onFocus={isMobile ? undefined : (e) => showPreview(e.currentTarget)}
                  onBlur={isMobile ? undefined : () => setChipPreview(null)}
                  className={`cut-list-item${isSelected ? ' chip-selected' : ''}`}
                  style={{ '--i': i } as React.CSSProperties}
                >
                  {chip}
                </button>
              );
            })}
          </div>
          <div
            className="cut-list-grip"
            aria-label={cutListCollapsed ? t('Open the trending cuts list') : t('Resize the trending cuts list')}
            title={cutListCollapsed ? t('Drag down to open · double-click to fit') : t('Drag to resize · drag up to fold · double-click to fit')}
            {...cutListResizeHandle}
          >
            <span aria-hidden />
          </div>
        </div>
        <HairPreviewBubble preview={chipPreview} />
        <div className={isMobile ? 'contents' : 'relative flex gap-2'}>
          {!isMobile && applyButton}
          {!isMobile && referencePicker}
          {emptyHint !== 'hidden' && (
            <div
              role="status"
              className="fixed inset-0 z-50 flex items-center justify-center pointer-events-none"
              style={{
                opacity: emptyHint === 'fading' ? 0 : 1,
                transition: 'opacity 0.3s ease',
              }}
            >
              <div
                className="flex items-center justify-center gap-3 rounded-2xl px-10 py-8 text-center shadow-2xl font-sans"
                style={{ background: '#ffffff', color: 'var(--char)', width: 'min(90vw, 26rem)', fontSize: 'calc(0.875rem * 1.15)', fontWeight: 500 }}
              >
                <span aria-hidden><ScissorsIcon size={20} /></span>
                <span>
                  Enter your desired hairstyle<br />
                  in the toolbox!
                </span>
              </div>
            </div>
          )}
        </div>
        <div className={`pipeline-collapse ${isBusy ? 'pipeline-collapse-open' : ''}`} aria-hidden={!isBusy}>
          <div className="pipeline-collapse-inner">
          <div
            className="pipeline-wrapper"
            role="status"
            aria-live="polite"
            aria-label={phase === 'sketch' ? 'Sketching hair edit' : 'Rendering hairstyle in 3D'}
          >
            {/* Stage 1 — Blueprint */}
            <div className="pipeline-stage">
              <div className="pipeline-stage-header">
                <div className="flex items-center gap-2">
                  <span className={`stage-pip ${
                    sketchProgress >= 100
                      ? 'stage-pip-done'
                      : phase === 'sketch'
                        ? 'stage-pip-active stage-pip-blueprint'
                        : 'stage-pip-idle'
                  }`} />
                  <span className={`font-serif italic text-xs ${phase === 'sketch' ? 'text-[var(--ink)]' : 'text-[var(--smoke)]'}`}>
                    Sketching the cut
                  </span>
                </div>
                <span className="font-mono text-[10px] text-[var(--smoke)]">
                  {sketchProgress >= 100 ? '✓' : sketchProgress < 1 ? '—' : `${Math.round(sketchProgress)}%`}
                </span>
              </div>
              <div
                className="progress-track"
                role="progressbar"
                aria-label={t("Sketching the cut progress")}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(sketchProgress)}
              >
                <div
                  className="progress-fill progress-fill-blueprint"
                  style={{ width: `${sketchProgress}%` }}
                >
                  {sketchProgress > 0 && sketchProgress < 100 && (
                    <div className="progress-shimmer" aria-hidden />
                  )}
                </div>
              </div>
            </div>

            {/* Stage 2 — 3D Model (Facelift) */}
            <div className="pipeline-stage">
              <div className="pipeline-stage-header">
                <div className="flex items-center gap-2">
                  <span className={`stage-pip ${
                    hairstepProgress >= 100
                      ? 'stage-pip-done'
                      : isQueued
                        ? 'stage-pip-idle'
                        : phase === 'hairstep'
                          ? 'stage-pip-active stage-pip-3d'
                          : 'stage-pip-idle'
                  }`} />
                  <span className={`font-serif italic text-xs ${phase === 'hairstep' || hairstepProgress > 0 ? 'text-[var(--ink)]' : 'text-[var(--smoke)]'}`}>
                    {isQueued ? 'Waiting for a chair' : 'Sculpting in 3D'}
                  </span>
                </div>
                <span className="font-mono text-[10px] text-[var(--smoke)]">
                  {hairstepProgress >= 100 ? '✓' : phase === 'sketch' ? '—' : isQueued ? 'in line' : hairstepProgress < 1 ? '…' : `${Math.round(hairstepProgress)}%`}
                </span>
              </div>
              <div
                className="progress-track"
                role="progressbar"
                aria-label={t("Sculpting in 3D progress")}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(hairstepProgress)}
              >
                <div
                  className={`progress-fill progress-fill-3d${isQueued ? ' progress-fill-queued' : ''}`}
                  style={{ width: isQueued ? '100%' : `${hairstepProgress}%` }}
                >
                  {(isQueued || (hairstepProgress > 0 && hairstepProgress < 100)) && (
                    <div className="progress-shimmer" aria-hidden />
                  )}
                </div>
              </div>
              {isQueued && (
                <p className="font-sans text-[10.5px] leading-snug text-[var(--smoke)] mt-1.5 flex items-center gap-1.5" aria-live="polite">
                  <span aria-hidden className="inline-block w-1.5 h-1.5 rounded-full" style={{ background: 'var(--tomato)' }} />
                  {station && station.queuePosition > 1
                    ? `All ${station.capacity} chairs full — you're #${station.queuePosition} in line. Hang tight, your render starts the moment one frees up.`
                    : `All chairs full — you're next up. Your render starts the moment one frees up.`}
                </p>
              )}
            </div>

            {/* Rotating barber chatter */}
            <p key={chatter} className="chatter-line font-serif italic text-[11.5px] text-[var(--smoke)] text-center">
              {t(chatter)}
            </p>
          </div>
          </div>
        </div>
        {pipelineError && (
          <div className="error-shake px-3 py-2 rounded-lg bg-[rgba(217,78,58,0.08)] border border-[rgba(217,78,58,0.3)] text-[var(--cherry)] text-xs font-serif italic">
            <span className="font-sans text-[9px] uppercase tracking-wider mr-2 font-semibold not-italic">{t('oops')}</span>
            {t(pipelineError)}
          </div>
        )}
      </form>

    </aside>
    )}
    {/* On mobile the 360° card lives inside the same toolbox rectangle (unless it's in the wrench menu). */}
    {isMobile && !toolsInMenu && (
      <BarberVideoCard
        isMobile
        onRequestVideo={onRequestVideo}
        videoState={videoState}
        videoProgress={videoProgress}
        videoUrl={videoUrl}
        videoExt={videoExt}
        projectName={projectName}
        editPrompts={editPrompts}
        extraActions={cardActions}
        onCancelVideo={onCancelVideo}
      />
    )}
    </div>
    )}

    {/* Barber video — 360° clip of the cut (desktop: its own card) */}
    {!isMobile && (
      <BarberVideoCard
        onRequestVideo={onRequestVideo}
        videoState={videoState}
        videoProgress={videoProgress}
        videoUrl={videoUrl}
        videoExt={videoExt}
        projectName={projectName}
        editPrompts={editPrompts}
        extraActions={cardActions}
        onCancelVideo={onCancelVideo}
        dock={barberDock}
      />
    )}

    {/* Quick try-ons style list, under the 360° card while try-ons are on. */}
    {tryOnActive && tryOnPanel}

    {!FREE_MODE && showPricing && (
      <PricingPopup
        onDismiss={() => setShowPricing(false)}
        returnUrl={projectId ? `/studio/${projectId}` : undefined}
      />
    )}
  </>
  );
}
