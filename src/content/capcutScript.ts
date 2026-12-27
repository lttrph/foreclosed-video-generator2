import {
  formatPhp,
  type PropertyListing,
  type StudioSettings,
} from '../scraper/types';

export const CAPCUT_SAFE_MAX_CHARS = 480; // Safely below CapCut's 500-char TTS box limit

export interface CapCutSegmentManifest {
  kind: 'intro' | 'property' | 'outro';
  id: string;
  index: number;
  city?: string;
  province?: string;
  source?: string;
  keywords: string[];
  text: string;
  wordCount: number;
}

export interface CapCutChunk {
  index: number;
  total: number;
  charCount: number;
  wordCount: number;
  label: string;
  text: string;
}

export interface CapCutScriptPackage {
  introScript: string;
  outroScript: string;
  fullPlainText: string;
  numberedText: string;
  chunkedPlainText: string;
  srtText: string;
  chunks: CapCutChunk[];
  maxChunkChars: number;
  segments: CapCutSegmentManifest[];
  totalWords: number;
  estimatedMinutes: number;
}

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

/**
 * Formats numbers and abbreviations cleanly for natural CapCut human-like TTS delivery
 * while keeping the script easy to read and review before pasting.
 */
function cleanForCapCut(raw: string): string {
  return raw
    .replace(/\bPag-IBIG\b/gi, 'Pag-ibig')
    .replace(/\bBrgy\.?\s+/gi, 'Barangay ')
    .replace(/\bsq\.?\s*m\.?\b|\bsqm\b/gi, 'square meters')
    .replace(/\s*[—–]\s*/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitLongText(text: string, maxChars: number): string[] {
  if (text.length <= maxChars) return [text];

  const parts: string[] = [];
  const sentences = text.match(/[^.!?]+[.!?]*\s*/g) ?? [text];
  let current = '';

  for (const rawSentence of sentences) {
    const sentence = rawSentence.trim();
    if (!sentence) continue;
    const candidate = current ? `${current} ${sentence}` : sentence;
    if (candidate.length <= maxChars) {
      current = candidate;
      continue;
    }

    if (current) {
      parts.push(current);
      current = '';
    }

    if (sentence.length <= maxChars) {
      current = sentence;
    } else {
      // Fallback word-level split for unusually long single sentences.
      const words = sentence.split(/\s+/);
      for (const word of words) {
        const next = current ? `${current} ${word}` : word;
        if (next.length <= maxChars) {
          current = next;
        } else {
          if (current) parts.push(current);
          current = word.slice(0, maxChars);
        }
      }
    }
  }

  if (current) parts.push(current);
  return parts;
}

function segmentShortLabel(seg: CapCutSegmentManifest): string {
  if (seg.kind === 'intro') return 'Intro';
  if (seg.kind === 'outro') return 'Outro';
  return `#${String(seg.index).padStart(2, '0')} ${seg.city ?? seg.source ?? ''}`.trim();
}

/**
 * Packs ordered segments cleanly into CapCut-safe chunks (each strictly <= maxChars,
 * default 480 chars) without slicing a property narration in half unless it alone exceeds maxChars.
 */
function packIntoCapCutChunks(
  segments: CapCutSegmentManifest[],
  maxChars = CAPCUT_SAFE_MAX_CHARS,
): CapCutChunk[] {
  const rawChunks: Array<{ labels: string[]; text: string }> = [];
  let currentText = '';
  let currentLabels: string[] = [];

  for (const seg of segments) {
    const pieces = splitLongText(seg.text, maxChars);
    const shortLabel = segmentShortLabel(seg);

    for (let pIdx = 0; pIdx < pieces.length; pIdx += 1) {
      const piece = pieces[pIdx];
      const pieceLabel =
        pieces.length > 1 ? `${shortLabel} (pt ${pIdx + 1})` : shortLabel;
      const candidate = currentText ? `${currentText}\n\n${piece}` : piece;

      if (candidate.length <= maxChars) {
        currentText = candidate;
        if (!currentLabels.includes(pieceLabel)) {
          currentLabels.push(pieceLabel);
        }
      } else {
        if (currentText) {
          rawChunks.push({ labels: currentLabels, text: currentText });
        }
        currentText = piece;
        currentLabels = [pieceLabel];
      }
    }
  }

  if (currentText) {
    rawChunks.push({ labels: currentLabels, text: currentText });
  }

  return rawChunks.map((item, idx) => ({
    index: idx + 1,
    total: rawChunks.length,
    charCount: item.text.length,
    wordCount: countWords(item.text),
    label: item.labels.join(' · '),
    text: item.text,
  }));
}

function buildIntroScript(
  listings: PropertyListing[],
  settings?: Partial<StudioSettings>,
): string {
  const count = listings.length;
  const unoccupiedCount = listings.filter(
    (l) => l.occupancyStatus === 'Unoccupied',
  ).length;
  const lowestBid =
    count > 0 ? Math.min(...listings.map((l) => l.minimumBidPrice)) : 0;
  const lowestText =
    lowestBid > 0
      ? `nagsisimula sa ${lowestBid.toLocaleString('en-PH')} pesos`
      : 'at competitive minimum bids';
  const channel = settings?.brokerageName || 'Prime Asset Realty PH';

  return cleanForCapCut(
    `Magandang araw mga ka-property! Welcome sa ${channel} weekly briefing. Ngayong linggo, meron tayong ${count} bagong foreclosed properties mula sa Pag-ibig, BDO, BPI, at Security Bank, kung saan ${unoccupiedCount} ang unoccupied at ${lowestText} lang. Tara, isa-isahin natin ang bawat location.`,
  );
}

function buildOutroScript(
  listings: PropertyListing[],
  settings?: Partial<StudioSettings>,
): string {
  const channel = settings?.brokerageName || 'Prime Asset Realty PH';
  const agent = settings?.agentName || 'our acquisition team';
  return cleanForCapCut(
    `At yan ang ating ${listings.length} featured foreclosed properties ngayong linggo mula sa ${channel}. Kung may nagustuhan kayo at kailangan ng official bid forms o ocular schedule, i-check ang details sa description para makausap si ${agent}. Huwag kalimutang mag-like, mag-subscribe, at i-share para updated kayo next Monday. Salamat sa panonood!`,
  );
}

function extractKeywords(listing: PropertyListing): string[] {
  const raw = [
    listing.location.city,
    listing.location.province,
    listing.source === 'SecurityBank' ? 'Security Bank' : listing.source,
    listing.propertyType,
  ]
    .join(' ')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ');

  const stop = new Set([
    'city',
    'metro',
    'del',
    'de',
    'and',
    'lot',
    'house',
    'unit',
    'the',
    'sa',
  ]);
  const tokens = raw
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !stop.has(t));
  return Array.from(new Set(tokens));
}

/**
 * Generates one complete CapCut Taglish script package containing:
 * Intro + all weekly listings + Outro, automatically chunked under 500 characters
 * per block so every chunk can be pasted straight into CapCut's TTS limit.
 */
export function buildCapCutScriptPackage(
  listings: PropertyListing[],
  settings?: Partial<StudioSettings>,
  maxChunkChars = CAPCUT_SAFE_MAX_CHARS,
): CapCutScriptPackage {
  const introScript = buildIntroScript(listings, settings);
  const outroScript = buildOutroScript(listings, settings);

  const segments: CapCutSegmentManifest[] = [
    {
      kind: 'intro',
      id: 'intro',
      index: 0,
      keywords: ['magandang', 'araw', 'property', 'welcome', 'weekly', 'briefing'],
      text: introScript,
      wordCount: countWords(introScript),
    },
  ];

  listings.forEach((item, idx) => {
    const fallbackText = `Mula sa ${item.source}, tingnan natin itong ${item.propertyType} sa ${item.location.city}, ${item.location.province}. Minimum bid ay ${formatPhp(item.minimumBidPrice).replace('₱', '')} pesos. ${item.occupancyStatus === 'Unoccupied' ? 'Unoccupied na ito.' : item.occupancyStatus === 'Occupied' ? 'Paalala lang, occupied pa ito.' : 'I-verify muna ang occupancy status.'} ${item.biddingDeadline ? `Bidding deadline ay ${item.biddingDeadline}.` : ''}`;
    const cleaned = cleanForCapCut(item.narrationScript || fallbackText);
    segments.push({
      kind: 'property',
      id: item.id,
      index: idx + 1,
      city: item.location.city,
      province: item.location.province,
      source: item.source,
      keywords: extractKeywords(item),
      text: cleaned,
      wordCount: countWords(cleaned),
    });
  });

  segments.push({
    kind: 'outro',
    id: 'outro',
    index: listings.length + 1,
    keywords: ['yan', 'featured', 'linggo', 'subscribe', 'salamat', 'panonood'],
    text: outroScript,
    wordCount: countWords(outroScript),
  });

  const chunks = packIntoCapCutChunks(segments, maxChunkChars);
  const fullPlainText = segments.map((s) => s.text).join('\n\n');

  const numberedText = segments
    .map((s) => {
      const label =
        s.kind === 'intro'
          ? '[INTRO]'
          : s.kind === 'outro'
            ? '[OUTRO]'
            : `[${String(s.index).padStart(2, '0')} · ${s.source} · ${s.city}]`;
      return `${label}\n${s.text}`;
    })
    .join('\n\n');

  const chunkedPlainText = chunks
    .map(
      (c) =>
        `===== CHUNK ${String(c.index).padStart(2, '0')}/${String(c.total).padStart(2, '0')} (${c.charCount}/500 chars) · ${c.label} =====\n${c.text}`,
    )
    .join('\n\n');

  const formatSrtTimestamp = (totalMs: number): string => {
    const safe = Math.max(0, Math.round(totalMs));
    const hours = Math.floor(safe / 3600000);
    const mins = Math.floor((safe % 3600000) / 60000);
    const secs = Math.floor((safe % 60000) / 1000);
    const ms = safe % 1000;
    return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
  };

  // Build standard UTF-8 .srt where every single cue is strictly <= maxChunkChars
  // and contains zero blank lines inside a cue so CapCut auto-splits cleanly on import.
  let cursorMs = 0;
  const GAP_MS = 500;
  const srtBlocks = chunks.map((chunk) => {
    const singleCueText = chunk.text.replace(/\s*\n+\s*/g, ' ').trim();
    const estDurationMs = Math.max(5000, Math.round((chunk.wordCount / 2.45) * 1000));
    const startMs = cursorMs;
    const endMs = startMs + estDurationMs;
    cursorMs = endMs + GAP_MS;
    return `${chunk.index}\n${formatSrtTimestamp(startMs)} --> ${formatSrtTimestamp(endMs)}\n${singleCueText}`;
  });
  const srtText = srtBlocks.join('\n\n');

  const totalWords = segments.reduce((sum, s) => sum + s.wordCount, 0);
  // Natural conversational Taglish pace (~145–155 words/minute with pauses)
  const estimatedMinutes = Number((totalWords / 148).toFixed(1));

  return {
    introScript,
    outroScript,
    fullPlainText,
    numberedText,
    chunkedPlainText,
    srtText,
    chunks,
    maxChunkChars,
    segments,
    totalWords,
    estimatedMinutes,
  };
}
