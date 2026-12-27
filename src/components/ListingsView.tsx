import React, { useMemo, useState } from 'react';
import {
  Download,
  ExternalLink,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatPhp,
  getPricePerSqm,
  type OccupancyStatus,
  type PropertyListing,
  type PropertySource,
} from '../scraper/types';

interface ListingsViewProps {
  listings: PropertyListing[];
  geminiConfigured: boolean;
  onAddProperty: (payload: Partial<PropertyListing>) => Promise<void>;
  onUpdateProperty: (
    id: string,
    payload: Partial<PropertyListing>,
  ) => Promise<void>;
  onDeleteProperty: (id: string) => Promise<void>;
  onGenerateScript: (id: string, mode: 'ai' | 'template') => Promise<void>;
  onPreviewListing: (id: string) => void;
}

export const ListingsView: React.FC<ListingsViewProps> = ({
  listings,
  geminiConfigured,
  onAddProperty,
  onUpdateProperty,
  onDeleteProperty,
  onGenerateScript,
  onPreviewListing,
}) => {
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'All' | PropertySource>('All');
  const [occupancyFilter, setOccupancyFilter] = useState<'All' | OccupancyStatus>('All');
  const [sortBy, setSortBy] = useState<'default' | 'price-asc' | 'price-desc' | 'ppsqm-asc'>('default');
  const [inspectedId, setInspectedId] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);

  const [editScript, setEditScript] = useState('');
  const [editDeadline, setEditDeadline] = useState('');
  const [editOccupancy, setEditOccupancy] = useState<OccupancyStatus>('Unoccupied');
  const [busyId, setBusyId] = useState<string | null>(null);

  const [newForm, setNewForm] = useState({
    source: 'Pag-IBIG' as PropertySource,
    propertyType: 'House & Lot',
    city: '',
    province: '',
    region: 'Luzon' as 'Metro Manila' | 'Luzon' | 'Visayas' | 'Mindanao',
    fullAddress: '',
    lotAreaSqm: '',
    floorAreaSqm: '',
    minimumBidPrice: '',
    occupancyStatus: 'Unoccupied' as OccupancyStatus,
    biddingDeadline: '',
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = listings.filter((item) => {
      if (sourceFilter !== 'All' && item.source !== sourceFilter) return false;
      if (occupancyFilter !== 'All' && item.occupancyStatus !== occupancyFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.location.city.toLowerCase().includes(q) ||
        item.location.province.toLowerCase().includes(q) ||
        item.location.fullAddress.toLowerCase().includes(q) ||
        item.propertyType.toLowerCase().includes(q) ||
        (item.propertyCode ?? '').toLowerCase().includes(q) ||
        item.source.toLowerCase().includes(q)
      );
    });

    if (sortBy === 'price-asc') {
      return [...list].sort((a, b) => a.minimumBidPrice - b.minimumBidPrice);
    }
    if (sortBy === 'price-desc') {
      return [...list].sort((a, b) => b.minimumBidPrice - a.minimumBidPrice);
    }
    if (sortBy === 'ppsqm-asc') {
      return [...list].sort(
        (a, b) => (getPricePerSqm(a) ?? Infinity) - (getPricePerSqm(b) ?? Infinity),
      );
    }
    return list;
  }, [listings, search, sourceFilter, occupancyFilter, sortBy]);

  const inspected = useMemo(
    () => listings.find((l) => l.id === inspectedId) ?? null,
    [listings, inspectedId],
  );

  const openInspector = (item: PropertyListing) => {
    setInspectedId(item.id);
    setEditScript(item.narrationScript ?? '');
    setEditDeadline(item.biddingDeadline ?? '');
    setEditOccupancy(item.occupancyStatus);
  };

  const handleSaveInspector = async () => {
    if (!inspected) return;
    setBusyId(inspected.id);
    try {
      await onUpdateProperty(inspected.id, {
        narrationScript: editScript,
        biddingDeadline: editDeadline || null,
        occupancyStatus: editOccupancy,
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleRegenerate = async (mode: 'ai' | 'template') => {
    if (!inspected) return;
    setBusyId(inspected.id);
    try {
      await onGenerateScript(inspected.id, mode);
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateProperty = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newForm.city.trim() || !newForm.province.trim() || !newForm.minimumBidPrice) {
      return;
    }
    await onAddProperty({
      source: newForm.source,
      propertyType: newForm.propertyType,
      location: {
        city: newForm.city.trim(),
        province: newForm.province.trim(),
        region: newForm.region,
        fullAddress:
          newForm.fullAddress.trim() ||
          `${newForm.city.trim()}, ${newForm.province.trim()}`,
      },
      lotAreaSqm: newForm.lotAreaSqm ? Number(newForm.lotAreaSqm) : null,
      floorAreaSqm: newForm.floorAreaSqm ? Number(newForm.floorAreaSqm) : null,
      minimumBidPrice: Number(newForm.minimumBidPrice),
      occupancyStatus: newForm.occupancyStatus,
      biddingDeadline: newForm.biddingDeadline.trim() || null,
      imageUrl: '',
    });
    setShowAddModal(false);
    setNewForm({
      source: 'Pag-IBIG',
      propertyType: 'House & Lot',
      city: '',
      province: '',
      region: 'Luzon',
      fullAddress: '',
      lotAreaSqm: '',
      floorAreaSqm: '',
      minimumBidPrice: '',
      occupancyStatus: 'Unoccupied',
      biddingDeadline: '',
    });
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border border-slate-200 bg-white rounded-lg p-4">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search city, province, code, or address…"
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-md bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
            />
          </div>

          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-md border border-slate-200">
            {(['All', 'Pag-IBIG', 'BDO', 'BPI', 'SecurityBank'] as const).map(
              (src) => (
                <button
                  key={src}
                  type="button"
                  onClick={() => setSourceFilter(src)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    sourceFilter === src
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {src === 'SecurityBank' ? 'SBC' : src}
                </button>
              ),
            )}
          </div>

          <select
            aria-label="Filter by occupancy status"
            value={occupancyFilter}
            onChange={(e) =>
              setOccupancyFilter(e.target.value as 'All' | OccupancyStatus)
            }
            className="text-xs border border-slate-200 rounded-md px-3 py-2 bg-white text-slate-700 cursor-pointer"
          >
            <option value="All">All Occupancy</option>
            <option value="Unoccupied">Unoccupied</option>
            <option value="Occupied">Occupied</option>
            <option value="Unknown">Unknown</option>
          </select>

          <select
            aria-label="Sort listings"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="text-xs border border-slate-200 rounded-md px-3 py-2 bg-white text-slate-700 cursor-pointer"
          >
            <option value="default">Sequence Order</option>
            <option value="price-asc">Min Bid: Low to High</option>
            <option value="price-desc">Min Bid: High to Low</option>
            <option value="ppsqm-asc">Price/sqm: Best Value</option>
          </select>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <a
            href="/api/export/batch"
            download="current_batch.json"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export JSON
          </a>
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-600 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Property
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="border border-slate-200 bg-white rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                <th className="py-3 px-4">#</th>
                <th className="py-3 px-4">Property & Location</th>
                <th className="py-3 px-4">Source</th>
                <th className="py-3 px-4 text-right">Min Bid (₱)</th>
                <th className="py-3 px-4 text-right">Price / sqm</th>
                <th className="py-3 px-4 text-right">Lot / Floor</th>
                <th className="py-3 px-4">Occupancy</th>
                <th className="py-3 px-4">Deadline</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    className="py-12 text-center text-slate-500 text-sm"
                  >
                    No properties match your active filters.
                  </td>
                </tr>
              ) : (
                filtered.map((item, idx) => {
                  const ppsqm = getPricePerSqm(item);
                  return (
                    <tr
                      key={item.id}
                      onClick={() => openInspector(item)}
                      className={`hover:bg-slate-50 transition-colors cursor-pointer ${
                        inspectedId === item.id ? 'bg-emerald-50/50' : ''
                      }`}
                    >
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-400">
                        {String(idx + 1).padStart(2, '0')}
                      </td>
                      <td className="py-3 px-4 min-w-[240px]">
                        <div className="font-medium text-slate-900">
                          {item.location.city}, {item.location.province}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-1">
                          {item.propertyType} · {item.location.fullAddress}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-700 font-medium whitespace-nowrap">
                        {item.source}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                        {formatPhp(item.minimumBidPrice)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {ppsqm ? formatPhp(ppsqm) : '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {item.lotAreaSqm ? `${item.lotAreaSqm}` : '—'} /{' '}
                        {item.floorAreaSqm ? `${item.floorAreaSqm}` : '—'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={
                            item.occupancyStatus === 'Unoccupied'
                              ? 'text-emerald-700 font-medium'
                              : item.occupancyStatus === 'Occupied'
                                ? 'text-rose-700 font-medium'
                                : 'text-amber-700 font-medium'
                          }
                        >
                          {item.occupancyStatus}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {item.biddingDeadline ?? 'Confirm'}
                      </td>
                      <td
                        className="py-3 px-4 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => onPreviewListing(item.id)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-emerald-800 hover:bg-emerald-50 rounded transition-colors cursor-pointer"
                        >
                          <Play className="w-3 h-3" />
                          Slide
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50 text-xs text-slate-500 flex items-center justify-between">
          <span className="font-mono tabular-nums">
            Showing {filtered.length} of {listings.length} active properties
          </span>
          <span>Click any row to inspect details & edit voiceover script</span>
        </div>
      </div>

      {/* Slide-Over Property Inspector Drawer */}
      {inspected ? (
        <div className="fixed inset-0 z-40 flex justify-end bg-slate-950/30">
          <div className="w-full max-w-lg bg-white h-full border-l border-slate-200 shadow-xl flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="min-w-0">
                <div className="text-xs text-slate-500">
                  {inspected.source} · Code {inspected.propertyCode ?? inspected.id}
                </div>
                <h3 className="text-base font-semibold text-slate-900 truncate">
                  {inspected.location.city}, {inspected.location.province}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInspectedId(null)}
                className="p-2 text-slate-500 hover:bg-slate-100 rounded-md cursor-pointer"
                aria-label="Close inspector"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {inspected.imageUrl ? (
                <img
                  src={inspected.imageUrl}
                  alt={inspected.location.fullAddress}
                  referrerPolicy="no-referrer"
                  className="w-full aspect-video object-cover rounded-md border border-slate-200"
                />
              ) : null}

              <div className="grid grid-cols-2 gap-4 text-xs border-y border-slate-200 py-4">
                <div>
                  <span className="text-slate-500 block">Minimum Bid Price</span>
                  <span className="font-mono tabular-nums font-semibold text-slate-900 text-sm">
                    {formatPhp(inspected.minimumBidPrice)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Indicative Price/sqm</span>
                  <span className="font-mono tabular-nums font-semibold text-slate-900 text-sm">
                    {getPricePerSqm(inspected)
                      ? formatPhp(getPricePerSqm(inspected)!)
                      : '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Lot Area</span>
                  <span className="font-mono tabular-nums text-slate-800">
                    {inspected.lotAreaSqm ? `${inspected.lotAreaSqm} sqm` : 'N/A'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Floor Area</span>
                  <span className="font-mono tabular-nums text-slate-800">
                    {inspected.floorAreaSqm ? `${inspected.floorAreaSqm} sqm` : 'N/A'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <label className="block text-xs">
                  <span className="text-slate-600 font-medium block mb-1">
                    Occupancy Status
                  </span>
                  <select
                    value={editOccupancy}
                    onChange={(e) =>
                      setEditOccupancy(e.target.value as OccupancyStatus)
                    }
                    className="w-full border border-slate-200 rounded-md px-3 py-2 text-xs bg-white"
                  >
                    <option value="Unoccupied">Unoccupied</option>
                    <option value="Occupied">Occupied</option>
                    <option value="Unknown">Unknown</option>
                  </select>
                </label>

                <label className="block text-xs">
                  <span className="text-slate-600 font-medium block mb-1">
                    Bidding Deadline
                  </span>
                  <input
                    type="text"
                    value={editDeadline}
                    onChange={(e) => setEditDeadline(e.target.value)}
                    placeholder="e.g. Jan 28, 2027"
                    className="w-full border border-slate-200 rounded-md px-3 py-2 text-xs"
                  />
                </label>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-medium text-slate-700">
                    Narration Script (45–55 words)
                  </span>
                  <span className="text-[11px] font-mono tabular-nums text-slate-500">
                    {editScript.trim().split(/\s+/).filter(Boolean).length} words
                  </span>
                </div>
                <textarea
                  value={editScript}
                  onChange={(e) => setEditScript(e.target.value)}
                  rows={5}
                  className="w-full border border-slate-200 rounded-md px-3 py-2 text-xs leading-relaxed bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                />
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busyId === inspected.id}
                    onClick={() =>
                      handleRegenerate(geminiConfigured ? 'ai' : 'template')
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 rounded-md cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {geminiConfigured ? 'Generate with Gemini' : 'Use Template'}
                  </button>
                  <button
                    type="button"
                    disabled={busyId === inspected.id}
                    onClick={() => handleRegenerate('template')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                  >
                    Reset Template
                  </button>
                </div>
              </div>

              <div className="text-xs text-slate-500">
                <span className="font-medium text-slate-700">Source URL: </span>
                <a
                  href={inspected.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-emerald-800 hover:underline break-all"
                >
                  Open Institution Portal
                  <ExternalLink className="w-3 h-3 shrink-0" />
                </a>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={async () => {
                  await onDeleteProperty(inspected.id);
                  setInspectedId(null);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-700 hover:bg-rose-50 rounded-md cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Remove
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onPreviewListing(inspected.id)}
                  className="px-3 py-2 text-xs font-medium border border-slate-200 bg-white hover:bg-slate-50 rounded-md cursor-pointer"
                >
                  Preview Slide
                </button>
                <button
                  type="button"
                  onClick={handleSaveInspector}
                  disabled={busyId === inspected.id}
                  className="px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-600 rounded-md cursor-pointer disabled:opacity-50"
                >
                  {busyId === inspected.id ? 'Saving…' : 'Save Changes'}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Add Property Modal */}
      {showAddModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
          <form
            onSubmit={handleCreateProperty}
            className="w-full max-w-lg bg-white rounded-lg border border-slate-200 shadow-xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                Add Foreclosed Property to Batch
              </h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-md cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 grid grid-cols-2 gap-4 text-xs">
              <label className="block">
                <span className="font-medium text-slate-700 block mb-1">Source</span>
                <select
                  value={newForm.source}
                  onChange={(e) =>
                    setNewForm((f) => ({
                      ...f,
                      source: e.target.value as PropertySource,
                    }))
                  }
                  className="w-full border border-slate-200 rounded-md px-3 py-2 bg-white"
                >
                  <option value="Pag-IBIG">Pag-IBIG</option>
                  <option value="BDO">BDO</option>
                  <option value="BPI">BPI</option>
                  <option value="SecurityBank">SecurityBank</option>
                </select>
              </label>

              <label className="block">
                <span className="font-medium text-slate-700 block mb-1">
                  Property Type
                </span>
                <input
                  type="text"
                  required
                  value={newForm.propertyType}
                  onChange={(e) =>
                    setNewForm((f) => ({ ...f, propertyType: e.target.value }))
                  }
                  className="w-full border border-slate-200 rounded-md px-3 py-2"
                />
              </label>

              <label className="block">
                <span className="font-medium text-slate-700 block mb-1">City</span>
                <input
                  type="text"
                  required
                  placeholder="e.g. Quezon City"
                  value={newForm.city}
                  onChange={(e) =>
                    setNewForm((f) => ({ ...f, city: e.target.value }))
                  }
                  className="w-full border border-slate-200 rounded-md px-3 py-2"
                />
              </label>

              <label className="block">
                <span className="font-medium text-slate-700 block mb-1">
                  Province / Metro
                </span>
                <input
                  type="text"
                  required
                  placeholder="e.g. Metro Manila"
                  value={newForm.province}
                  onChange={(e) =>
                    setNewForm((f) => ({ ...f, province: e.target.value }))
                  }
                  className="w-full border border-slate-200 rounded-md px-3 py-2"
                />
              </label>

              <label className="block col-span-2">
                <span className="font-medium text-slate-700 block mb-1">
                  Full Address
                </span>
                <input
                  type="text"
                  placeholder="Lot/Block, Subdivision, Barangay, City"
                  value={newForm.fullAddress}
                  onChange={(e) =>
                    setNewForm((f) => ({ ...f, fullAddress: e.target.value }))
                  }
                  className="w-full border border-slate-200 rounded-md px-3 py-2"
                />
              </label>

              <label className="block">
                <span className="font-medium text-slate-700 block mb-1">
                  Minimum Bid Price (PHP)
                </span>
                <input
                  type="number"
                  required
                  min={100000}
                  step={10000}
                  placeholder="2500000"
                  value={newForm.minimumBidPrice}
                  onChange={(e) =>
                    setNewForm((f) => ({ ...f, minimumBidPrice: e.target.value }))
                  }
                  className="w-full border border-slate-200 rounded-md px-3 py-2 font-mono tabular-nums"
                />
              </label>

              <label className="block">
                <span className="font-medium text-slate-700 block mb-1">
                  Occupancy Status
                </span>
                <select
                  value={newForm.occupancyStatus}
                  onChange={(e) =>
                    setNewForm((f) => ({
                      ...f,
                      occupancyStatus: e.target.value as OccupancyStatus,
                    }))
                  }
                  className="w-full border border-slate-200 rounded-md px-3 py-2 bg-white"
                >
                  <option value="Unoccupied">Unoccupied</option>
                  <option value="Occupied">Occupied</option>
                  <option value="Unknown">Unknown</option>
                </select>
              </label>

              <label className="block">
                <span className="font-medium text-slate-700 block mb-1">
                  Lot Area (sqm)
                </span>
                <input
                  type="number"
                  min={0}
                  placeholder="80"
                  value={newForm.lotAreaSqm}
                  onChange={(e) =>
                    setNewForm((f) => ({ ...f, lotAreaSqm: e.target.value }))
                  }
                  className="w-full border border-slate-200 rounded-md px-3 py-2 font-mono tabular-nums"
                />
              </label>

              <label className="block">
                <span className="font-medium text-slate-700 block mb-1">
                  Floor Area (sqm)
                </span>
                <input
                  type="number"
                  min={0}
                  placeholder="64"
                  value={newForm.floorAreaSqm}
                  onChange={(e) =>
                    setNewForm((f) => ({ ...f, floorAreaSqm: e.target.value }))
                  }
                  className="w-full border border-slate-200 rounded-md px-3 py-2 font-mono tabular-nums"
                />
              </label>

              <label className="block">
                <span className="font-medium text-slate-700 block mb-1">Region</span>
                <select
                  value={newForm.region}
                  onChange={(e) =>
                    setNewForm((f) => ({
                      ...f,
                      region: e.target.value as typeof f.region,
                    }))
                  }
                  className="w-full border border-slate-200 rounded-md px-3 py-2 bg-white"
                >
                  <option value="Metro Manila">Metro Manila</option>
                  <option value="Luzon">Luzon</option>
                  <option value="Visayas">Visayas</option>
                  <option value="Mindanao">Mindanao</option>
                </select>
              </label>

              <label className="block">
                <span className="font-medium text-slate-700 block mb-1">
                  Bidding Deadline
                </span>
                <input
                  type="text"
                  placeholder="e.g. Feb 05, 2027"
                  value={newForm.biddingDeadline}
                  onChange={(e) =>
                    setNewForm((f) => ({ ...f, biddingDeadline: e.target.value }))
                  }
                  className="w-full border border-slate-200 rounded-md px-3 py-2"
                />
              </label>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-200 bg-white rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-600 rounded-md cursor-pointer"
              >
                Save to Batch
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
};
