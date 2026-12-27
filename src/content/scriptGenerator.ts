import fs from 'node:fs/promises';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import type { PropertyListing } from '../scraper/types.js';

const CURRENT_BATCH_PATH = path.resolve(process.cwd(), 'data', 'current_batch.json');

export function buildScriptPrompt(listing: PropertyListing): string {
  const areaSummary = [
    listing.lotAreaSqm ? `Lot Area: ${listing.lotAreaSqm} sqm` : null,
    listing.floorAreaSqm ? `Floor Area: ${listing.floorAreaSqm} sqm` : null,
  ]
    .filter(Boolean)
    .join(', ');

  const effectiveArea =
    listing.floorAreaSqm && listing.floorAreaSqm > 0
      ? listing.floorAreaSqm
      : listing.lotAreaSqm;
  const pricePerSqm =
    effectiveArea && effectiveArea > 0
      ? Math.round(listing.minimumBidPrice / effectiveArea)
      : null;

  return [
    `Write a concise, authoritative 45 to 55 word spoken voiceover pitch tailored to Philippine real estate agents and brokerage investors.`,
    `Property Source: ${listing.source}`,
    `Property Type: ${listing.propertyType}`,
    `Location: ${listing.location.fullAddress} (${listing.location.city}, ${listing.location.province})`,
    `Area: ${areaSummary || 'Verify title documents'}`,
    `Minimum Bid Price: PHP ${listing.minimumBidPrice.toLocaleString('en-PH')}`,
    pricePerSqm
      ? `Indicative Price per sqm: PHP ${pricePerSqm.toLocaleString('en-PH')}`
      : 'Indicative Price per sqm: N/A',
    `Occupancy Status: ${listing.occupancyStatus}`,
    `Bidding Deadline: ${listing.biddingDeadline ?? 'Rolling / confirm with institution'}`,
    `Requirements: Mention the price per sqm value, give a realistic note or warning about occupancy status, mention the bidding deadline, and write natural spoken English without markdown, bullet points, or emojis.`,
  ].join('\n');
}

export function buildFallbackScript(listing: PropertyListing): string {
  const effectiveArea =
    listing.floorAreaSqm && listing.floorAreaSqm > 0
      ? listing.floorAreaSqm
      : listing.lotAreaSqm;
  const pricePerSqmText =
    effectiveArea && effectiveArea > 0
      ? `about ${Math.round(listing.minimumBidPrice / effectiveArea).toLocaleString('en-PH')} pesos per square meter`
      : 'competitive entry pricing';

  const occupancyNote =
    listing.occupancyStatus === 'Unoccupied'
      ? 'It is currently unoccupied, making turnover and renovation faster for flip or rental strategies.'
      : listing.occupancyStatus === 'Occupied'
        ? 'Note that it is currently occupied, so factor eviction timelines and cash-for-keys negotiations into your buyer advisory.'
        : 'Confirm current occupancy status on site before submitting a formal bid.';

  const deadlineNote = listing.biddingDeadline
    ? `Submit offers before ${listing.biddingDeadline}.`
    : 'Confirm the active submission cutoff directly with the institution.';

  return `From ${listing.source}, consider this ${listing.propertyType} in ${listing.location.city}, ${listing.location.province}. Minimum bid starts at ${listing.minimumBidPrice.toLocaleString('en-PH')} pesos, averaging ${pricePerSqmText}. ${occupancyNote} ${deadlineNote}`;
}

export async function generateNarrationScript(
  listing: PropertyListing,
): Promise<string> {
  const prompt = buildScriptPrompt(listing);

  if (process.env.GEMINI_API_KEY) {
    const ai = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      system_instruction:
        'You are a senior Philippine real estate investment analyst writing crisp voiceover scripts for licensed brokers. Output only the spoken narration paragraph in plain text (45–55 words).',
      store: false,
    });
    const text = interaction.output_text?.trim();
    if (text) return text;
  }

  if (process.env.OPENAI_API_KEY) {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages: [
          {
            role: 'system',
            content:
              'You write concise 45-55 word spoken English investment pitches for Philippine real estate brokers.',
          },
          { role: 'user', content: prompt },
        ],
        temperature: 0.4,
      }),
    });

    if (response.ok) {
      const data = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = data.choices?.[0]?.message?.content?.trim();
      if (text) return text;
    }
  }

  return buildFallbackScript(listing);
}

async function runCli(): Promise<void> {
  const raw = await fs.readFile(CURRENT_BATCH_PATH, 'utf-8');
  const batch = JSON.parse(raw) as PropertyListing[];

  for (let i = 0; i < batch.length; i += 1) {
    const item = batch[i];
    if (!item.narrationScript || process.argv.includes('--force')) {
      console.log(`[ScriptGen] (${i + 1}/${batch.length}) ${item.location.city} (${item.source})`);
      item.narrationScript = await generateNarrationScript(item);
      const wordCount = item.narrationScript.split(/\s+/).filter(Boolean).length;
      const estimatedSeconds = Math.max(14, Math.min(22, wordCount / 2.6 + 1.0));
      item.durationInFrames = Math.ceil(estimatedSeconds * 30);
    }
  }

  await fs.writeFile(CURRENT_BATCH_PATH, JSON.stringify(batch, null, 2));
  console.log(`[ScriptGen] Updated scripts for ${batch.length} properties.`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runCli().catch((err) => {
    console.error('[ScriptGen] Error:', err);
    process.exit(1);
  });
}
