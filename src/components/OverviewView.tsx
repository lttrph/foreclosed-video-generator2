import React, { useMemo } from 'react';
import {
  ArrowRight,
  Building2,
  CalendarClock,
  CheckCircle2,
  Clock,
  Film,
  Play,
  Send,
} from 'lucide-react';
import {
  formatFramesToTimecode,
  formatPhp,
  getPricePerSqm,
  type PropertyListing,
  type StudioSettings,
} from '../scraper/types';
import type { BatchMetrics, NavSection, StudioCapabilities } from '../types/client';

interface OverviewViewProps {
  listings: PropertyListing[];
  metrics: BatchMetrics;
  settings: StudioSettings;
  capabilities: StudioCapabilities;
  isDispatching: boolean;
  onDispatchWorkflow: () => void;
  onNavigate: (section: NavSection) => void;
  onPreviewListing: (listingId: string) => void;
}

const SOURCE_BAR_COLOR: Record<PropertyListing['source'], string> = {
  'Pag-IBIG': 'bg-emerald-700',
  BDO: 'bg-blue-700',
  BPI: 'bg-rose-800',
  SecurityBank: 'bg-slate-800',
  PSBank: 'bg-blue-600',
  ChinaBank: 'bg-red-700',
  RCBC: 'bg-sky-600',
  Metrobank: 'bg-indigo-600',
  UnionBank: 'bg-amber-600',
  PNB: 'bg-cyan-700',
  EastWest: 'bg-violet-600',
  ForeclosurePH: 'bg-orange-600',
  Lamudi: 'bg-green-600',
  OnePropertee: 'bg-teal-600',
};

export const OverviewView: React.FC<OverviewViewProps> = ({
  listings,
  metrics,
  settings,
  capabilities,
  isDispatching,
  onDispatchWorkflow,
  onNavigate,
  onPreviewListing,
}) => {
  const sourceStats = useMemo(() => {
    const sources: PropertyListing['source'][] = [
      'Pag-IBIG',
      'BDO',
      'BPI',
      'SecurityBank',
      'PSBank',
      'ChinaBank',
      'RCBC',
      'Metrobank',
      'UnionBank',
      'PNB',
      'EastWest',
      'ForeclosurePH',
      'Lamudi',
      'OnePropertee',
    ];
    return sources
      .filter((s, idx) => idx < 4 || listings.some((l) => l.source === s))
      .map((source) => {
      const items = listings.filter((l) => l.source === source);
      const avgBid =
        items.length > 0
          ? items.reduce((sum, l) => sum + l.minimumBidPrice, 0) / items.length
          : 0;
      return {
        source,
        count: items.length,
        share: listings.length > 0 ? Math.round((items.length / listings.length) * 100) : 0,
        avgBid,
      };
    });
  }, [listings]);

  const regionStats = useMemo(() => {
    const regions: Array<'Metro Manila' | 'Luzon' | 'Visayas' | 'Mindanao'> = [
      'Metro Manila',
      'Luzon',
      'Visayas',
      'Mindanao',
    ];
    return regions.map((region) => ({
      region,
      count: listings.filter((l) => l.location.region === region).length,
    }));
  }, [listings]);

  const avgDiscountPct = useMemo(() => {
    const withMmv = listings.filter(
      (l) => l.estimatedMarketValue && l.estimatedMarketValue > l.minimumBidPrice,
    );
    if (withMmv.length === 0) return null;
    const sum = withMmv.reduce(
      (acc, l) =>
        acc +
        ((l.estimatedMarketValue! - l.minimumBidPrice) / l.estimatedMarketValue!) *
          100,
      0,
    );
    return Math.round(sum / withMmv.length);
  }, [listings]);

  const featuredListings = listings.slice(0, 6);
  const inTargetWindow =
    metrics.totalDurationSeconds >= 480 && metrics.totalDurationSeconds <= 600;

  return (
    <div className="space-y-8">
      {/* KPI Row — single-elevation bordered grid */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 border border-slate-200 bg-white rounded-lg overflow-hidden divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-6">
          <div className="text-xs font-medium text-slate-500">Total Scraped IDs</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-semibold tracking-tight text-slate-900 font-mono tabular-nums">
              {metrics.totalScraped}
            </span>
            <span className="text-xs text-slate-500">tracked in seen_ids.json</span>
          </div>
        </div>

        <div className="p-6">
          <div className="text-xs font-medium text-slate-500">Active Weekly Batch</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-semibold tracking-tight text-slate-900 font-mono tabular-nums">
              {metrics.batchCount}
            </span>
            <span className="text-xs text-slate-500">
              {metrics.unoccupiedCount} unoccupied · {metrics.occupiedCount} occupied
            </span>
          </div>
        </div>

        <div className="p-6">
          <div className="text-xs font-medium text-slate-500">Estimated Video Runtime</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-semibold tracking-tight text-slate-900 font-mono tabular-nums">
              {formatFramesToTimecode(metrics.totalDurationFrames, settings.fps)}
            </span>
            <span
              className={`text-xs font-medium ${
                inTargetWindow ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {inTargetWindow ? 'Within 8–10m target' : 'Outside 8–10m window'}
            </span>
          </div>
        </div>

        <div className="p-6">
          <div className="text-xs font-medium text-slate-500">Avg. Discount vs Market</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-semibold tracking-tight text-slate-900 font-mono tabular-nums">
              {avgDiscountPct !== null ? `${avgDiscountPct}%` : '—'}
            </span>
            <span className="text-xs text-slate-500">
              below estimated market value
            </span>
          </div>
        </div>
      </section>

      {/* Main Split: Studio Preview Anchor + Pipeline Control */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 border border-slate-200 bg-white rounded-lg overflow-hidden flex flex-col">
          <div className="relative aspect-video bg-slate-900 overflow-hidden group">
            {featuredListings[0]?.imageUrl ? (
              <img
                src={featuredListings[0].imageUrl}
                alt={`${featuredListings[0].location.city} foreclosed property preview`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
              />
            ) : (
              <div className="w-full h-full bg-slate-800 flex items-center justify-center text-slate-400">
                <Building2 className="w-10 h-10" />
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/35 to-transparent" />
            <div className="absolute top-4 left-4 right-4 flex items-center justify-between text-xs text-slate-100">
              <span className="font-medium tracking-tight">
                {settings.brokerageName} · 1280×720 / 24fps
              </span>
              <span className="font-mono tabular-nums">
                {metrics.totalDurationFrames.toLocaleString()} frames
              </span>
            </div>
            <div className="absolute bottom-5 left-5 right-5 flex items-end justify-between gap-4">
              <div>
                <div className="text-xs font-medium text-emerald-300">
                  MainVideo Composition Ready
                </div>
                <h2 className="mt-1 text-xl md:text-2xl font-semibold text-white tracking-tight text-balance">
                  {metrics.batchCount} New Philippine Foreclosed Properties
                </h2>
                <p className="mt-1 text-xs text-slate-300">
                  {settings.videoSubtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('studio')}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-emerald-700 hover:bg-emerald-600 text-white text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Play className="w-4 h-4" />
                Open Preview
              </button>
            </div>
          </div>

          <div className="px-6 py-4 flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 bg-white mt-auto">
            <div className="flex items-center gap-4 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <Film className="w-3.5 h-3.5 text-slate-500" />
                Intro (5s) + {metrics.batchCount} slides + Outro (5s)
              </span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span className="inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-slate-500" />
                {settings.ttsEngine === 'edge-tts' ? settings.edgeVoice : 'OpenAI TTS'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('code')}
              className="text-xs font-medium text-emerald-800 hover:text-emerald-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Inspect Remotion source
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 border border-slate-200 bg-white rounded-lg p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                Source Distribution
              </h2>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {metrics.batchCount} assets
              </span>
            </div>

            <div className="mt-5 space-y-4">
              {sourceStats.map((stat) => (
                <div key={stat.source}>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-medium text-slate-800">{stat.source}</span>
                    <span className="text-slate-500 font-mono tabular-nums">
                      {stat.count} units · avg {stat.avgBid > 0 ? formatPhp(stat.avgBid) : '—'}
                    </span>
                  </div>
                  <div className="h-2 w-full bg-slate-100 rounded-sm overflow-hidden">
                    <div
                      className={`h-full ${SOURCE_BAR_COLOR[stat.source]} transition-all duration-300`}
                      style={{ width: `${stat.share}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-6 pt-5 border-t border-slate-200">
              <div className="text-xs font-medium text-slate-500 mb-3">
                Regional Coverage
              </div>
              <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-xs">
                {regionStats.map((r) => (
                  <div
                    key={r.region}
                    className="flex items-center justify-between py-1 border-b border-slate-100"
                  >
                    <span className="text-slate-700">{r.region}</span>
                    <span className="font-mono tabular-nums font-medium text-slate-900">
                      {r.count}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-6 pt-5 border-t border-slate-200 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-800">
                <CalendarClock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span className="truncate">{settings.weeklyScheduleLabel}</span>
              </div>
              <div className="mt-1 text-xs text-slate-500 truncate">
                {capabilities.githubConfigured
                  ? `Workflow: ${capabilities.githubWorkflowId}`
                  : 'Set GH_PAT & GH_REPO secrets to trigger CI'}
              </div>
            </div>
            <button
              type="button"
              onClick={onDispatchWorkflow}
              disabled={isDispatching}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              <Send className="w-3.5 h-3.5" />
              {isDispatching ? 'Dispatching…' : 'Trigger Run'}
            </button>
          </div>
        </div>
      </section>

      {/* Featured Batch Queue */}
      <section>
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Featured Properties in Current Batch
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Select any listing to jump directly to its animated 16:9 presentation slide.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('listings')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800 hover:text-emerald-700 whitespace-nowrap shrink-0 cursor-pointer"
          >
            View all {metrics.batchCount} listings
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {featuredListings.map((listing) => {
            const pricePerSqm = getPricePerSqm(listing);
            return (
              <button
                key={listing.id}
                type="button"
                onClick={() => onPreviewListing(listing.id)}
                className="text-left border border-slate-200 bg-white rounded-lg overflow-hidden hover:border-slate-300 transition-colors group cursor-pointer flex flex-col"
              >
                <div className="relative aspect-[16/9] bg-slate-100 overflow-hidden">
                  {listing.imageUrl ? (
                    <img
                      src={listing.imageUrl}
                      alt={`${listing.propertyType} in ${listing.location.city}`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-slate-800 to-slate-900 flex flex-col items-center justify-center text-slate-200 px-4 text-center">
                      <Building2 className="w-7 h-7 text-slate-400 mb-1.5" />
                      <span className="text-xs font-medium">
                        Location Card · {listing.location.city}
                      </span>
                    </div>
                  )}
                </div>

                <div className="p-4 flex-1 flex flex-col justify-between">
                  <div>
                    <div className="text-xs text-slate-500 flex items-center gap-1.5">
                      <span className="font-medium text-slate-700">{listing.source}</span>
                      <span aria-hidden="true">·</span>
                      <span>{listing.propertyType}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          listing.occupancyStatus === 'Unoccupied'
                            ? 'text-emerald-700 font-medium'
                            : listing.occupancyStatus === 'Occupied'
                              ? 'text-rose-700 font-medium'
                              : 'text-amber-700 font-medium'
                        }
                      >
                        {listing.occupancyStatus}
                      </span>
                    </div>
                    <h3 className="mt-1.5 text-sm font-semibold text-slate-900 leading-snug">
                      {listing.location.city}, {listing.location.province}
                    </h3>
                    <p className="mt-1 text-xs text-slate-500 line-clamp-1">
                      {listing.location.fullAddress}
                    </p>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                    <span className="font-mono tabular-nums font-semibold text-slate-900 text-sm">
                      {formatPhp(listing.minimumBidPrice)}
                    </span>
                    <span className="font-mono tabular-nums text-slate-500">
                      {pricePerSqm ? `${formatPhp(pricePerSqm)}/sqm` : 'Verify area'} ·{' '}
                      {listing.biddingDeadline ?? 'Open'}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Quiet Pipeline Readiness Line */}
      <section className="flex flex-wrap items-center gap-6 text-xs text-slate-600 pt-2 border-t border-slate-200">
        <span className="inline-flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
          Visual Mode:{' '}
          {settings.visualMode === 'safe-cards'
            ? 'Animated PH Map Cards (720p)'
            : 'Downloaded Photos (verify rights)'}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
          Audio: Free {settings.edgeVoice} (Taglish) +{' '}
          {settings.includeProceduralMusic ? 'Procedural Synth' : 'Voice Only'}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
          Discord Alerts:{' '}
          {capabilities.discordConfigured ? 'Webhook configured' : 'Set DISCORD_WEBHOOK_URL secret'}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
          Free Host: {capabilities.uploadTarget}
        </span>
      </section>
    </div>
  );
};
