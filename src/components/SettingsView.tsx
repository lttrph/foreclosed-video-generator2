import React, { useEffect, useState } from 'react';
import { Bell, Save, Send, ShieldCheck } from 'lucide-react';
import type { StudioSettings } from '../scraper/types';
import type { StudioCapabilities } from '../types/client';

interface SettingsViewProps {
  settings: StudioSettings;
  capabilities: StudioCapabilities;
  isDispatching: boolean;
  onSaveSettings: (next: StudioSettings) => Promise<void>;
  onDispatchWorkflow: (opts?: {
    uploadTarget?: 'github-release' | 'gdrive' | 'artifact';
  }) => void;
  onSendDiscordAlert: (videoUrl?: string) => Promise<void>;
}

const REGIONS: Array<'Metro Manila' | 'Luzon' | 'Visayas' | 'Mindanao'> = [
  'Metro Manila',
  'Luzon',
  'Visayas',
  'Mindanao',
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  capabilities,
  isDispatching,
  onSaveSettings,
  onDispatchWorkflow,
  onSendDiscordAlert,
}) => {
  const [form, setForm] = useState<StudioSettings>(settings);
  const [isSaving, setIsSaving] = useState(false);
  const [isAlerting, setIsAlerting] = useState(false);
  const [testVideoUrl, setTestVideoUrl] = useState('');
  const [dispatchUpload, setDispatchUpload] = useState<
    'github-release' | 'gdrive' | 'artifact'
  >('github-release');

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const toggleRegion = (region: (typeof REGIONS)[number]) => {
    setForm((prev) => {
      const exists = prev.targetRegions.includes(region);
      const next = exists
        ? prev.targetRegions.filter((r) => r !== region)
        : [...prev.targetRegions, region];
      return {
        ...prev,
        targetRegions: next.length > 0 ? next : [region],
      };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      await onSaveSettings(form);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDiscordTest = async () => {
    setIsAlerting(true);
    try {
      await onSendDiscordAlert(testVideoUrl);
    } finally {
      setIsAlerting(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <form
        onSubmit={handleSubmit}
        className="lg:col-span-8 border border-slate-200 bg-white rounded-lg p-6 space-y-6"
      >
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Brokerage Branding & Monetization-Safe Media
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Configured for a 100% free workflow using <span className="font-mono">edge-tts</span>,
            original vector cards, and procedural FFmpeg audio.
          </p>
        </div>

        {/* Copyright-Free Controls */}
        <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-900">
            <ShieldCheck className="w-4 h-4 text-emerald-700" />
            Copyright & Monetization Protection (YouTube & Facebook)
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <label className="block">
              <span className="font-medium text-slate-700 block mb-1">
                Video Visual Mode
              </span>
              <select
                value={form.visualMode}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    visualMode: e.target.value as StudioSettings['visualMode'],
                  }))
                }
                className="w-full border border-slate-200 rounded-md px-3 py-2 bg-white"
              >
                <option value="safe-cards">
                  Copyright-Safe Original Cards (Recommended)
                </option>
                <option value="downloaded-photos">
                  Downloaded Photos (Verify Rights First)
                </option>
              </select>
            </label>

            <label className="flex items-start gap-2.5 pt-5 cursor-pointer">
              <input
                type="checkbox"
                checked={form.includeProceduralMusic !== false}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    includeProceduralMusic: e.target.checked,
                  }))
                }
                className="mt-0.5 accent-emerald-700"
              />
              <span className="text-slate-700 leading-snug">
                Generate 100% original procedural ambient audio bed (no Content ID claims)
              </span>
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <label className="block">
            <span className="font-medium text-slate-700 block mb-1">
              Brokerage / Channel Name
            </span>
            <input
              type="text"
              value={form.brokerageName}
              onChange={(e) =>
                setForm((f) => ({ ...f, brokerageName: e.target.value }))
              }
              className="w-full border border-slate-200 rounded-md px-3 py-2"
            />
          </label>
          <label className="block">
            <span className="font-medium text-slate-700 block mb-1">
              Host / Lead Broker Name
            </span>
            <input
              type="text"
              value={form.agentName}
              onChange={(e) =>
                setForm((f) => ({ ...f, agentName: e.target.value }))
              }
              className="w-full border border-slate-200 rounded-md px-3 py-2"
            />
          </label>
          <label className="block">
            <span className="font-medium text-slate-700 block mb-1">
              PRC License / Subtitle
            </span>
            <input
              type="text"
              value={form.agentLicense}
              onChange={(e) =>
                setForm((f) => ({ ...f, agentLicense: e.target.value }))
              }
              className="w-full border border-slate-200 rounded-md px-3 py-2"
            />
          </label>
          <label className="block">
            <span className="font-medium text-slate-700 block mb-1">
              Contact Phone
            </span>
            <input
              type="text"
              value={form.contactPhone}
              onChange={(e) =>
                setForm((f) => ({ ...f, contactPhone: e.target.value }))
              }
              className="w-full border border-slate-200 rounded-md px-3 py-2 font-mono"
            />
          </label>
          <label className="block">
            <span className="font-medium text-slate-700 block mb-1">
              Contact Email
            </span>
            <input
              type="email"
              value={form.contactEmail}
              onChange={(e) =>
                setForm((f) => ({ ...f, contactEmail: e.target.value }))
              }
              className="w-full border border-slate-200 rounded-md px-3 py-2"
            />
          </label>
          <label className="block">
            <span className="font-medium text-slate-700 block mb-1">
              CTA Portal URL
            </span>
            <input
              type="url"
              value={form.ctaUrl}
              onChange={(e) =>
                setForm((f) => ({ ...f, ctaUrl: e.target.value }))
              }
              className="w-full border border-slate-200 rounded-md px-3 py-2"
            />
          </label>
          <label className="block sm:col-span-2">
            <span className="font-medium text-slate-700 block mb-1">
              Intro Slide Subtitle
            </span>
            <input
              type="text"
              value={form.videoSubtitle}
              onChange={(e) =>
                setForm((f) => ({ ...f, videoSubtitle: e.target.value }))
              }
              className="w-full border border-slate-200 rounded-md px-3 py-2"
            />
          </label>
        </div>

        <div className="pt-5 border-t border-slate-200 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900">
            Free Voiceover & Scraper Preferences
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <label className="block">
              <span className="font-medium text-slate-700 block mb-1">
                Free Edge-TTS Voice
              </span>
              <select
                value={form.edgeVoice}
                onChange={(e) =>
                  setForm((f) => ({ ...f, edgeVoice: e.target.value }))
                }
                className="w-full border border-slate-200 rounded-md px-3 py-2 bg-white"
              >
                <option value="fil-PH-BlessicaNeural">
                  fil-PH-BlessicaNeural (Female, Taglish — Recommended)
                </option>
                <option value="fil-PH-AngeloNeural">
                  fil-PH-AngeloNeural (Male, Taglish)
                </option>
                <option value="en-PH-RosaNeural">en-PH-RosaNeural (Female, PH English)</option>
                <option value="en-PH-JamesNeural">en-PH-JamesNeural (Male, PH English)</option>
              </select>
              <span className="mt-1 block text-[11px] text-slate-500">
                Natural -4% pacing with Taglish pronunciation normalizer · 720p / 24fps output.
              </span>
            </label>

            <label className="block">
              <span className="font-medium text-slate-700 block mb-1">
                Target Batch Size
              </span>
              <input
                type="number"
                min={10}
                max={40}
                value={form.targetBatchSize}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    targetBatchSize: Number(e.target.value),
                  }))
                }
                className="w-full border border-slate-200 rounded-md px-3 py-2 font-mono tabular-nums"
              />
            </label>
          </div>

          <label className="block text-xs">
            <div className="flex items-center justify-between mb-1">
              <span className="font-medium text-slate-700">
                Procedural Ambient Volume
              </span>
              <span className="font-mono tabular-nums text-slate-500">
                {Math.round(form.ambientVolume * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={0.25}
              step={0.01}
              value={form.ambientVolume}
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  ambientVolume: Number(e.target.value),
                }))
              }
              className="w-full accent-emerald-700 cursor-pointer"
            />
          </label>

          <div className="text-xs">
            <span className="font-medium text-slate-700 block mb-2">
              Priority Regions (Pag-IBIG Tranches)
            </span>
            <div className="flex flex-wrap gap-2">
              {REGIONS.map((region) => {
                const active = form.targetRegions.includes(region);
                return (
                  <button
                    key={region}
                    type="button"
                    onClick={() => toggleRegion(region)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                      active
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {region}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-200 flex justify-end">
          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-medium rounded-md transition-colors cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            {isSaving ? 'Saving Settings…' : 'Save Settings'}
          </button>
        </div>
      </form>

      <div className="lg:col-span-4 space-y-5">
        <div className="border border-slate-200 bg-white rounded-lg p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-emerald-700" />
            <h3 className="text-sm font-semibold text-slate-900">
              Discord Video Alerts
            </h3>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Every completed weekly video sends its free download link and sample YouTube/Facebook chapters straight to your Discord webhook so you can download, upload, and monetize manually.
          </p>

          <label className="block text-xs">
            <span className="font-medium text-slate-700 block mb-1">
              Optional Video URL (for test ping)
            </span>
            <input
              type="url"
              placeholder="https://github.com/owner/repo/releases/download/..."
              value={testVideoUrl}
              onChange={(e) => setTestVideoUrl(e.target.value)}
              className="w-full border border-slate-200 rounded-md px-3 py-2 text-xs"
            />
          </label>

          <button
            type="button"
            onClick={() => void handleDiscordTest()}
            disabled={isAlerting}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium rounded-md transition-colors cursor-pointer disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            {isAlerting ? 'Sending Alert…' : 'Send Test Discord Alert'}
          </button>

          <div className="text-[11px] text-slate-500 pt-2 border-t border-slate-100">
            Status:{' '}
            {capabilities.discordConfigured
              ? 'DISCORD_WEBHOOK_URL configured'
              : 'Add DISCORD_WEBHOOK_URL in Settings > Secrets'}
          </div>
        </div>

        <div className="border border-slate-200 bg-white rounded-lg p-6 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900">
            Free GitHub Actions Dispatch
          </h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            Runs weekly every Monday at 08:00 AM PHT (<span className="font-mono">0 0 * * 1</span>) on GitHub Actions free tier.
          </p>

          <label className="block text-xs">
            <span className="font-medium text-slate-700 block mb-1">
              Free Hosting Target
            </span>
            <select
              value={dispatchUpload}
              onChange={(e) =>
                setDispatchUpload(e.target.value as typeof dispatchUpload)
              }
              className="w-full border border-slate-200 rounded-md px-3 py-2 bg-white"
            >
              <option value="github-release">GitHub Release (Free Direct Link)</option>
              <option value="gdrive">Google Drive (Free 15GB Tier)</option>
              <option value="artifact">GitHub Actions Artifact Only</option>
            </select>
          </label>

          <button
            type="button"
            onClick={() => onDispatchWorkflow({ uploadTarget: dispatchUpload })}
            disabled={isDispatching}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-medium rounded-md transition-colors cursor-pointer disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            {isDispatching ? 'Dispatching Workflow…' : 'Trigger Manual Run'}
          </button>
        </div>

        <div className="border border-slate-200 bg-white rounded-lg p-6 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">
            Free Repository Secrets
          </h3>
          <ul className="space-y-1.5 text-xs text-slate-600 font-mono">
            <li>DISCORD_WEBHOOK_URL (required)</li>
            <li>GEMINI_API_KEY (optional free tier)</li>
            <li>GDRIVE_FOLDER_ID (optional)</li>
            <li>GOOGLE_SERVICE_ACCOUNT_JSON (optional)</li>
            <li>GH_PAT / GH_REPO (for dashboard button)</li>
          </ul>
        </div>
      </div>
    </div>
  );
};
