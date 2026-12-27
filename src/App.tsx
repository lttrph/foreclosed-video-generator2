import { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  Code2,
  Film,
  LayoutDashboard,
  List,
  Menu,
  Play,
  Send,
  Settings,
  X,
} from 'lucide-react';
import { OverviewView } from './components/OverviewView';
import { VideoStudioView } from './components/VideoStudioView';
import { ListingsView } from './components/ListingsView';
import { PipelineCodeView } from './components/PipelineCodeView';
import { SettingsView } from './components/SettingsView';
import {
  DEFAULT_STUDIO_SETTINGS,
  type PropertyListing,
  type StudioSettings,
} from './scraper/types';
import type { BatchApiPayload, NavSection } from './types/client';

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'studio', label: 'Video Studio', icon: Film },
  { id: 'listings', label: 'Batch Listings', icon: List },
  { id: 'code', label: 'Pipeline Code', icon: Code2 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const SECTION_TITLE: Record<NavSection, string> = {
  overview: 'Pipeline Overview',
  studio: '1080p Video Studio Preview',
  listings: 'Active Weekly Batch',
  code: 'Automation Pipeline Code',
  settings: 'Branding & Automation Settings',
};

interface ToastNotice {
  tone: 'success' | 'error' | 'info';
  message: string;
}

export default function App() {
  const [section, setSection] = useState<NavSection>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [data, setData] = useState<BatchApiPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedListingId, setSelectedListingId] = useState<string | null>(null);
  const [isDispatching, setIsDispatching] = useState(false);
  const [toast, setToast] = useState<ToastNotice | null>(null);

  const showToast = useCallback((tone: ToastNotice['tone'], message: string) => {
    setToast({ tone, message });
    window.setTimeout(() => {
      setToast((current) => (current?.message === message ? null : current));
    }, 4500);
  }, []);

  const fetchBatch = useCallback(async () => {
    try {
      setLoadError(null);
      const res = await fetch('/api/batch');
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || `Request failed (${res.status})`);
      }
      const payload = (await res.json()) as BatchApiPayload;
      setData(payload);
    } catch (err) {
      setLoadError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchBatch();
  }, [fetchBatch]);

  const handleDispatchWorkflow = async (opts?: {
    uploadTarget?: 'github-release' | 'gdrive' | 'artifact';
  }) => {
    setIsDispatching(true);
    try {
      const res = await fetch('/api/github/dispatch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uploadTarget: opts?.uploadTarget ?? 'github-release',
        }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        error?: string;
        repository?: string;
        workflowId?: string;
      };
      if (!res.ok) {
        showToast('info', body.error || 'Unable to trigger workflow.');
        return;
      }
      showToast(
        'success',
        `Dispatched ${body.workflowId} on ${body.repository}.`,
      );
    } catch (err) {
      showToast('error', (err as Error).message);
    } finally {
      setIsDispatching(false);
    }
  };

  const handleSendDiscordAlert = async (videoUrl?: string) => {
    const res = await fetch('/api/discord/notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ videoUrl: videoUrl?.trim() || undefined }),
    });
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      showToast('info', body.error || 'Unable to send Discord alert.');
      return;
    }
    showToast('success', 'Sent video link & briefing summary to Discord.');
  };

  const handleAddProperty = async (payload: Partial<PropertyListing>) => {
    const res = await fetch('/api/batch/property', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      showToast('error', body.error || 'Could not add property.');
      return;
    }
    showToast('success', 'Property added and tracked in seen_ids.json.');
    await fetchBatch();
  };

  const handleUpdateProperty = async (
    id: string,
    payload: Partial<PropertyListing>,
  ) => {
    const res = await fetch(`/api/batch/property/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      showToast('error', body.error || 'Could not update property.');
      return;
    }
    showToast('success', 'Listing updated in current_batch.json.');
    await fetchBatch();
  };

  const handleDeleteProperty = async (id: string) => {
    const res = await fetch(`/api/batch/property/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (!res.ok) {
      showToast('error', 'Failed to remove property.');
      return;
    }
    showToast('success', 'Removed property from active batch.');
    await fetchBatch();
  };

  const handleGenerateScript = async (id: string, mode: 'ai' | 'template') => {
    const res = await fetch('/api/scripts/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ propertyId: id, mode }),
    });
    const body = (await res.json().catch(() => ({}))) as {
      error?: string;
      generatorUsed?: string;
    };
    if (!res.ok) {
      showToast('error', body.error || 'Script generation failed.');
      return;
    }
    showToast(
      'success',
      body.generatorUsed === 'gemini-helium'
        ? 'Narration rewritten with Gemini.'
        : 'Applied structured broker template script.',
    );
    await fetchBatch();
  };

  const handleSaveSettings = async (next: StudioSettings) => {
    const res = await fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(next),
    });
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      showToast('error', body.error || 'Failed to save settings.');
      return;
    }
    showToast('success', 'Saved branding and voiceover settings.');
    await fetchBatch();
  };

  const handlePreviewListing = (listingId: string) => {
    setSelectedListingId(listingId);
    setSection('studio');
    setMobileNavOpen(false);
  };

  const listings = data?.listings ?? [];
  const settings = data?.settings ?? DEFAULT_STUDIO_SETTINGS;
  const metrics = data?.metrics ?? {
    totalScraped: 0,
    batchCount: 0,
    unoccupiedCount: 0,
    occupiedCount: 0,
    unknownCount: 0,
    totalDurationFrames: 300,
    totalDurationSeconds: 10,
  };
  const capabilities = data?.capabilities ?? {
    geminiConfigured: false,
    githubConfigured: false,
    discordConfigured: false,
    githubWorkflowId: 'auto-generate-video.yml',
    uploadTarget: 'github-release',
  };

  const sidebarContent = (
    <div className="flex flex-col h-full">
      <div className="h-16 px-5 border-b border-slate-200 flex items-center gap-2.5 shrink-0">
        <Building2 className="w-5 h-5 text-emerald-700 shrink-0" />
        <span className="font-semibold text-slate-900 tracking-tight whitespace-nowrap truncate">
          PinoyForeclose
        </span>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSection(item.id);
                setMobileNavOpen(false);
              }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-emerald-50 text-emerald-900'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${
                  active ? 'text-emerald-700' : 'text-slate-400'
                }`}
              />
              {item.label}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-200 text-xs text-slate-500 space-y-1">
        <div className="font-medium text-slate-700 truncate">
          {settings.brokerageName}
        </div>
        <div className="truncate">{settings.weeklyScheduleLabel}</div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 border-r border-slate-200 bg-white sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Sidebar Overlay */}
      {mobileNavOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 max-w-[80vw] bg-white h-full border-r border-slate-200 shadow-xl relative">
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              className="absolute top-3.5 right-3 p-1.5 text-slate-500 hover:bg-slate-100 rounded-md"
              aria-label="Close navigation menu"
            >
              <X className="w-4 h-4" />
            </button>
            {sidebarContent}
          </div>
          <button
            type="button"
            aria-label="Dismiss menu backdrop"
            className="flex-1 bg-slate-950/30"
            onClick={() => setMobileNavOpen(false)}
          />
        </div>
      ) : null}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Contextual Header */}
        <header className="h-16 px-5 sm:px-8 border-b border-slate-200 bg-white sticky top-0 z-20 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:bg-slate-100 rounded-md cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline whitespace-nowrap shrink-0">
                Studio
              </span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <h1 className="font-semibold text-slate-900 truncate whitespace-nowrap">
                {SECTION_TITLE[section]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {section !== 'studio' ? (
              <button
                type="button"
                onClick={() => setSection('studio')}
                className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                Preview Video
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => handleDispatchWorkflow()}
              disabled={isDispatching}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-600 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              <Send className="w-3.5 h-3.5" />
              {isDispatching ? 'Running…' : 'Trigger Run'}
            </button>
          </div>
        </header>

        {/* Inline Toast Banner */}
        {toast ? (
          <div className="px-5 sm:px-8 pt-4">
            <div
              role="status"
              className={`px-4 py-2.5 rounded-md border text-xs flex items-center justify-between gap-4 ${
                toast.tone === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : toast.tone === 'error'
                    ? 'bg-rose-50 border-rose-200 text-rose-900'
                    : 'bg-amber-50 border-amber-200 text-amber-900'
              }`}
            >
              <span>{toast.message}</span>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="text-current opacity-70 hover:opacity-100 cursor-pointer"
                aria-label="Dismiss notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ) : null}

        {/* Workspace Content */}
        <main className="flex-1 p-5 sm:p-8 max-w-[1440px] w-full mx-auto">
          {loading ? (
            <div className="space-y-6 animate-pulse">
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {[0, 1, 2, 3].map((k) => (
                  <div
                    key={k}
                    className="h-24 bg-white border border-slate-200 rounded-lg"
                  />
                ))}
              </div>
              <div className="h-80 bg-white border border-slate-200 rounded-lg" />
            </div>
          ) : loadError ? (
            <div className="border border-rose-200 bg-rose-50 text-rose-900 rounded-lg p-6">
              <h2 className="text-sm font-semibold">Unable to load batch data</h2>
              <p className="mt-1 text-xs">{loadError}</p>
              <button
                type="button"
                onClick={() => void fetchBatch()}
                className="mt-4 px-3.5 py-2 bg-rose-800 text-white text-xs font-medium rounded-md cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : section === 'overview' ? (
            <OverviewView
              listings={listings}
              metrics={metrics}
              settings={settings}
              capabilities={capabilities}
              isDispatching={isDispatching}
              onDispatchWorkflow={() => void handleDispatchWorkflow()}
              onNavigate={setSection}
              onPreviewListing={handlePreviewListing}
            />
          ) : section === 'studio' ? (
            <VideoStudioView
              listings={listings}
              settings={settings}
              selectedListingId={selectedListingId}
              geminiConfigured={capabilities.geminiConfigured}
              discordConfigured={capabilities.discordConfigured}
              onUpdateScript={async (id, script) => {
                await handleUpdateProperty(id, { narrationScript: script });
              }}
              onGenerateScript={handleGenerateScript}
              onSendDiscordAlert={handleSendDiscordAlert}
            />
          ) : section === 'listings' ? (
            <ListingsView
              listings={listings}
              geminiConfigured={capabilities.geminiConfigured}
              onAddProperty={handleAddProperty}
              onUpdateProperty={handleUpdateProperty}
              onDeleteProperty={handleDeleteProperty}
              onGenerateScript={handleGenerateScript}
              onPreviewListing={handlePreviewListing}
            />
          ) : section === 'code' ? (
            <PipelineCodeView />
          ) : (
            <SettingsView
              settings={settings}
              capabilities={capabilities}
              isDispatching={isDispatching}
              onSaveSettings={handleSaveSettings}
              onDispatchWorkflow={(opts) => void handleDispatchWorkflow(opts)}
              onSendDiscordAlert={handleSendDiscordAlert}
            />
          )}
        </main>
      </div>
    </div>
  );
}
