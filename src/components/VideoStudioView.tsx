import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Pause,
  Play,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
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
  type StudioSettings,
} from '../scraper/types';
import { buildPublishingUploadKit } from '../utils/uploadKit';
import { buildCapCutScriptPackage } from '../content/capcutScript';
import { normalizeForTaglishTts } from '../content/pronunciation';
import { PhilippinesZoomMap } from './PhilippinesZoomMap';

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
  kind: 'intro' | 'property' | 'outro';
  startFrame: number;
  endFrame: number;
  durationFrames: number;
  listing?: PropertyListing;
  propertyIndex?: number;
}

const SOURCE_BADGE_BG: Record<PropertyListing['source'], string> = {
  'Pag-IBIG': 'bg-emerald-700 text-white',
  BDO: 'bg-blue-700 text-white',
  BPI: 'bg-rose-800 text-white',
  SecurityBank: 'bg-slate-800 text-white',
};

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

  const { segments, totalFrames } = useMemo(() => {
    const segs: TimelineSegment[] = [
      {
        kind: 'intro',
        startFrame: 0,
        endFrame: INTRO_DURATION_FRAMES,
        durationFrames: INTRO_DURATION_FRAMES,
      },
    ];
    let cursor = INTRO_DURATION_FRAMES;

    listings.forEach((listing, idx) => {
      const dur = listing.durationInFrames ?? DEFAULT_SLIDE_FRAMES;
      segs.push({
        kind: 'property',
        startFrame: cursor,
        endFrame: cursor + dur,
        durationFrames: dur,
        listing,
        propertyIndex: idx,
      });
      cursor += dur;
    });

    segs.push({
      kind: 'outro',
      startFrame: cursor,
      endFrame: cursor + OUTRO_DURATION_FRAMES,
      durationFrames: OUTRO_DURATION_FRAMES,
    });
    cursor += OUTRO_DURATION_FRAMES;

    return { segments: segs, totalFrames: cursor };
  }, [listings]);

  const [currentFrame, setCurrentFrame] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<1 | 1.5 | 2>(1);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [previewMode, setPreviewMode] = useState<'safe-cards' | 'downloaded-photos'>(
    settings.visualMode ?? 'safe-cards',
  );
  const [draftScript, setDraftScript] = useState('');
  const [isSavingScript, setIsSavingScript] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isAlertingDiscord, setIsAlertingDiscord] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [doneChunks, setDoneChunks] = useState<Record<number, boolean>>({});
  const lastSpokenSegmentRef = useRef<string>('');
  const audioCtxRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    setPreviewMode(settings.visualMode ?? 'safe-cards');
  }, [settings.visualMode]);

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

  // Jump directly to a listing when clicked from Overview/Listings.
  useEffect(() => {
    if (!selectedListingId) return;
    const match = segments.find(
      (s) => s.kind === 'property' && s.listing?.id === selectedListingId,
    );
    if (match) {
      setCurrentFrame(match.startFrame);
      setIsPlaying(false);
    }
  }, [selectedListingId, segments]);

  useEffect(() => {
    if (activeSegment.kind === 'property' && activeSegment.listing) {
      setDraftScript(activeSegment.listing.narrationScript ?? '');
    } else {
      setDraftScript('');
    }
  }, [activeSegment.kind, activeSegment.listing?.id, activeSegment.listing?.narrationScript]);

  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const elapsedSec = (now - lastTime) / 1000;
      lastTime = now;
      setCurrentFrame((prev) => {
        const next = prev + elapsedSec * fps * playbackRate;
        if (next >= totalFrames - 1) {
          setIsPlaying(false);
          return totalFrames - 1;
        }
        return next;
      });
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, fps, playbackRate, totalFrames]);

  // Original procedural ambient chord preview via Web Audio API (100% copyright-free).
  useEffect(() => {
    if (
      isPlaying &&
      voiceEnabled &&
      settings.includeProceduralMusic !== false &&
      settings.ambientVolume > 0
    ) {
      try {
        if (!audioCtxRef.current) {
          const AudioContextCtor = window.AudioContext;
          if (!AudioContextCtor) return;
          const ctx = new AudioContextCtor();
          const gain = ctx.createGain();
          gain.gain.value = Math.min(0.05, settings.ambientVolume * 0.45);
          gain.connect(ctx.destination);

          [130.81, 196.0, 246.94, 293.66].forEach((freq) => {
            const osc = ctx.createOscillator();
            osc.type = 'sine';
            osc.frequency.value = freq;
            osc.connect(gain);
            osc.start();
          });

          audioCtxRef.current = ctx;
        } else if (audioCtxRef.current.state === 'suspended') {
          void audioCtxRef.current.resume();
        }
      } catch {
        // Ignore autoplay blocks
      }
    } else if (audioCtxRef.current && audioCtxRef.current.state === 'running') {
      void audioCtxRef.current.suspend();
    }
  }, [isPlaying, voiceEnabled, settings.includeProceduralMusic, settings.ambientVolume]);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      if (audioCtxRef.current) {
        void audioCtxRef.current.close();
      }
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    if (!isPlaying || !voiceEnabled) {
      window.speechSynthesis.cancel();
      lastSpokenSegmentRef.current = '';
      return;
    }

    const segKey = `${activeSegment.kind}:${activeSegment.listing?.id ?? 'static'}`;
    if (lastSpokenSegmentRef.current === segKey) return;
    lastSpokenSegmentRef.current = segKey;

    window.speechSynthesis.cancel();

    let textToSpeak = '';
    if (activeSegment.kind === 'intro') {
      textToSpeak = `${settings.brokerageName}. Weekly foreclosed property briefing featuring ${listings.length} assets across the Philippines.`;
    } else if (activeSegment.kind === 'property' && activeSegment.listing) {
      textToSpeak = activeSegment.listing.narrationScript ?? '';
    } else {
      textToSpeak = `Contact ${settings.agentName} at ${settings.brokerageName} for bid forms and ocular inspections.`;
    }

    if (!textToSpeak) return;
    const utterance = new SpeechSynthesisUtterance(
      normalizeForTaglishTts(textToSpeak),
    );
    const voices = window.speechSynthesis.getVoices();
    const preferredVoice =
      voices.find((v) => /fil[-_]ph/i.test(v.lang) && /blessica|female|rosa/i.test(v.name)) ||
      voices.find((v) => /fil[-_]ph|tl[-_]ph/i.test(v.lang)) ||
      voices.find((v) => /en[-_]ph/i.test(v.lang) && /rosa|female/i.test(v.name)) ||
      voices.find((v) => /en[-_]ph/i.test(v.lang)) ||
      voices.find((v) => /female|ava|aria|samantha|zira/i.test(v.name));
    if (preferredVoice) {
      utterance.voice = preferredVoice;
      utterance.lang = preferredVoice.lang;
    } else {
      utterance.lang = 'fil-PH';
    }
    utterance.rate = Math.min(1.3, 0.94 * playbackRate);
    utterance.pitch = 1.02;
    window.speechSynthesis.speak(utterance);
  }, [activeSegment, isPlaying, voiceEnabled, playbackRate, settings, listings.length]);

  const uploadKit = useMemo(
    () => buildPublishingUploadKit(listings, settings, fps),
    [listings, settings, fps],
  );

  const capcutPkg = useMemo(
    () => buildCapCutScriptPackage(listings, settings),
    [listings, settings],
  );

  const downloadCapCutScript = () => {
    const blob = new Blob([`${capcutPkg.chunkedPlainText}\n`], {
      type: 'text/plain;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'capcut_script_chunks.txt';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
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

  const toggleChunkDone = (chunkIndex: number) => {
    setDoneChunks((prev) => ({ ...prev, [chunkIndex]: !prev[chunkIndex] }));
  };

  const copyText = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((curr) => (curr === key ? null : curr));
    }, 1800);
  };

  const jumpToSegment = (index: number) => {
    const clamped = Math.max(0, Math.min(segments.length - 1, index));
    setCurrentFrame(segments[clamped].startFrame);
    lastSpokenSegmentRef.current = '';
  };

  const handleSaveScript = async () => {
    if (activeSegment.kind !== 'property' || !activeSegment.listing) return;
    setIsSavingScript(true);
    try {
      await onUpdateScript(activeSegment.listing.id, draftScript);
    } finally {
      setIsSavingScript(false);
    }
  };

  const handleRegenerate = async (mode: 'ai' | 'template') => {
    if (activeSegment.kind !== 'property' || !activeSegment.listing) return;
    setIsGenerating(true);
    try {
      await onGenerateScript(activeSegment.listing.id, mode);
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

  const unoccupiedCount = listings.filter(
    (l) => l.occupancyStatus === 'Unoccupied',
  ).length;
  const lowestBid =
    listings.length > 0
      ? Math.min(...listings.map((l) => l.minimumBidPrice))
      : 0;
  const sourcesCount = new Set(listings.map((l) => l.source)).size;

  const zoom = 1 + localProgress * 0.07;
  const panDirection =
    activeSegment.kind === 'property' && (activeSegment.propertyIndex ?? 0) % 2 === 0
      ? 1
      : -1;
  const panX = (localProgress - 0.5) * 2.2 * panDirection;

  const showPhoto =
    previewMode === 'downloaded-photos' &&
    Boolean(activeSegment.listing?.imageUrl);

  const activeDiscountPct =
    activeSegment.kind === 'property' &&
    activeSegment.listing?.estimatedMarketValue &&
    activeSegment.listing.estimatedMarketValue > activeSegment.listing.minimumBidPrice
      ? Math.round(
          ((activeSegment.listing.estimatedMarketValue -
            activeSegment.listing.minimumBidPrice) /
            activeSegment.listing.estimatedMarketValue) *
            100,
        )
      : null;

  return (
    <div className="space-y-6">
      {/* Studio Stage Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* 16:9 Remotion Stage */}
        <div className="xl:col-span-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1.5 text-xs text-emerald-800 font-medium">
              <ShieldCheck className="w-4 h-4 text-emerald-700" />
              {previewMode === 'safe-cards'
                ? '720p / 24fps · Animated PH Map & Procedural Audio (Copyright-Safe)'
                : 'Photo Mode: verify third-party photo rights before monetizing'}
            </div>

            <div className="flex items-center bg-slate-200/70 p-0.5 rounded-md border border-slate-200">
              <button
                type="button"
                onClick={() => setPreviewMode('safe-cards')}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  previewMode === 'safe-cards'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Safe Cards
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode('downloaded-photos')}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  previewMode === 'downloaded-photos'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Property Photos
              </button>
            </div>
          </div>

          <div className="relative aspect-video w-full rounded-lg overflow-hidden bg-slate-950 border border-slate-300 shadow-sm select-none">
            {activeSegment.kind === 'intro' ? (
              <div className="w-full h-full bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950 text-slate-50 p-6 sm:p-10 lg:p-12 flex flex-col justify-between">
                <div className="flex items-center justify-between text-xs sm:text-sm">
                  <span className="font-semibold tracking-tight">{settings.brokerageName}</span>
                  <span className="text-slate-400">Weekly Acquired Assets Briefing</span>
                </div>

                <div className="max-w-2xl">
                  <div className="text-xs sm:text-sm font-medium text-emerald-300 mb-2">
                    Philippine Foreclosed Property Report
                  </div>
                  <h2 className="text-2xl sm:text-4xl lg:text-5xl font-bold tracking-tight leading-tight text-balance">
                    {listings.length} New Foreclosed Properties Across the Philippines
                  </h2>
                  <p className="mt-3 text-xs sm:text-base text-slate-300">
                    {settings.videoSubtitle}
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-4 border-t border-slate-700/60 pt-4 sm:pt-6">
                  <div>
                    <div className="text-[11px] sm:text-xs text-slate-400">Lowest Min Bid</div>
                    <div className="mt-1 text-sm sm:text-xl font-semibold font-mono tabular-nums">
                      {lowestBid > 0 ? formatPhp(lowestBid) : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] sm:text-xs text-slate-400">Unoccupied Ready</div>
                    <div className="mt-1 text-sm sm:text-xl font-semibold font-mono tabular-nums text-emerald-300">
                      {unoccupiedCount} of {listings.length}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] sm:text-xs text-slate-400">Active Sources</div>
                    <div className="mt-1 text-sm sm:text-xl font-semibold font-mono tabular-nums">
                      {sourcesCount} Institutions
                    </div>
                  </div>
                </div>
              </div>
            ) : activeSegment.kind === 'outro' ? (
              <div className="w-full h-full bg-gradient-to-br from-emerald-950 via-slate-900 to-slate-950 text-slate-50 p-6 sm:p-10 lg:p-12 flex flex-col justify-between">
                <div className="text-xs sm:text-sm font-semibold text-emerald-300">
                  {settings.brokerageName}
                </div>
                <div className="max-w-2xl">
                  <h2 className="text-2xl sm:text-4xl font-bold tracking-tight leading-tight text-balance">
                    Ready to Represent Buyers on These {listings.length} Foreclosed Assets?
                  </h2>
                  <p className="mt-3 text-xs sm:text-base text-slate-300">
                    Request official bidding forms, title verification checklists, and site
                    inspection schedules directly through our acquisition desk.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-slate-700/60 pt-4 sm:pt-6">
                  <div>
                    <div className="text-[11px] text-slate-400">Accredited Broker Lead</div>
                    <div className="mt-0.5 text-sm sm:text-lg font-semibold">{settings.agentName}</div>
                    <div className="text-xs text-slate-300">{settings.agentLicense}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-400">Direct Bid Desk</div>
                    <div className="mt-0.5 text-xs sm:text-sm font-mono tabular-nums">
                      {settings.contactPhone} · {settings.contactEmail}
                    </div>
                    <div className="text-xs text-emerald-300 mt-0.5">{settings.ctaUrl}</div>
                  </div>
                </div>
              </div>
            ) : activeSegment.listing ? (
              <>
                {showPhoto ? (
                  <img
                    src={activeSegment.listing.imageUrl}
                    alt={activeSegment.listing.location.fullAddress}
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover will-change-transform"
                    style={{
                      transform: `scale(${zoom.toFixed(4)}) translateX(${panX.toFixed(2)}%)`,
                    }}
                  />
                ) : (
                  <div className="absolute inset-0 overflow-hidden bg-slate-950">
                    <PhilippinesZoomMap
                      city={activeSegment.listing.location.city}
                      province={activeSegment.listing.location.province}
                      region={activeSegment.listing.location.region}
                      progress={localProgress}
                      width={1280}
                      height={720}
                    />
                  </div>
                )}

                <div
                  className={`absolute inset-0 ${
                    showPhoto
                      ? 'bg-gradient-to-b from-slate-950/75 via-slate-950/20 to-slate-950/92'
                      : 'bg-gradient-to-r from-slate-950/75 via-slate-950/32 to-slate-950/68'
                  }`}
                />

                <div className="relative h-full p-5 sm:p-7 flex flex-col justify-between text-white">
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span
                        className={`px-2.5 py-1 text-xs font-semibold rounded ${SOURCE_BADGE_BG[activeSegment.listing.source]}`}
                      >
                        {activeSegment.listing.source}
                      </span>
                      <span
                        className={`px-2.5 py-1 text-xs font-semibold rounded ${
                          activeSegment.listing.occupancyStatus === 'Unoccupied'
                            ? 'bg-emerald-100 text-emerald-900'
                            : activeSegment.listing.occupancyStatus === 'Occupied'
                              ? 'bg-rose-100 text-rose-900'
                              : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        {activeSegment.listing.occupancyStatus === 'Occupied'
                          ? 'Occupied — Verify Turnover'
                          : activeSegment.listing.occupancyStatus === 'Unoccupied'
                            ? 'Unoccupied'
                            : 'Occupancy Unverified'}
                      </span>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-slate-200">
                      {String((activeSegment.propertyIndex ?? 0) + 1).padStart(2, '0')} /{' '}
                      {String(listings.length).padStart(2, '0')} · {settings.brokerageName}
                    </span>
                  </div>

                  {!showPhoto ? (
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center my-auto py-2">
                      <div className="md:col-span-7 space-y-2">
                        <div className="text-xs font-medium text-emerald-300">
                          {activeSegment.listing.propertyType} ·{' '}
                          {activeSegment.listing.location.region ?? 'Philippines'}
                        </div>
                        <h2 className="text-2xl sm:text-4xl font-bold tracking-tight leading-tight">
                          {activeSegment.listing.location.city},{' '}
                          {activeSegment.listing.location.province}
                        </h2>
                        <p className="text-xs sm:text-sm text-slate-300 max-w-xl">
                          {activeSegment.listing.location.fullAddress}
                        </p>
                        <div className="text-[11px] font-mono text-slate-400 pt-1">
                          Ref: {activeSegment.listing.propertyCode ?? activeSegment.listing.id} · 720p Animated PH Map
                        </div>
                      </div>

                      <div className="md:col-span-5 bg-slate-950/85 border border-slate-500/30 rounded-lg p-4 sm:p-5 space-y-3">
                        <div>
                          <div className="text-[11px] text-slate-400">Minimum Bid Price</div>
                          <div className="text-xl sm:text-3xl font-bold font-mono tabular-nums text-emerald-300">
                            {formatPhp(activeSegment.listing.minimumBidPrice)}
                          </div>
                        </div>

                        {activeDiscountPct !== null &&
                        activeSegment.listing.estimatedMarketValue ? (
                          <div>
                            <div className="flex items-center justify-between text-[11px] text-slate-300 mb-1">
                              <span>
                                Est. Market {formatPhp(activeSegment.listing.estimatedMarketValue)}
                              </span>
                              <span className="font-semibold text-emerald-300">
                                -{activeDiscountPct}%
                              </span>
                            </div>
                            <div className="h-2 bg-slate-700/70 rounded overflow-hidden">
                              <div
                                className="h-full bg-emerald-500 transition-all duration-300"
                                style={{
                                  width: `${Math.round(
                                    (activeSegment.listing.minimumBidPrice /
                                      activeSegment.listing.estimatedMarketValue) *
                                      100,
                                  )}%`,
                                }}
                              />
                            </div>
                          </div>
                        ) : null}

                        <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-700 text-xs font-mono tabular-nums">
                          <div>
                            <span className="text-[10px] font-sans text-slate-400 block">
                              Lot / Floor
                            </span>
                            {activeSegment.listing.lotAreaSqm
                              ? `${activeSegment.listing.lotAreaSqm}m²`
                              : '—'}{' '}
                            /{' '}
                            {activeSegment.listing.floorAreaSqm
                              ? `${activeSegment.listing.floorAreaSqm}m²`
                              : '—'}
                          </div>
                          <div>
                            <span className="text-[10px] font-sans text-slate-400 block">
                              Price / sqm
                            </span>
                            <span className="text-amber-300">
                              {getPricePerSqm(activeSegment.listing)
                                ? formatPhp(getPricePerSqm(activeSegment.listing)!)
                                : 'Verify'}
                            </span>
                          </div>
                        </div>

                        <div className="text-xs font-medium text-amber-300">
                          Bid Deadline: {activeSegment.listing.biddingDeadline ?? 'Confirm cutoff'}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-auto space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                        <div className="min-w-0">
                          <div className="text-xs text-slate-200">
                            {activeSegment.listing.propertyType} ·{' '}
                            {activeSegment.listing.location.region ?? 'Philippines'}
                          </div>
                          <h2 className="text-xl sm:text-3xl font-bold tracking-tight leading-tight">
                            {activeSegment.listing.location.city},{' '}
                            {activeSegment.listing.location.province}
                          </h2>
                          <p className="text-xs sm:text-sm text-slate-200/90 mt-1 line-clamp-1">
                            {activeSegment.listing.location.fullAddress}
                          </p>
                        </div>

                        <div className="bg-slate-950/85 border border-slate-400/25 rounded-md px-4 py-3 sm:min-w-[235px] shrink-0">
                          <div className="text-[11px] text-slate-400">Minimum Bid Price</div>
                          <div className="text-lg sm:text-2xl font-bold font-mono tabular-nums text-emerald-300">
                            {formatPhp(activeSegment.listing.minimumBidPrice)}
                          </div>
                          <div className="mt-1 flex items-center gap-2 text-[11px] font-mono tabular-nums text-slate-200">
                            <span>
                              {activeSegment.listing.lotAreaSqm
                                ? `Lot ${activeSegment.listing.lotAreaSqm}sqm`
                                : 'Lot N/A'}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {activeSegment.listing.floorAreaSqm
                                ? `Flr ${activeSegment.listing.floorAreaSqm}sqm`
                                : 'Flr N/A'}
                            </span>
                          </div>
                          <div className="mt-1.5 pt-1.5 border-t border-slate-700 flex items-center justify-between gap-2 text-[11px] font-medium text-amber-300">
                            <span className="font-mono tabular-nums">
                              {getPricePerSqm(activeSegment.listing)
                                ? `${formatPhp(getPricePerSqm(activeSegment.listing)!)}/sqm`
                                : 'Verify'}
                            </span>
                            <span>
                              Bid by {activeSegment.listing.biddingDeadline ?? 'Open'}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {activeSegment.listing.narrationScript ? (
                    <div className="bg-slate-950/78 rounded px-3 py-2 text-xs sm:text-[13px] leading-relaxed text-slate-100 mt-2">
                      {activeSegment.listing.narrationScript}
                    </div>
                  ) : null}
                </div>
              </>
            ) : (
              <div className="w-full h-full flex items-center justify-center text-slate-400">
                <Building2 className="w-10 h-10" />
              </div>
            )}

            <div className="absolute bottom-0 left-0 right-0 h-1 bg-white/15">
              <div
                className="h-full bg-emerald-500"
                style={{ width: `${localProgress * 100}%` }}
              />
            </div>
          </div>

          {/* Transport Bar & Scrubber */}
          <div className="border border-slate-200 bg-white rounded-lg p-4 space-y-3">
            <div className="flex items-center gap-3">
              <span className="text-xs font-mono tabular-nums text-slate-700 w-12">
                {formatFramesToTimecode(currentFrame, fps)}
              </span>
              <input
                type="range"
                aria-label="Video timeline scrubber"
                min={0}
                max={Math.max(1, totalFrames - 1)}
                value={Math.floor(currentFrame)}
                onChange={(e) => {
                  setCurrentFrame(Number(e.target.value));
                  lastSpokenSegmentRef.current = '';
                }}
                className="flex-1 accent-emerald-700 cursor-pointer h-1.5"
              />
              <span className="text-xs font-mono tabular-nums text-slate-500 w-12 text-right">
                {formatFramesToTimecode(totalFrames, fps)}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => jumpToSegment(activeSegmentIndex - 1)}
                  disabled={activeSegmentIndex <= 0}
                  className="p-2 border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                  aria-label="Previous slide"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsPlaying((p) => !p)}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-medium rounded-md transition-colors cursor-pointer"
                >
                  {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  {isPlaying ? 'Pause' : 'Play'}
                </button>
                <button
                  type="button"
                  onClick={() => jumpToSegment(activeSegmentIndex + 1)}
                  disabled={activeSegmentIndex >= segments.length - 1}
                  className="p-2 border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                  aria-label="Next slide"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCurrentFrame(0);
                    setIsPlaying(false);
                    lastSpokenSegmentRef.current = '';
                  }}
                  className="p-2 border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                  aria-label="Restart preview"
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
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {voiceEnabled ? (
                    <Volume2 className="w-3.5 h-3.5" />
                  ) : (
                    <VolumeX className="w-3.5 h-3.5" />
                  )}
                  {voiceEnabled ? 'Voice Preview On' : 'Voice Preview Off'}
                </button>
              </div>
            </div>
          </div>

          {/* CapCut Human-Voice Script Export (<500 chars per chunk for CapCut TTS) */}
          <div className="border border-emerald-200 bg-emerald-50/40 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  CapCut Voiceover Script ({capcutPkg.chunks.length} Chunks · All &lt;500 chars)
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Intro + {listings.length} listings + Outro (<span className="font-mono tabular-nums">{capcutPkg.totalWords}</span> words · ~
                  <span className="font-mono tabular-nums">{capcutPkg.estimatedMinutes}</span> mins). Download the <span className="font-mono text-emerald-900">.srt</span> file and click <strong>Import file</strong> in CapCut to auto-split every &lt;500 char block.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={downloadCapCutSrt}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-600 rounded-md transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download .srt (CapCut)
                </button>
                <button
                  type="button"
                  onClick={downloadCapCutScript}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-900 bg-white border border-emerald-300 hover:bg-emerald-50 rounded-md transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  .txt
                </button>
                <button
                  type="button"
                  onClick={() => void copyText('capcut-all', capcutPkg.chunkedPlainText)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-900 bg-white border border-emerald-300 hover:bg-emerald-50 rounded-md transition-colors cursor-pointer"
                >
                  {copiedKey === 'capcut-all' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedKey === 'capcut-all' ? 'Copied All' : 'Copy All'}
                </button>
              </div>
            </div>

            <div className="max-h-72 overflow-y-auto space-y-2.5 pr-1">
              {capcutPkg.chunks.map((chunk) => {
                const copyId = `chunk-${chunk.index}`;
                const isDone = Boolean(doneChunks[chunk.index]);
                return (
                  <div
                    key={copyId}
                    className={`rounded-md border p-3 transition-colors text-xs space-y-1.5 ${
                      isDone
                        ? 'bg-emerald-100/60 border-emerald-300'
                        : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <label className="inline-flex items-center gap-1.5 cursor-pointer shrink-0">
                          <input
                            type="checkbox"
                            checked={isDone}
                            onChange={() => toggleChunkDone(chunk.index)}
                            className="accent-emerald-700"
                          />
                          <span className="font-semibold text-slate-900 font-mono tabular-nums">
                            Chunk {String(chunk.index).padStart(2, '0')}/{String(chunk.total).padStart(2, '0')}
                          </span>
                        </label>
                        <span className="text-[11px] font-mono tabular-nums text-emerald-800 shrink-0">
                          {chunk.charCount}/500 chars
                        </span>
                        <span className="text-[11px] text-slate-500 truncate">
                          {chunk.label}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          void copyText(copyId, chunk.text);
                          setDoneChunks((prev) => ({ ...prev, [chunk.index]: true }));
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded transition-colors shrink-0 cursor-pointer"
                      >
                        {copiedKey === copyId ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        {copiedKey === copyId ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-700 whitespace-pre-line leading-relaxed">
                      {chunk.text}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Manual YouTube & Facebook Upload Kit */}
          <div className="border border-slate-200 bg-white rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  YouTube & Facebook Publishing Kit
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Hook title (&lt;100 chars), SEO description ({uploadKit.chapterCount} chapters), hashtags &amp; keywords (&lt;500 chars), plus 2 copyright-safe thumbnail prompts.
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

            {/* Primary Hook Title + Alternates */}
            <div className="border border-slate-200 rounded-md p-3.5 bg-slate-50 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-800">Best Hook Title</span>
                  <span className="font-mono tabular-nums text-[11px] text-emerald-800">
                    {uploadKit.hookTitle.length} / 100 chars
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void copyText('title', uploadKit.hookTitle)}
                  className="inline-flex items-center gap-1 text-emerald-800 hover:text-emerald-700 font-medium cursor-pointer shrink-0"
                >
                  {copiedKey === 'title' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedKey === 'title' ? 'Copied' : 'Copy'}
                </button>
              </div>
              <p className="text-sm font-semibold text-slate-900 leading-snug">
                {uploadKit.hookTitle}
              </p>

              <div className="pt-2 border-t border-slate-200 space-y-1.5">
                <div className="text-[11px] text-slate-500 font-medium">Alternate Hooks</div>
                {uploadKit.alternateTitles.map((alt, idx) => (
                  <div
                    key={alt}
                    className="flex items-center justify-between gap-3 text-[11px] text-slate-700"
                  >
                    <span className="min-w-0 truncate">
                      {alt}{' '}
                      <span className="font-mono tabular-nums text-slate-400">
                        ({alt.length}/100)
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => void copyText(`alt-${idx}`, alt)}
                      className="text-emerald-800 hover:underline shrink-0 cursor-pointer"
                    >
                      {copiedKey === `alt-${idx}` ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Keywords & Hashtags (<500 chars) + Facebook Caption */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="border border-slate-200 rounded-md p-3.5 bg-slate-50 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-semibold text-slate-800 truncate">
                      Hashtags & Keywords
                    </span>
                    <span className="font-mono tabular-nums text-[11px] text-emerald-800 shrink-0">
                      {uploadKit.hashtagsAndKeywords.length}/500
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyText('tags', uploadKit.hashtagsAndKeywords)}
                    className="inline-flex items-center gap-1 text-emerald-800 hover:text-emerald-700 font-medium cursor-pointer shrink-0"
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
                    className="inline-flex items-center gap-1 text-emerald-800 hover:text-emerald-700 font-medium cursor-pointer"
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

            {/* SEO Description & Chapters */}
            <div className="border border-slate-200 rounded-md p-3.5 bg-slate-50 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-800">
                  SEO-Ready Description &amp; Timestamped Chapters
                </span>
                <button
                  type="button"
                  onClick={() => void copyText('desc', uploadKit.seoDescription)}
                  className="inline-flex items-center gap-1 text-emerald-800 hover:text-emerald-700 font-medium cursor-pointer"
                >
                  {copiedKey === 'desc' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedKey === 'desc' ? 'Copied' : 'Copy All'}
                </button>
              </div>
              <pre className="text-[11px] font-mono text-slate-700 whitespace-pre-wrap max-h-40 overflow-y-auto leading-relaxed">
                {uploadKit.seoDescription}
              </pre>
            </div>

            {/* 2 Catchy Thumbnail Image Prompts */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              {uploadKit.thumbnailPrompts.map((prompt, idx) => (
                <div
                  key={`thumb-${idx}`}
                  className="border border-slate-200 rounded-md p-3.5 bg-slate-50 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-800">
                      Thumbnail Prompt {idx + 1} (16:9)
                    </span>
                    <button
                      type="button"
                      onClick={() => void copyText(`thumb-${idx}`, prompt)}
                      className="inline-flex items-center gap-1 text-emerald-800 hover:text-emerald-700 font-medium cursor-pointer shrink-0"
                    >
                      {copiedKey === `thumb-${idx}` ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      {copiedKey === `thumb-${idx}` ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-700 leading-relaxed">
                    {prompt}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right Side Panel: Script Editor & Slide Sequence */}
        <div className="xl:col-span-4 space-y-5">
          <div className="border border-slate-200 bg-white rounded-lg p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Active Slide Narration
              </h3>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {activeSegment.durationFrames} frames ·{' '}
                {(activeSegment.durationFrames / fps).toFixed(1)}s
              </span>
            </div>

            {activeSegment.kind === 'property' && activeSegment.listing ? (
              <div className="mt-3 space-y-3">
                <div className="text-xs text-slate-600">
                  {activeSegment.listing.source} · {activeSegment.listing.location.city},{' '}
                  {activeSegment.listing.location.province}
                </div>
                <textarea
                  value={draftScript}
                  onChange={(e) => setDraftScript(e.target.value)}
                  rows={6}
                  className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700/25 focus:border-emerald-700"
                  placeholder="Enter spoken voiceover script (45–55 words recommended)…"
                />
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span className="font-mono tabular-nums">
                    {draftScript.trim().split(/\s+/).filter(Boolean).length} words
                  </span>
                  <span>Target: 45–55 words</span>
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
                    onClick={() =>
                      handleRegenerate(geminiConfigured ? 'ai' : 'template')
                    }
                    disabled={isGenerating}
                    className="inline-flex items-center gap-1.5 px-3 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 text-xs font-medium rounded-md transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {isGenerating
                      ? 'Generating…'
                      : geminiConfigured
                        ? 'Rewrite with Gemini'
                        : 'Apply Free Template'}
                  </button>
                </div>
              </div>
            ) : (
              <p className="mt-3 text-xs text-slate-500 leading-relaxed">
                This {activeSegment.kind === 'intro' ? 'Intro' : 'Outro'} slide pulls
                your brokerage name, broker license, and contact desk directly from{' '}
                <span className="font-medium text-slate-700">Settings</span>. Step to
                any property slide below to edit its voiceover narration.
              </p>
            )}
          </div>

          <div className="border border-slate-200 bg-white rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Composition Sequence
              </h3>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {segments.length} slides
              </span>
            </div>
            <div className="max-h-[380px] overflow-y-auto divide-y divide-slate-100">
              {segments.map((seg, idx) => {
                const isActive = idx === activeSegmentIndex;
                return (
                  <button
                    key={`${seg.kind}-${seg.listing?.id ?? idx}`}
                    type="button"
                    onClick={() => jumpToSegment(idx)}
                    className={`w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-emerald-50 text-emerald-950'
                        : 'hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium truncate">
                        {seg.kind === 'intro'
                          ? 'Intro — Weekly Summary'
                          : seg.kind === 'outro'
                            ? 'Outro — Brokerage CTA'
                            : `${String((seg.propertyIndex ?? 0) + 1).padStart(2, '0')}. ${seg.listing?.location.city}, ${seg.listing?.location.province}`}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {seg.kind === 'property' && seg.listing
                          ? `${seg.listing.source} · ${formatPhp(seg.listing.minimumBidPrice)} · ${seg.listing.occupancyStatus}`
                          : 'Brokerage branding slide'}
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
