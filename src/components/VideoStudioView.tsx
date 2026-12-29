import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Film,
  Mic,
  Pause,
  Play,
  RotateCcw,
  Save,
  Send,
  Smartphone,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  DEFAULT_SLIDE_FRAMES,
  INTRO_DURATION_FRAMES,
  OUTRO_DURATION_FRAMES,
  formatFramesToTimecode,
  formatPhp,
  getPricePerSqm,
  type PropertyListing,
  type ReelPlan,
  type StudioSettings,
} from '../scraper/types';
import { buildPublishingUploadKit } from '../utils/uploadKit';
import { buildCapCutScriptPackage } from '../content/capcutScript';
import { normalizeForTaglishTts } from '../content/pronunciation';
import { PhilippinesZoomMap } from './PhilippinesZoomMap';
import { CaseFilePreview } from './CaseFilePreview';
import {
  BROADCAST_THEME,
  REGION_TAGLINE,
  SOURCE_META,
  estimateMonthlyAmortization,
  getActiveCaption,
  getDiscountPercent,
  getOccupancyLabel,
  getRealListingImagePath,
  getRegionSlug,
  getSmartHighlight,
  groupListingsByRegion,
  pickTopDeals,
} from '../remotion/theme';

interface VideoStudioViewProps {
  listings: PropertyListing[];
  settings: StudioSettings;
  selectedListingId: string | null;
  geminiConfigured: boolean;
  discordConfigured: boolean;
  onUpdateScript: (
    listingId: string,
    narrationScript: string,
  ) => Promise<void>;
  onGenerateScript: (
    listingId: string,
    mode: 'ai' | 'template',
  ) => Promise<void>;
  onSendDiscordAlert: (videoUrl?: string) => Promise<void>;
}

interface TimelineSegment {
  kind: 'intro' | 'top-deals' | 'chapter' | 'property' | 'comparison' | 'outro';
  startFrame: number;
  endFrame: number;
  durationFrames: number;
  listing?: PropertyListing;
  previousListing?: PropertyListing;
  propertyIndex?: number;
  chapterNumber?: number;
  region?: 'Metro Manila' | 'Luzon' | 'Visayas' | 'Mindanao';
  regionCount?: number;
  audioPath?: string | null;
}

const REGION_CENTER: Record<
  'Metro Manila' | 'Luzon' | 'Visayas' | 'Mindanao',
  { city: string; province: string }
> = {
  'Metro Manila': { city: 'Manila', province: 'Metro Manila' },
  Luzon: { city: 'Santa Rosa', province: 'Laguna' },
  Visayas: { city: 'Cebu City', province: 'Cebu' },
  Mindanao: { city: 'Davao City', province: 'Davao del Sur' },
};

const TOP_DEALS_FRAMES = 180;
const CHAPTER_FRAMES = 78;
const COMPARISON_FRAMES = 156;

interface AudioManifestState {
  generatedAt?: string;
  model?: string;
  voice?: string;
  geminiCount?: number;
  edgeFallbackCount?: number;
  clips?: Record<string, { audioPath: string; durationInFrames: number; engine: string }>;
}

export const VideoStudioView: React.FC<VideoStudioViewProps> = ({
  listings,
  settings,
  selectedListingId,
  geminiConfigured,
  discordConfigured,
  onUpdateScript,
  onGenerateScript,
  onSendDiscordAlert,
}) => {
  const fps = settings.fps || 24;

  const [formatMode, setFormatMode] = useState<'reels' | 'full' | 'shorts'>('reels');
  const [weeklyReels, setWeeklyReels] = useState<ReelPlan[]>([]);
  const [reelIndex, setReelIndex] = useState(0);
  const [isBuildingReels, setIsBuildingReels] = useState(false);
  const [shortIndex, setShortIndex] = useState(0);
  const [manifest, setManifest] = useState<AudioManifestState | null>(null);
  const [isGeneratingAudio, setIsGeneratingAudio] = useState(false);
  const [audioStatusMsg, setAudioStatusMsg] = useState<string | null>(null);
  const [showCapCutBackup, setShowCapCutBackup] = useState(false);

  const [currentFrame, setCurrentFrame] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<1 | 1.5 | 2>(1);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [draftScript, setDraftScript] = useState('');
  const [isSavingScript, setIsSavingScript] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isAlertingDiscord, setIsAlertingDiscord] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [doneChunks, setDoneChunks] = useState<Record<number, boolean>>({});
  const lastSpokenRef = useRef<string>('');
  const realAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    fetch('/api/audio/manifest')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setManifest(data as AudioManifestState);
      })
      .catch(() => {
        // Optional manifest
      });
    fetch('/api/reels')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { reels?: ReelPlan[] } | null) => {
        if (data?.reels && Array.isArray(data.reels)) setWeeklyReels(data.reels);
      })
      .catch(() => {
        // Optional weekly reels
      });
  }, []);

  const topDeals = useMemo(() => pickTopDeals(listings, 3), [listings]);
  const regionGroups = useMemo(() => groupListingsByRegion(listings), [listings]);
  const lowestEight = useMemo(
    () => [...listings].sort((a, b) => a.minimumBidPrice - b.minimumBidPrice).slice(0, 8),
    [listings],
  );

  const { segments, totalFrames } = useMemo(() => {
    const clips = manifest?.clips ?? {};
    const segs: TimelineSegment[] = [];
    let cursor = 0;

    const introDur = clips['intro']?.durationInFrames ?? INTRO_DURATION_FRAMES;
    segs.push({
      kind: 'intro',
      startFrame: cursor,
      endFrame: cursor + introDur,
      durationFrames: introDur,
      audioPath: clips['intro']?.audioPath ?? null,
    });
    cursor += introDur;

    const topDur = clips['top-deals']?.durationInFrames ?? TOP_DEALS_FRAMES;
    segs.push({
      kind: 'top-deals',
      startFrame: cursor,
      endFrame: cursor + topDur,
      durationFrames: topDur,
      audioPath: clips['top-deals']?.audioPath ?? null,
    });
    cursor += topDur;

    let prev: PropertyListing | undefined;
    regionGroups.forEach((group, gIdx) => {
      const rKey = getRegionSlug(group.region);
      const rDur = clips[rKey]?.durationInFrames ?? CHAPTER_FRAMES;
      segs.push({
        kind: 'chapter',
        startFrame: cursor,
        endFrame: cursor + rDur,
        durationFrames: rDur,
        chapterNumber: gIdx + 1,
        region: group.region,
        regionCount: group.items.length,
        audioPath: clips[rKey]?.audioPath ?? null,
      });
      cursor += rDur;

      group.items.forEach(({ listing, globalIndex }) => {
        const k = listing.id.replace(/[^a-zA-Z0-9_-]/g, '');
        const dur =
          clips[k]?.durationInFrames ??
          listing.durationInFrames ??
          DEFAULT_SLIDE_FRAMES;
        segs.push({
          kind: 'property',
          startFrame: cursor,
          endFrame: cursor + dur,
          durationFrames: dur,
          listing,
          previousListing: prev,
          propertyIndex: globalIndex,
          audioPath: clips[k]?.audioPath ?? listing.audioPath ?? null,
        });
        cursor += dur;
        prev = listing;
      });
    });

    segs.push({
      kind: 'comparison',
      startFrame: cursor,
      endFrame: cursor + COMPARISON_FRAMES,
      durationFrames: COMPARISON_FRAMES,
    });
    cursor += COMPARISON_FRAMES;

    const outroDur = clips['outro']?.durationInFrames ?? OUTRO_DURATION_FRAMES;
    segs.push({
      kind: 'outro',
      startFrame: cursor,
      endFrame: cursor + outroDur,
      durationFrames: outroDur,
      audioPath: clips['outro']?.audioPath ?? null,
    });
    cursor += outroDur;

    return { segments: segs, totalFrames: cursor };
  }, [listings, regionGroups, manifest]);

  const activeSegment = useMemo(() => {
    return (
      segments.find(
        (seg) => currentFrame >= seg.startFrame && currentFrame < seg.endFrame,
      ) ?? segments[segments.length - 1]
    );
  }, [segments, currentFrame]);

  const activeSegmentIndex = segments.indexOf(activeSegment);
  const localFrame = Math.max(0, currentFrame - activeSegment.startFrame);
  const localProgress = Math.min(
    1,
    localFrame / Math.max(1, activeSegment.durationFrames),
  );

  // Active Reel (7 Weekly Case-Files)
  const safeReelIdx = Math.min(Math.max(0, reelIndex), Math.max(0, weeklyReels.length - 1));
  const activeReel = weeklyReels[safeReelIdx];
  const reelDurationFrames =
    (activeReel && manifest?.clips?.[activeReel.id]?.durationInFrames) ??
    activeReel?.durationInFrames ??
    1680;
  const reelProgress =
    formatMode === 'reels'
      ? Math.min(1, currentFrame / Math.max(1, reelDurationFrames))
      : localProgress;

  // Active Short listing
  const safeShortIdx = Math.min(Math.max(0, shortIndex), Math.max(0, listings.length - 1));
  const activeShort = listings[safeShortIdx];
  const shortClipKey = activeShort?.id.replace(/[^a-zA-Z0-9_-]/g, '') ?? '';
  const shortDurationFrames =
    manifest?.clips?.[shortClipKey]?.durationInFrames ??
    activeShort?.durationInFrames ??
    DEFAULT_SLIDE_FRAMES;
  const shortProgress =
    formatMode === 'shorts'
      ? Math.min(1, (currentFrame % Math.max(1, shortDurationFrames)) / Math.max(1, shortDurationFrames))
      : localProgress;

  useEffect(() => {
    if (!selectedListingId) return;
    if (formatMode === 'shorts') {
      const idx = listings.findIndex((l) => l.id === selectedListingId);
      if (idx >= 0) {
        setShortIndex(idx);
        setCurrentFrame(0);
        setIsPlaying(false);
      }
      return;
    }
    const match = segments.find(
      (s) => s.kind === 'property' && s.listing?.id === selectedListingId,
    );
    if (match) {
      setCurrentFrame(match.startFrame);
      setIsPlaying(false);
    }
  }, [selectedListingId, segments, formatMode, listings]);

  useEffect(() => {
    if (formatMode === 'reels') {
      setDraftScript(activeReel?.narrationScript ?? '');
      return;
    }
    const targetListing = formatMode === 'shorts' ? activeShort : activeSegment.listing;
    if (targetListing) {
      setDraftScript(targetListing.narrationScript ?? '');
    } else {
      setDraftScript('');
    }
  }, [formatMode, activeReel?.id, activeShort?.id, activeSegment.kind, activeSegment.listing?.id]);

  // Playback loop
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastTime = performance.now();
    const limit =
      formatMode === 'reels'
        ? reelDurationFrames
        : formatMode === 'shorts'
          ? shortDurationFrames
          : totalFrames;

    const tick = (now: number) => {
      const elapsedSec = (now - lastTime) / 1000;
      lastTime = now;
      setCurrentFrame((prev) => {
        const next = prev + elapsedSec * fps * playbackRate;
        if (next >= limit - 1) {
          setIsPlaying(false);
          return limit - 1;
        }
        return next;
      });
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, fps, playbackRate, totalFrames, formatMode, shortDurationFrames, reelDurationFrames]);

  // Real audio clip playback when generated, or gentle browser preview voice fallback.
  useEffect(() => {
    const stopAll = () => {
      if (realAudioRef.current) {
        realAudioRef.current.pause();
        realAudioRef.current = null;
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };

    if (!isPlaying || !voiceEnabled) {
      stopAll();
      lastSpokenRef.current = '';
      return;
    }

    const activeAudioPath =
      formatMode === 'reels'
        ? (activeReel && (manifest?.clips?.[activeReel.id]?.audioPath ?? activeReel.audioPath)) ?? null
        : formatMode === 'shorts'
          ? manifest?.clips?.[shortClipKey]?.audioPath ?? activeShort?.audioPath ?? null
          : activeSegment.audioPath ?? null;

    const key =
      formatMode === 'reels'
        ? `reel:${activeReel?.id ?? ''}`
        : formatMode === 'shorts'
          ? `short:${activeShort?.id ?? ''}`
          : `${activeSegment.kind}:${activeSegment.listing?.id ?? activeSegment.region ?? 'static'}`;

    if (lastSpokenRef.current === key) return;
    lastSpokenRef.current = key;
    stopAll();

    if (activeAudioPath) {
      const audio = new Audio(`/${activeAudioPath.replace(/^\/+/, '')}`);
      audio.playbackRate = playbackRate;
      realAudioRef.current = audio;
      void audio.play().catch(() => {
        // Fallback blocked by autoplay policy
      });
      return;
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const textToSpeak =
        formatMode === 'reels'
          ? activeReel?.narrationScript ?? ''
          : formatMode === 'shorts'
            ? activeShort?.narrationScript ?? ''
            : activeSegment.kind === 'property'
              ? activeSegment.listing?.narrationScript ?? ''
              : activeSegment.kind === 'intro'
                ? `Welcome to ${settings.brokerageName}. This week features ${listings.length} foreclosed properties across the Philippines.`
                : activeSegment.kind === 'chapter' && activeSegment.region
                  ? `Moving to ${activeSegment.region}.`
                  : activeSegment.kind === 'outro'
                    ? `Subscribe to ${settings.brokerageName} for weekly foreclosed updates.`
                    : '';
      if (!textToSpeak) return;
      const utt = new SpeechSynthesisUtterance(normalizeForTaglishTts(textToSpeak));
      const voices = window.speechSynthesis.getVoices();
      const chosen =
        voices.find((v) => /fil[-_]ph|tl[-_]ph/i.test(v.lang)) ||
        voices.find((v) => /en[-_]ph/i.test(v.lang)) ||
        voices.find((v) => /female|ava|aria|samantha/i.test(v.name));
      if (chosen) {
        utt.voice = chosen;
        utt.lang = chosen.lang;
      }
      utt.rate = Math.min(1.3, 0.96 * playbackRate);
      window.speechSynthesis.speak(utt);
    }
  }, [
    isPlaying,
    voiceEnabled,
    formatMode,
    activeReel,
    activeSegment,
    activeShort,
    shortClipKey,
    manifest,
    playbackRate,
    settings,
    listings.length,
  ]);

  useEffect(() => {
    return () => {
      if (realAudioRef.current) realAudioRef.current.pause();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const uploadKit = useMemo(
    () => buildPublishingUploadKit(listings, settings, fps),
    [listings, settings, fps],
  );
  const capcutPkg = useMemo(
    () => buildCapCutScriptPackage(listings, settings),
    [listings, settings],
  );

  const handleBuildWeeklyReels = async () => {
    setIsBuildingReels(true);
    setAudioStatusMsg('Filtering listings with real house photos & building evergreen Case-File Reels…');
    try {
      const res = await fetch('/api/reels/generate', { method: 'POST' });
      const body = (await res.json().catch(() => ({}))) as {
        error?: string;
        reels?: ReelPlan[];
      };
      if (!res.ok) {
        setAudioStatusMsg(body.error || 'Could not build Reels.');
        return;
      }
      if (body.reels) {
        setWeeklyReels(body.reels);
        setReelIndex(0);
        setCurrentFrame(0);
        setAudioStatusMsg(
          body.reels.length > 0
            ? `Built ${body.reels.length} photo-verified Case-File Reels (evergreen, no day labels). Ready for 1-call Gemini TTS!`
            : '0 photo-verified Reels built — no listings in the current batch had verified real house photos. Download the Excel tracker or run the GitHub scraper.',
        );
      }
    } catch (err) {
      setAudioStatusMsg((err as Error).message);
    } finally {
      setIsBuildingReels(false);
    }
  };

  const handleGenerateVoiceover = async () => {
    setIsGeneratingAudio(true);
    const isReels = formatMode === 'reels';
    setAudioStatusMsg(
      isReels
        ? 'Generating all photo-verified Reels in 1 pure Gemini TTS call & splitting on pauses…'
        : 'Generating full pure Gemini TTS voiceover in 1 call & syncing clips…',
    );
    try {
      const res = await fetch('/api/audio/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(isReels ? { target: 'reels' } : {}),
      });
      const body = (await res.json().catch(() => ({}))) as {
        error?: string;
        manifest?: AudioManifestState;
      };
      if (!res.ok) {
        setAudioStatusMsg(body.error || 'Pure Gemini TTS voiceover requires GEMINI_API_KEY.');
        return;
      }
      if (body.manifest) {
        setManifest(body.manifest);
        const total = Object.keys(body.manifest.clips ?? {}).length;
        const fresh = body.manifest.geminiCount ?? 0;
        const cached = Math.max(0, total - fresh);
        setAudioStatusMsg(
          `Synced ${total} pure Gemini voiceover clips (${fresh} newly generated, ${cached} from cache).`,
        );
      }
    } catch (err) {
      setAudioStatusMsg((err as Error).message);
    } finally {
      setIsGeneratingAudio(false);
    }
  };

  const copyText = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((curr) => (curr === key ? null : curr));
    }, 1800);
  };

  const downloadCapCutSrt = () => {
    const blob = new Blob([`${capcutPkg.srtText}\n`], {
      type: 'application/x-subrip;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'capcut_script.srt';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const jumpToSegment = (index: number) => {
    const clamped = Math.max(0, Math.min(segments.length - 1, index));
    setCurrentFrame(segments[clamped].startFrame);
    lastSpokenRef.current = '';
  };

  const handleSaveScript = async () => {
    const target = formatMode === 'shorts' ? activeShort : activeSegment.listing;
    if (!target) return;
    setIsSavingScript(true);
    try {
      await onUpdateScript(target.id, draftScript);
    } finally {
      setIsSavingScript(false);
    }
  };

  const handleRegenerate = async (mode: 'ai' | 'template') => {
    const target = formatMode === 'shorts' ? activeShort : activeSegment.listing;
    if (!target) return;
    setIsGenerating(true);
    try {
      await onGenerateScript(target.id, mode);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSendAlert = async () => {
    setIsAlertingDiscord(true);
    try {
      await onSendDiscordAlert();
    } finally {
      setIsAlertingDiscord(false);
    }
  };

  const unoccupiedCount = listings.filter((l) => l.occupancyStatus === 'Unoccupied').length;
  const lowestBid =
    listings.length > 0 ? Math.min(...listings.map((l) => l.minimumBidPrice)) : 0;
  const sourcesCount = new Set(listings.map((l) => l.source)).size;
  const clipCount = Object.keys(manifest?.clips ?? {}).length;

  const currentTotalLimit =
    formatMode === 'reels'
      ? reelDurationFrames
      : formatMode === 'shorts'
        ? shortDurationFrames
        : totalFrames;
  const editableListing =
    formatMode === 'reels'
      ? activeReel?.listing
      : formatMode === 'shorts'
        ? activeShort
        : activeSegment.listing;

  return (
    <div className="space-y-6">
      {/* Studio Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/75 rounded-lg">
          <button
            type="button"
            onClick={() => {
              setFormatMode('reels');
              setCurrentFrame(0);
              setIsPlaying(false);
              lastSpokenRef.current = '';
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              formatMode === 'reels'
                ? 'bg-red-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            Photo Reels (9:16)
          </button>
          <button
            type="button"
            onClick={() => {
              setFormatMode('shorts');
              setCurrentFrame(0);
              setIsPlaying(false);
              lastSpokenRef.current = '';
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              formatMode === 'shorts'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Film className="w-3.5 h-3.5" />
            All Cards ({listings.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api/export/excel"
            download="PH-Foreclosed-Master-List.xlsx"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Download Excel (.xlsx)
          </a>
          <button
            type="button"
            onClick={() => void handleBuildWeeklyReels()}
            disabled={isBuildingReels}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-900 text-xs font-medium rounded-md transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {isBuildingReels ? 'Building Reels…' : 'Rebuild Reels'}
          </button>
          <button
            type="button"
            onClick={() => void handleGenerateVoiceover()}
            disabled={isGeneratingAudio || (formatMode === 'reels' && weeklyReels.length === 0)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium rounded-md transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Mic className="w-3.5 h-3.5" />
            {isGeneratingAudio
              ? 'Generating (1 Call)…'
              : formatMode === 'reels'
                ? 'Generate Voice (1 Call)'
                : 'Generate Synced Voiceover'}
          </button>
          {clipCount > 0 ? (
            <span className="text-xs text-slate-600 font-mono tabular-nums">
              {clipCount} clips synced
            </span>
          ) : null}
        </div>
      </div>

      {audioStatusMsg ? (
        <div className="text-xs text-slate-700 bg-white border border-slate-200 rounded-md px-3.5 py-2">
          {audioStatusMsg}
        </div>
      ) : null}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Stage Column */}
        <div className="xl:col-span-8 space-y-4">
          {formatMode === 'reels' ? (
            <div className="flex flex-col items-center gap-4 py-2">
              {weeklyReels.length > 0 ? (
                <div className="flex flex-wrap justify-center gap-1.5">
                  {weeklyReels.map((r, idx) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        setReelIndex(idx);
                        setCurrentFrame(0);
                        setIsPlaying(false);
                        lastSpokenRef.current = '';
                      }}
                      className={`px-2.5 py-1 text-[11px] font-bold rounded-md border transition-colors cursor-pointer ${
                        idx === safeReelIdx
                          ? 'bg-red-600 border-red-600 text-white'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {r.dayLabel}
                    </button>
                  ))}
                </div>
              ) : null}
              {activeReel ? (
                <>
                  <div className="relative w-full max-w-[340px] aspect-[9/16] rounded-xl overflow-hidden shadow-xl select-none border border-slate-800">
                    <CaseFilePreview
                      reel={activeReel}
                      allListings={listings}
                      settings={settings}
                      progress={reelProgress}
                    />
                  </div>
                  <div className="text-center space-y-0.5 max-w-sm">
                    <div className="text-xs font-bold text-slate-900">
                      {activeReel.dayName} · {activeReel.angleTitle}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {activeReel.listing.location.city}, {activeReel.listing.location.province} ·{' '}
                      {activeReel.narrationScript.split(/\s+/).filter(Boolean).length} words (~
                      {Math.round(activeReel.audioDurationSeconds ?? 70)}s)
                    </div>
                  </div>
                </>
              ) : (
                <div className="border border-dashed border-slate-300 bg-white rounded-xl p-10 text-center space-y-3 max-w-md">
                  <div className="text-sm font-semibold text-slate-800">
                    No photo-verified Reels available yet
                  </div>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    No Reels generated — zero listings in the current batch had verified real house photos. Push to GitHub and run the scraper (10 PH banks) to collect photo-backed listings, or download the full Excel tracker above.
                  </p>
                </div>
              )}
            </div>
          ) : formatMode === 'full' ? (
            <div
              className="relative aspect-video w-full rounded-lg overflow-hidden shadow-md select-none"
              style={{
                backgroundColor: BROADCAST_THEME.bg,
                color: BROADCAST_THEME.ink,
                fontFamily: BROADCAST_THEME.sans,
              }}
            >
              {activeSegment.kind === 'intro' ? (
                <div className="relative w-full h-full">
                  <div className="absolute right-[-20px] top-[-10px] bottom-[-10px] w-[58%] opacity-70 pointer-events-none">
                    <PhilippinesZoomMap
                      city="Manila"
                      province="Metro Manila"
                      region="Metro Manila"
                      progress={localProgress}
                      width={600}
                      height={560}
                      zoomStrength={0.18}
                    />
                  </div>
                  <div
                    className="absolute inset-0"
                    style={{
                      background:
                        'linear-gradient(105deg, rgba(11,12,16,0.98) 0%, rgba(11,12,16,0.88) 46%, rgba(11,12,16,0.32) 100%)',
                    }}
                  />
                  <div className="relative h-full p-7 sm:p-11 flex flex-col justify-between">
                    <div className="flex items-center justify-between text-xs sm:text-sm">
                      <span
                        className="font-semibold"
                        style={{ fontFamily: BROADCAST_THEME.serif }}
                      >
                        {settings.brokerageName}
                      </span>
                      <span
                        className="uppercase tracking-[0.14em] text-[11px]"
                        style={{ color: BROADCAST_THEME.inkMuted }}
                      >
                        Weekly Briefing
                      </span>
                    </div>

                    <div className="max-w-xl">
                      <div
                        className="text-[10px] sm:text-xs uppercase tracking-[0.2em] font-semibold mb-3"
                        style={{ color: BROADCAST_THEME.gold }}
                      >
                        Weekly Foreclosed Property Briefing
                      </div>
                      <h2
                        className="text-2xl sm:text-4xl lg:text-5xl font-semibold leading-[1.06] tracking-tight"
                        style={{ fontFamily: BROADCAST_THEME.serif }}
                      >
                        {listings.length} Curated Acquired Assets Across the Philippines
                      </h2>
                      <div
                        className="w-24 h-px my-4"
                        style={{ backgroundColor: BROADCAST_THEME.gold }}
                      />
                      <p
                        className="text-xs sm:text-sm leading-relaxed max-w-md"
                        style={{ color: BROADCAST_THEME.inkMuted }}
                      >
                        Bank and government foreclosed homes, condos, townhouses, and lots with pricing benchmarks and bidding dates.
                      </p>
                    </div>

                    <div
                      className="grid grid-cols-3 gap-6 pt-4 max-w-xl"
                      style={{ borderTop: `1px solid ${BROADCAST_THEME.border}` }}
                    >
                      <div>
                        <div className="text-[10px] uppercase tracking-[0.14em]" style={{ color: BROADCAST_THEME.inkSubtle }}>
                          Starting Bid
                        </div>
                        <div className="mt-1 text-sm sm:text-xl font-semibold font-mono tabular-nums" style={{ color: BROADCAST_THEME.goldBright }}>
                          {lowestBid > 0 ? formatPhp(lowestBid) : '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase tracking-[0.14em]" style={{ color: BROADCAST_THEME.inkSubtle }}>
                          Unoccupied
                        </div>
                        <div className="mt-1 text-sm sm:text-xl font-semibold font-mono tabular-nums">
                          {unoccupiedCount} of {listings.length}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase tracking-[0.14em]" style={{ color: BROADCAST_THEME.inkSubtle }}>
                          Institutions
                        </div>
                        <div className="mt-1 text-sm sm:text-xl font-semibold font-mono tabular-nums">
                          {sourcesCount} Sources
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ) : activeSegment.kind === 'top-deals' ? (
                <div className="h-full p-6 sm:p-9 flex flex-col justify-between">
                  <div
                    className="flex items-baseline justify-between pb-3"
                    style={{ borderBottom: `1px solid ${BROADCAST_THEME.border}` }}
                  >
                    <div>
                      <div className="text-[10px] uppercase tracking-[0.18em] font-semibold" style={{ color: BROADCAST_THEME.gold }}>
                        Standout Opportunities
                      </div>
                      <h2 className="text-xl sm:text-3xl font-semibold mt-1" style={{ fontFamily: BROADCAST_THEME.serif }}>
                        Top Three Deals This Week
                      </h2>
                    </div>
                    <span className="text-xs" style={{ color: BROADCAST_THEME.inkSubtle }}>
                      {settings.brokerageName}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-4 sm:gap-5 flex-1 mt-5">
                    {topDeals.map((deal, idx) => {
                      const disc = getDiscountPercent(deal);
                      const src = SOURCE_META[deal.source];
                      return (
                        <div
                          key={deal.id}
                          className="flex flex-col overflow-hidden"
                          style={{
                            border: `1px solid ${BROADCAST_THEME.border}`,
                            backgroundColor: BROADCAST_THEME.bgElevated,
                          }}
                        >
                          <div className="relative h-24 sm:h-32 overflow-hidden" style={{ backgroundColor: BROADCAST_THEME.bg }}>
                            {getRealListingImagePath(deal.imageUrl) ? (
                              <img
                                src={`/${getRealListingImagePath(deal.imageUrl)}`.replace(/^\/(https?:\/\/)/, '$1')}
                                alt={deal.location.city}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <PhilippinesZoomMap
                                city={deal.location.city}
                                province={deal.location.province}
                                region={deal.location.region}
                                progress={localProgress}
                                width={300}
                                height={190}
                                zoomStrength={0.68}
                              />
                            )}
                            <div className="absolute inset-0 bg-gradient-to-b from-black/20 to-black/60 pointer-events-none" />
                            <span
                              className="absolute top-2.5 left-3 text-sm sm:text-base font-semibold"
                              style={{ fontFamily: BROADCAST_THEME.serif, color: BROADCAST_THEME.goldBright }}
                            >
                              0{idx + 1}
                            </span>
                          </div>
                          <div className="p-3 sm:p-4 flex flex-col justify-between flex-1">
                            <div>
                              <div className="text-[10px] uppercase tracking-wider font-semibold" style={{ color: src.color }}>
                                {src.shortLabel}
                              </div>
                              <div className="text-sm sm:text-lg font-semibold mt-0.5 truncate" style={{ fontFamily: BROADCAST_THEME.serif }}>
                                {deal.location.city}
                              </div>
                              <div className="text-[11px] truncate" style={{ color: BROADCAST_THEME.inkSubtle }}>
                                {deal.location.province}
                              </div>
                            </div>
                            <div
                              className="pt-2.5 mt-2.5 flex items-baseline justify-between gap-2"
                              style={{ borderTop: `1px solid ${BROADCAST_THEME.border}` }}
                            >
                              <span className="font-mono tabular-nums text-xs sm:text-sm font-semibold" style={{ color: BROADCAST_THEME.goldBright }}>
                                {formatPhp(deal.minimumBidPrice)}
                              </span>
                              {disc ? (
                                <span className="font-mono text-[10px] sm:text-xs" style={{ color: BROADCAST_THEME.sage }}>
                                  −{disc}%
                                </span>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : activeSegment.kind === 'chapter' && activeSegment.region ? (
                <div className="grid grid-cols-12 h-full">
                  <div className="col-span-7 p-8 sm:p-12 flex flex-col justify-center">
                    <div className="font-mono text-xs tracking-[0.18em]" style={{ color: BROADCAST_THEME.gold }}>
                      SECTION 0{activeSegment.chapterNumber}
                    </div>
                    <h2 className="text-3xl sm:text-5xl font-semibold mt-3" style={{ fontFamily: BROADCAST_THEME.serif }}>
                      {activeSegment.region}
                    </h2>
                    <div className="w-16 h-px my-5" style={{ backgroundColor: BROADCAST_THEME.gold }} />
                    <p className="text-xs sm:text-base max-w-sm leading-relaxed" style={{ color: BROADCAST_THEME.inkMuted }}>
                      {REGION_TAGLINE[activeSegment.region]}
                    </p>
                    <div className="mt-5 text-[11px] uppercase tracking-[0.12em]" style={{ color: BROADCAST_THEME.inkSubtle }}>
                      {activeSegment.regionCount} Featured Listings
                    </div>
                  </div>
                  <div className="col-span-5" style={{ borderLeft: `1px solid ${BROADCAST_THEME.border}` }}>
                    <PhilippinesZoomMap
                      city={REGION_CENTER[activeSegment.region].city}
                      province={REGION_CENTER[activeSegment.region].province}
                      region={activeSegment.region}
                      progress={localProgress}
                      width={340}
                      height={480}
                      zoomStrength={0.55}
                    />
                  </div>
                </div>
              ) : activeSegment.kind === 'comparison' ? (
                <div className="h-full p-6 sm:p-9 flex flex-col justify-between">
                  <div className="pb-3" style={{ borderBottom: `1px solid ${BROADCAST_THEME.border}` }}>
                    <div className="text-[10px] uppercase tracking-[0.18em] font-semibold" style={{ color: BROADCAST_THEME.gold }}>
                      Quick Reference
                    </div>
                    <h2 className="text-xl sm:text-3xl font-semibold mt-1" style={{ fontFamily: BROADCAST_THEME.serif }}>
                      Lowest Entry Bids This Week
                    </h2>
                  </div>
                  <div className="flex-1 mt-3 text-xs overflow-hidden">
                    {lowestEight.map((item, idx) => {
                      const disc = getDiscountPercent(item);
                      return (
                        <div
                          key={item.id}
                          className="grid grid-cols-12 py-1.5 sm:py-2 items-center"
                          style={{ borderBottom: '1px solid rgba(232,222,200,0.08)' }}
                        >
                          <span className="col-span-1 font-mono" style={{ color: BROADCAST_THEME.gold }}>
                            0{idx + 1}
                          </span>
                          <span className="col-span-5 truncate">
                            {item.location.city},{' '}
                            <span style={{ color: BROADCAST_THEME.inkSubtle }}>{item.location.province}</span>
                          </span>
                          <span className="col-span-2 text-[11px]" style={{ color: SOURCE_META[item.source].color }}>
                            {SOURCE_META[item.source].shortLabel}
                          </span>
                          <span className="col-span-3 font-mono tabular-nums text-right" style={{ color: BROADCAST_THEME.goldBright }}>
                            {formatPhp(item.minimumBidPrice)}
                          </span>
                          <span className="col-span-1 font-mono text-right text-[11px]" style={{ color: BROADCAST_THEME.sage }}>
                            {disc ? `−${disc}%` : '—'}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : activeSegment.kind === 'outro' ? (
                <div className="relative w-full h-full">
                  <div className="absolute right-[-20px] top-[-10px] bottom-[-10px] w-[58%] opacity-60 pointer-events-none">
                    <PhilippinesZoomMap
                      city="Cebu City"
                      province="Cebu"
                      region="Visayas"
                      progress={localProgress}
                      width={600}
                      height={560}
                      zoomStrength={0.16}
                    />
                  </div>
                  <div
                    className="absolute inset-0"
                    style={{
                      background:
                        'linear-gradient(120deg, rgba(11,12,16,0.98) 0%, rgba(11,12,16,0.9) 55%, rgba(11,12,16,0.38) 100%)',
                    }}
                  />
                  <div className="relative h-full p-8 sm:p-12 flex flex-col justify-between">
                    <div
                      className="text-lg font-semibold"
                      style={{ fontFamily: BROADCAST_THEME.serif, color: BROADCAST_THEME.goldBright }}
                    >
                      {settings.brokerageName}
                    </div>
                    <div className="max-w-xl">
                      <div className="text-[11px] uppercase tracking-[0.18em] font-semibold mb-3" style={{ color: BROADCAST_THEME.gold }}>
                        Weekly Property Updates
                      </div>
                      <h2 className="text-2xl sm:text-4xl font-semibold leading-tight" style={{ fontFamily: BROADCAST_THEME.serif }}>
                        Follow {settings.brokerageName} for All {listings.length} Weekly Listings
                      </h2>
                      <p className="mt-3 text-xs sm:text-sm leading-relaxed" style={{ color: BROADCAST_THEME.inkMuted }}>
                        Check the video description for official institution links and bidding reminders. Always verify titles, taxes, and occupancy directly with the issuing bank or Pag-IBIG branch.
                      </p>
                    </div>
                    <div
                      className="flex flex-wrap items-center justify-between gap-4 pt-5 max-w-xl"
                      style={{ borderTop: `1px solid ${BROADCAST_THEME.border}` }}
                    >
                      <div>
                        <div className="text-[10px] uppercase tracking-[0.14em]" style={{ color: BROADCAST_THEME.inkSubtle }}>
                          YouTube Channel
                        </div>
                        <div className="mt-1 text-xs sm:text-sm font-mono" style={{ color: BROADCAST_THEME.goldBright }}>
                          {settings.ctaUrl || 'https://www.youtube.com/@PrimeAssetRealtyPH'}
                        </div>
                      </div>
                      <div className="text-[10px] uppercase tracking-[0.14em]" style={{ color: BROADCAST_THEME.inkMuted }}>
                        Like · Subscribe · Every Monday
                      </div>
                    </div>
                  </div>
                </div>
              ) : activeSegment.listing ? (
                <PropertyFullPreview
                  property={activeSegment.listing}
                  allListings={listings}
                  previousListing={activeSegment.previousListing}
                  index={activeSegment.propertyIndex ?? 0}
                  total={listings.length}
                  brokerageName={settings.brokerageName}
                  progress={localProgress}
                />
              ) : null}

              <div className="absolute bottom-0 left-0 right-0 h-[3px] bg-white/10">
                <div
                  className="h-full"
                  style={{
                    width: `${localProgress * 100}%`,
                    backgroundColor: BROADCAST_THEME.gold,
                  }}
                />
              </div>
            </div>
          ) : activeShort ? (
            /* 9:16 Vertical Shorts Preview Stage */
            <div className="flex flex-col items-center gap-3 py-2">
              <div
                className="relative w-full max-w-[340px] aspect-[9/16] rounded-xl overflow-hidden shadow-lg select-none"
                style={{
                  backgroundColor: BROADCAST_THEME.bg,
                  color: BROADCAST_THEME.ink,
                  fontFamily: BROADCAST_THEME.sans,
                }}
              >
                <ShortPreview
                  listing={activeShort}
                  allListings={listings}
                  index={safeShortIdx}
                  total={listings.length}
                  settings={settings}
                  progress={shortProgress}
                />
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <button
                  type="button"
                  onClick={() => {
                    setShortIndex((i) => Math.max(0, i - 1));
                    setCurrentFrame(0);
                    lastSpokenRef.current = '';
                  }}
                  disabled={safeShortIdx === 0}
                  className="px-2.5 py-1 border border-slate-200 bg-white rounded hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                >
                  Prev Short
                </button>
                <span className="font-mono tabular-nums">
                  Short {String(safeShortIdx + 1).padStart(2, '0')} / {String(listings.length).padStart(2, '0')}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setShortIndex((i) => Math.min(listings.length - 1, i + 1));
                    setCurrentFrame(0);
                    lastSpokenRef.current = '';
                  }}
                  disabled={safeShortIdx >= listings.length - 1}
                  className="px-2.5 py-1 border border-slate-200 bg-white rounded hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                >
                  Next Short
                </button>
              </div>
            </div>
          ) : null}

          {/* Transport Bar */}
          <div className="border border-slate-200 bg-white rounded-lg p-4 space-y-3">
            <div className="flex items-center gap-3">
              <span className="text-xs font-mono tabular-nums text-slate-700 w-12">
                {formatFramesToTimecode(currentFrame, fps)}
              </span>
              <input
                type="range"
                aria-label="Video timeline scrubber"
                min={0}
                max={Math.max(1, currentTotalLimit - 1)}
                value={Math.floor(currentFrame)}
                onChange={(e) => {
                  setCurrentFrame(Number(e.target.value));
                  lastSpokenRef.current = '';
                }}
                className="flex-1 accent-slate-900 cursor-pointer h-1.5"
              />
              <span className="text-xs font-mono tabular-nums text-slate-500 w-12 text-right">
                {formatFramesToTimecode(currentTotalLimit, fps)}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    formatMode === 'reels'
                      ? (setReelIndex((i) => Math.max(0, i - 1)), setCurrentFrame(0))
                      : formatMode === 'shorts'
                        ? (setShortIndex((i) => Math.max(0, i - 1)), setCurrentFrame(0))
                        : jumpToSegment(activeSegmentIndex - 1)
                  }
                  disabled={
                    formatMode === 'reels'
                      ? safeReelIdx <= 0
                      : formatMode === 'shorts'
                        ? safeShortIdx <= 0
                        : activeSegmentIndex <= 0
                  }
                  className="p-2 border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                  aria-label="Previous"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsPlaying((p) => !p)}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium rounded-md transition-colors cursor-pointer"
                >
                  {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  {isPlaying ? 'Pause' : 'Play'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    formatMode === 'reels'
                      ? (setReelIndex((i) => Math.min(weeklyReels.length - 1, i + 1)), setCurrentFrame(0))
                      : formatMode === 'shorts'
                        ? (setShortIndex((i) => Math.min(listings.length - 1, i + 1)), setCurrentFrame(0))
                        : jumpToSegment(activeSegmentIndex + 1)
                  }
                  disabled={
                    formatMode === 'reels'
                      ? safeReelIdx >= weeklyReels.length - 1
                      : formatMode === 'shorts'
                        ? safeShortIdx >= listings.length - 1
                        : activeSegmentIndex >= segments.length - 1
                  }
                  className="p-2 border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                  aria-label="Next"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCurrentFrame(0);
                    setIsPlaying(false);
                    lastSpokenRef.current = '';
                  }}
                  className="p-2 border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                  aria-label="Restart"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex items-center bg-slate-100 rounded-md p-0.5 border border-slate-200">
                  {([1, 1.5, 2] as const).map((rate) => (
                    <button
                      key={rate}
                      type="button"
                      onClick={() => setPlaybackRate(rate)}
                      className={`px-2.5 py-1 text-xs font-mono tabular-nums rounded transition-colors cursor-pointer ${
                        playbackRate === rate
                          ? 'bg-white text-slate-900 shadow-xs font-medium'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {rate}x
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setVoiceEnabled((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    voiceEnabled
                      ? 'bg-slate-900 border-slate-900 text-white'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {voiceEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                  {voiceEnabled ? 'Audio On' : 'Audio Off'}
                </button>
              </div>
            </div>
          </div>

          {/* Publishing Kit */}
          <div className="border border-slate-200 bg-white rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  YouTube &amp; Facebook Publishing Kit
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Titles, description with {uploadKit.chapterCount} chapters, hashtags, and thumbnail prompts.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleSendAlert()}
                disabled={isAlertingDiscord}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                {isAlertingDiscord
                  ? 'Sending…'
                  : discordConfigured
                    ? 'Send Kit to Discord'
                    : 'Test Discord Alert'}
              </button>
            </div>

            <div className="border border-slate-200 rounded-md p-3.5 bg-slate-50 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-3">
                <span className="font-semibold text-slate-800">
                  Best Hook Title ({uploadKit.hookTitle.length}/100)
                </span>
                <button
                  type="button"
                  onClick={() => void copyText('title', uploadKit.hookTitle)}
                  className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-900 font-medium cursor-pointer"
                >
                  {copiedKey === 'title' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedKey === 'title' ? 'Copied' : 'Copy'}
                </button>
              </div>
              <p className="text-sm font-semibold text-slate-900">{uploadKit.hookTitle}</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="border border-slate-200 rounded-md p-3.5 bg-slate-50 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-800">Hashtags &amp; Keywords</span>
                  <button
                    type="button"
                    onClick={() => void copyText('tags', uploadKit.hashtagsAndKeywords)}
                    className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-900 font-medium cursor-pointer"
                  >
                    {copiedKey === 'tags' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedKey === 'tags' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <p className="text-[11px] font-mono text-slate-700 leading-relaxed max-h-24 overflow-y-auto">
                  {uploadKit.hashtagsAndKeywords}
                </p>
              </div>
              <div className="border border-slate-200 rounded-md p-3.5 bg-slate-50 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-800">Facebook Caption</span>
                  <button
                    type="button"
                    onClick={() => void copyText('fb', uploadKit.facebookCaption)}
                    className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-900 font-medium cursor-pointer"
                  >
                    {copiedKey === 'fb' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedKey === 'fb' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <p className="text-[11px] text-slate-700 whitespace-pre-line max-h-24 overflow-y-auto leading-relaxed">
                  {uploadKit.facebookCaption}
                </p>
              </div>
            </div>

            <div className="border border-slate-200 rounded-md p-3.5 bg-slate-50 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-800">SEO Description &amp; Chapters</span>
                <button
                  type="button"
                  onClick={() => void copyText('desc', uploadKit.seoDescription)}
                  className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-900 font-medium cursor-pointer"
                >
                  {copiedKey === 'desc' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedKey === 'desc' ? 'Copied' : 'Copy All'}
                </button>
              </div>
              <pre className="text-[11px] font-mono text-slate-700 whitespace-pre-wrap max-h-36 overflow-y-auto leading-relaxed">
                {uploadKit.seoDescription}
              </pre>
            </div>
          </div>

          {/* Optional Manual CapCut Script Backup (collapsed by default) */}
          <div className="border border-slate-200 bg-white rounded-lg overflow-hidden">
            <button
              type="button"
              onClick={() => setShowCapCutBackup((s) => !s)}
              className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-slate-50 cursor-pointer"
            >
              <span className="text-xs font-semibold text-slate-800">
                Optional Manual Script Export (.srt / .txt)
              </span>
              <span className="text-xs text-slate-500">
                {showCapCutBackup ? 'Hide' : 'Show'}
              </span>
            </button>
            {showCapCutBackup ? (
              <div className="px-5 pb-5 pt-2 border-t border-slate-100 space-y-3">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={downloadCapCutSrt}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-md cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download .srt
                  </button>
                  <button
                    type="button"
                    onClick={() => void copyText('capcut-all', capcutPkg.chunkedPlainText)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 text-slate-800 rounded-md cursor-pointer"
                  >
                    {copiedKey === 'capcut-all' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedKey === 'capcut-all' ? 'Copied All' : 'Copy All Chunks'}
                  </button>
                </div>
                <div className="max-h-56 overflow-y-auto space-y-2">
                  {capcutPkg.chunks.map((chunk) => {
                    const isDone = Boolean(doneChunks[chunk.index]);
                    return (
                      <div
                        key={chunk.index}
                        className={`p-2.5 border rounded text-xs ${isDone ? 'bg-slate-100 border-slate-300' : 'bg-slate-50 border-slate-200'}`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <label className="inline-flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={isDone}
                              onChange={() => setDoneChunks((p) => ({ ...p, [chunk.index]: !p[chunk.index] }))}
                            />
                            <span className="font-mono font-semibold">
                              Chunk {String(chunk.index).padStart(2, '0')}
                            </span>
                            <span className="text-slate-500">{chunk.charCount}/500 chars</span>
                          </label>
                          <button
                            type="button"
                            onClick={() => void copyText(`c-${chunk.index}`, chunk.text)}
                            className="text-slate-700 hover:underline cursor-pointer"
                          >
                            {copiedKey === `c-${chunk.index}` ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                        <p className="text-[11px] text-slate-600 line-clamp-2">{chunk.text}</p>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>
        </div>

        {/* Right Side Panel: Script Editor & Sequence */}
        <div className="xl:col-span-4 space-y-5">
          <div className="border border-slate-200 bg-white rounded-lg p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Active Narration
              </h3>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {((formatMode === 'shorts' ? shortDurationFrames : activeSegment.durationFrames) / fps).toFixed(1)}s
              </span>
            </div>

            {editableListing ? (
              <div className="mt-3 space-y-3">
                <div className="text-xs text-slate-600">
                  {editableListing.source} · {editableListing.location.city},{' '}
                  {editableListing.location.province}
                </div>
                <textarea
                  value={draftScript}
                  onChange={(e) => setDraftScript(e.target.value)}
                  rows={6}
                  className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                  placeholder="Spoken narration script (45–55 words recommended)…"
                />
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span className="font-mono tabular-nums">
                    {draftScript.trim().split(/\s+/).filter(Boolean).length} words
                  </span>
                  <span>Reused in both 16:9 &amp; Short</span>
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleSaveScript}
                    disabled={isSavingScript}
                    className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium rounded-md transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {isSavingScript ? 'Saving…' : 'Save Script'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRegenerate(geminiConfigured ? 'ai' : 'template')}
                    disabled={isGenerating}
                    className="inline-flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-xs font-medium rounded-md transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {isGenerating
                      ? 'Generating…'
                      : geminiConfigured
                        ? 'Rewrite Script'
                        : 'Apply Template'}
                  </button>
                </div>
              </div>
            ) : (
              <p className="mt-3 text-xs text-slate-500 leading-relaxed">
                Select any property listing below to edit its narration. Changes automatically sync between the full weekly video and its vertical Short.
              </p>
            )}
          </div>

          <div className="border border-slate-200 bg-white rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                {formatMode === 'shorts' ? 'All 30 Shorts' : 'Broadcast Sequence'}
              </h3>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {formatMode === 'shorts' ? `${listings.length} clips` : `${segments.length} slides`}
              </span>
            </div>
            <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-100">
              {formatMode === 'shorts'
                ? listings.map((item, idx) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setShortIndex(idx);
                        setCurrentFrame(0);
                        lastSpokenRef.current = '';
                      }}
                      className={`w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                        idx === safeShortIdx ? 'bg-slate-100 text-slate-950' : 'hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium truncate">
                          {String(idx + 1).padStart(2, '0')}. {item.location.city}, {item.location.province}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {item.source} · {formatPhp(item.minimumBidPrice)}
                        </div>
                      </div>
                      <span className="text-[11px] font-mono text-slate-500 shrink-0">9:16</span>
                    </button>
                  ))
                : segments.map((seg, idx) => {
                    const isActive = idx === activeSegmentIndex;
                    return (
                      <button
                        key={`${seg.kind}-${seg.listing?.id ?? seg.region ?? idx}`}
                        type="button"
                        onClick={() => jumpToSegment(idx)}
                        className={`w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                          isActive ? 'bg-slate-100 text-slate-950' : 'hover:bg-slate-50 text-slate-700'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium truncate">
                            {seg.kind === 'intro'
                              ? 'Intro — Cover Briefing'
                              : seg.kind === 'top-deals'
                                ? 'Top Three Deals'
                                : seg.kind === 'chapter'
                                  ? `Section 0${seg.chapterNumber} — ${seg.region}`
                                  : seg.kind === 'comparison'
                                    ? 'Lowest Entry Bids Table'
                                    : seg.kind === 'outro'
                                      ? 'Outro — Acquisition Desk'
                                      : `${String((seg.propertyIndex ?? 0) + 1).padStart(2, '0')}. ${seg.listing?.location.city}, ${seg.listing?.location.province}`}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {seg.kind === 'property' && seg.listing
                              ? `${seg.listing.source} · ${formatPhp(seg.listing.minimumBidPrice)}`
                              : seg.kind === 'chapter'
                                ? `${seg.regionCount} listings`
                                : 'Editorial section'}
                          </div>
                        </div>
                        <span className="text-[11px] font-mono tabular-nums text-slate-500 shrink-0">
                          {formatFramesToTimecode(seg.startFrame, fps)}
                        </span>
                      </button>
                    );
                  })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

const PropertyFullPreview: React.FC<{
  property: PropertyListing;
  allListings: PropertyListing[];
  previousListing?: PropertyListing;
  index: number;
  total: number;
  brokerageName: string;
  progress: number;
}> = ({ property, allListings, previousListing, index, total, brokerageName, progress }) => {
  const pricePerSqm = getPricePerSqm(property);
  const monthlyEst = estimateMonthlyAmortization(property.minimumBidPrice);
  const discountPct = getDiscountPercent(property);
  const sourceMeta = SOURCE_META[property.source];
  const occupancy = getOccupancyLabel(property.occupancyStatus);
  const highlight = getSmartHighlight(property, allListings);
  const caption = getActiveCaption(property.narrationScript, progress, 76);
  const realPhotoPath = getRealListingImagePath(property.imageUrl);
  const realPhotoSrc = realPhotoPath
    ? /^https?:\/\//i.test(realPhotoPath)
      ? realPhotoPath
      : `/${realPhotoPath}`
    : null;

  return (
    <div className="grid grid-cols-12 h-full">
      <div className="col-span-7 relative overflow-hidden" style={{ backgroundColor: BROADCAST_THEME.bg }}>
        {realPhotoSrc ? (
          <>
            <img
              src={realPhotoSrc}
              alt={`${property.location.city} ${property.propertyType}`}
              className="w-full h-full object-cover"
              style={{ transform: `scale(${(1 + progress * 0.065).toFixed(4)})` }}
            />
            <div
              className="absolute inset-0"
              style={{
                background:
                  'linear-gradient(90deg, rgba(13,15,19,0.2) 0%, rgba(13,15,19,0.06) 72%, rgba(13,15,19,0.92) 100%)',
              }}
            />
            <div
              className="absolute inset-0"
              style={{
                background:
                  'linear-gradient(180deg, rgba(13,15,19,0.5) 0%, rgba(13,15,19,0) 30%, rgba(13,15,19,0.88) 100%)',
              }}
            />
            <div
              className="absolute bottom-11 left-5 w-24 h-28 sm:w-28 sm:h-36 overflow-hidden"
              style={{
                border: `1px solid ${BROADCAST_THEME.borderGold}`,
                backgroundColor: 'rgba(13,15,19,0.9)',
              }}
            >
              <PhilippinesZoomMap
                city={property.location.city}
                province={property.location.province}
                region={property.location.region}
                previousCity={previousListing?.location.city}
                previousProvince={previousListing?.location.province}
                previousRegion={previousListing?.location.region}
                progress={progress}
                width={220}
                height={270}
                zoomStrength={0.75}
              />
            </div>
          </>
        ) : (
          <>
            <div className="absolute inset-0">
              <PhilippinesZoomMap
                city={property.location.city}
                province={property.location.province}
                region={property.location.region}
                previousCity={previousListing?.location.city}
                previousProvince={previousListing?.location.province}
                previousRegion={previousListing?.location.region}
                progress={progress}
                width={640}
                height={600}
                zoomStrength={0.78}
              />
            </div>
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  'linear-gradient(180deg, rgba(13,15,19,0.55) 0%, rgba(13,15,19,0.06) 38%, rgba(13,15,19,0.82) 100%)',
              }}
            />
            <div className="absolute left-5 bottom-9 text-[9px] sm:text-[10px] uppercase tracking-[0.12em] text-stone-300/75">
              No official photo published · Verify on ocular inspection
            </div>
          </>
        )}

        <div className="absolute top-4 left-5 flex items-center gap-2 text-[10px] sm:text-xs uppercase tracking-[0.1em]">
          <span className="font-mono" style={{ color: BROADCAST_THEME.goldBright }}>
            {String(index + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}
          </span>
          <span className="opacity-40">·</span>
          <span>{brokerageName}</span>
        </div>

        {caption ? (
          <div className="absolute left-5 right-5 bottom-3 text-[11px] sm:text-xs leading-snug text-stone-100 drop-shadow">
            {caption}
          </div>
        ) : null}
      </div>

      <div
        className="col-span-5 p-5 sm:p-7 flex flex-col justify-between"
        style={{
          backgroundColor: BROADCAST_THEME.bgElevated,
          borderLeft: `1px solid ${BROADCAST_THEME.border}`,
        }}
      >
        <div>
          <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-[0.1em] font-semibold flex-wrap">
            <span style={{ color: sourceMeta.color }}>{sourceMeta.label}</span>
            <span style={{ color: BROADCAST_THEME.inkSubtle }}>·</span>
            <span style={{ color: occupancy.color }}>{occupancy.label}</span>
          </div>
          <h3
            className="text-xl sm:text-3xl font-semibold mt-2.5 leading-tight"
            style={{ fontFamily: BROADCAST_THEME.serif }}
          >
            {property.location.city}
          </h3>
          <div className="text-xs sm:text-sm font-medium mt-0.5" style={{ color: BROADCAST_THEME.goldBright }}>
            {property.location.province}
          </div>
          <div className="text-[11px] mt-1.5 line-clamp-2" style={{ color: BROADCAST_THEME.inkMuted }}>
            {property.propertyType} — {property.location.fullAddress}
          </div>
          {highlight ? (
            <div className="mt-2 text-[10px] uppercase tracking-[0.12em] font-semibold" style={{ color: BROADCAST_THEME.gold }}>
              {highlight}
            </div>
          ) : null}
        </div>

        <div
          className="py-3 my-1"
          style={{
            borderTop: `1px solid ${BROADCAST_THEME.border}`,
            borderBottom: `1px solid ${BROADCAST_THEME.border}`,
          }}
        >
          <div className="text-[9px] uppercase tracking-[0.16em]" style={{ color: BROADCAST_THEME.inkSubtle }}>
            Minimum Bid Price
          </div>
          <div
            className="text-xl sm:text-3xl font-semibold font-mono tabular-nums mt-0.5"
            style={{ color: BROADCAST_THEME.goldBright }}
          >
            {formatPhp(property.minimumBidPrice)}
          </div>
          {discountPct && property.estimatedMarketValue ? (
            <div className="mt-2">
              <div className="flex justify-between text-[10px]" style={{ color: BROADCAST_THEME.inkMuted }}>
                <span>Est. Market {formatPhp(property.estimatedMarketValue)}</span>
                <span className="font-mono font-semibold" style={{ color: BROADCAST_THEME.sage }}>
                  −{discountPct}%
                </span>
              </div>
              <div className="h-1 mt-1 bg-white/15 overflow-hidden">
                <div
                  className="h-full"
                  style={{
                    width: `${Math.round((property.minimumBidPrice / property.estimatedMarketValue) * 100)}%`,
                    backgroundColor: BROADCAST_THEME.gold,
                  }}
                />
              </div>
            </div>
          ) : null}
        </div>

        <div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
            <div>
              <div className="text-[9px] uppercase tracking-wider" style={{ color: BROADCAST_THEME.inkSubtle }}>
                Lot / Floor
              </div>
              <div className="font-mono tabular-nums text-[11px] sm:text-xs">
                {property.lotAreaSqm ? `${property.lotAreaSqm}m²` : '—'} / {property.floorAreaSqm ? `${property.floorAreaSqm}m²` : '—'}
              </div>
            </div>
            <div>
              <div className="text-[9px] uppercase tracking-wider" style={{ color: BROADCAST_THEME.inkSubtle }}>
                Price / sqm
              </div>
              <div className="font-mono tabular-nums text-[11px] sm:text-xs">
                {pricePerSqm ? formatPhp(pricePerSqm) : 'Verify'}
              </div>
            </div>
            <div>
              <div className="text-[9px] uppercase tracking-wider" style={{ color: BROADCAST_THEME.inkSubtle }}>
                Est. Monthly
              </div>
              <div className="font-mono tabular-nums text-[11px] sm:text-xs" style={{ color: BROADCAST_THEME.goldBright }}>
                ~{formatPhp(monthlyEst)}
              </div>
            </div>
            <div>
              <div className="text-[9px] uppercase tracking-wider" style={{ color: BROADCAST_THEME.inkSubtle }}>
                Deadline
              </div>
              <div className="font-mono tabular-nums text-[11px] sm:text-xs truncate">
                {property.biddingDeadline ?? 'Confirm'}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

const ShortPreview: React.FC<{
  listing: PropertyListing;
  allListings: PropertyListing[];
  index: number;
  total: number;
  settings: StudioSettings;
  progress: number;
}> = ({ listing, allListings, index, total, settings, progress }) => {
  const pricePerSqm = getPricePerSqm(listing);
  const monthlyEst = estimateMonthlyAmortization(listing.minimumBidPrice);
  const discountPct = getDiscountPercent(listing);
  const sourceMeta = SOURCE_META[listing.source];
  const occupancy = getOccupancyLabel(listing.occupancyStatus);
  const highlight = getSmartHighlight(listing, allListings);
  const caption = getActiveCaption(listing.narrationScript, progress, 42);
  const realPhotoPath = getRealListingImagePath(listing.imageUrl);
  const realPhotoSrc = realPhotoPath
    ? /^https?:\/\//i.test(realPhotoPath)
      ? realPhotoPath
      : `/${realPhotoPath}`
    : null;

  return (
    <div className="flex flex-col h-full w-full">
      <div className="relative h-[42%] overflow-hidden" style={{ backgroundColor: BROADCAST_THEME.bg }}>
        {realPhotoSrc ? (
          <>
            <img
              src={realPhotoSrc}
              alt={`${listing.location.city} ${listing.propertyType}`}
              className="w-full h-full object-cover"
              style={{ transform: `scale(${(1 + progress * 0.07).toFixed(4)})` }}
            />
            <div
              className="absolute inset-0"
              style={{
                background:
                  'linear-gradient(180deg, rgba(13,15,19,0.72) 0%, rgba(13,15,19,0.12) 45%, rgba(13,15,19,0.96) 100%)',
              }}
            />
            <div
              className="absolute bottom-3 right-4 w-16 h-20 overflow-hidden"
              style={{ border: `1px solid ${BROADCAST_THEME.borderGold}`, backgroundColor: 'rgba(13,15,19,0.9)' }}
            >
              <PhilippinesZoomMap
                city={listing.location.city}
                province={listing.location.province}
                region={listing.location.region}
                progress={progress}
                width={160}
                height={200}
                zoomStrength={0.65}
              />
            </div>
          </>
        ) : (
          <>
            <div className="absolute inset-0">
              <PhilippinesZoomMap
                city={listing.location.city}
                province={listing.location.province}
                region={listing.location.region}
                progress={progress}
                width={340}
                height={260}
                zoomStrength={0.74}
              />
            </div>
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  'linear-gradient(180deg, rgba(13,15,19,0.68) 0%, rgba(13,15,19,0.08) 45%, rgba(13,15,19,0.92) 100%)',
              }}
            />
          </>
        )}
        <div className="absolute top-4 left-4 right-4 flex justify-between items-center text-[11px]">
          <span className="font-semibold" style={{ fontFamily: BROADCAST_THEME.serif }}>
            {settings.brokerageName}
          </span>
          <span className="font-mono" style={{ color: BROADCAST_THEME.goldBright }}>
            {String(index + 1).padStart(2, '0')}/{String(total).padStart(2, '0')}
          </span>
        </div>
        {highlight ? (
          <div className="absolute bottom-3 left-4 text-[10px] uppercase tracking-[0.12em] font-semibold" style={{ color: BROADCAST_THEME.goldBright }}>
            {highlight}
          </div>
        ) : !realPhotoSrc ? (
          <div className="absolute bottom-3 left-4 text-[9px] uppercase tracking-[0.1em] text-stone-300/75">
            No photo published · Verify on ocular
          </div>
        ) : null}
      </div>

      <div className="flex-1 px-5 pt-3 pb-10 flex flex-col justify-between">
        <div>
          <div className="text-[10px] uppercase tracking-[0.1em] font-semibold flex items-center gap-1.5">
            <span style={{ color: sourceMeta.color }}>{sourceMeta.shortLabel}</span>
            <span style={{ color: BROADCAST_THEME.inkSubtle }}>·</span>
            <span style={{ color: occupancy.color }}>{occupancy.label}</span>
          </div>
          <h3 className="text-2xl font-semibold mt-1 leading-tight" style={{ fontFamily: BROADCAST_THEME.serif }}>
            {listing.location.city}
          </h3>
          <div className="text-xs" style={{ color: BROADCAST_THEME.inkMuted }}>
            {listing.location.province} · {listing.propertyType}
          </div>
        </div>

        <div
          className="py-3"
          style={{
            borderTop: `1px solid ${BROADCAST_THEME.border}`,
            borderBottom: `1px solid ${BROADCAST_THEME.border}`,
          }}
        >
          <div className="text-[9px] uppercase tracking-[0.14em]" style={{ color: BROADCAST_THEME.inkSubtle }}>
            Minimum Bid
          </div>
          <div className="flex items-baseline justify-between mt-0.5">
            <span className="font-mono text-2xl font-semibold" style={{ color: BROADCAST_THEME.goldBright }}>
              {formatPhp(listing.minimumBidPrice)}
            </span>
            {discountPct ? (
              <span className="font-mono text-xs font-semibold" style={{ color: BROADCAST_THEME.sage }}>
                −{discountPct}%
              </span>
            ) : null}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-[11px]">
          <div>
            <span className="text-[9px] uppercase block" style={{ color: BROADCAST_THEME.inkSubtle }}>Lot / Floor</span>
            <span className="font-mono">{listing.lotAreaSqm ?? '—'}m² / {listing.floorAreaSqm ?? '—'}m²</span>
          </div>
          <div>
            <span className="text-[9px] uppercase block" style={{ color: BROADCAST_THEME.inkSubtle }}>Price / sqm</span>
            <span className="font-mono">{pricePerSqm ? formatPhp(pricePerSqm) : 'Verify'}</span>
          </div>
          <div>
            <span className="text-[9px] uppercase block" style={{ color: BROADCAST_THEME.inkSubtle }}>Est. Monthly</span>
            <span className="font-mono" style={{ color: BROADCAST_THEME.goldBright }}>~{formatPhp(monthlyEst)}</span>
          </div>
          <div>
            <span className="text-[9px] uppercase block" style={{ color: BROADCAST_THEME.inkSubtle }}>Deadline</span>
            <span className="font-mono">{listing.biddingDeadline ?? 'Confirm'}</span>
          </div>
        </div>

        {caption ? (
          <div className="text-[11px] leading-snug text-center pt-2 text-stone-100 min-h-[34px]">
            {caption}
          </div>
        ) : null}
      </div>

      <div className="absolute bottom-0 left-0 right-0 h-[4px] bg-white/15">
        <div className="h-full" style={{ width: `${progress * 100}%`, backgroundColor: BROADCAST_THEME.gold }} />
      </div>
    </div>
  );
};
