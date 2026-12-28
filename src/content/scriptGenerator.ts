import fs from 'node:fs/promises';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import type { PropertyListing } from '../scraper/types.js';

const CURRENT_BATCH_PATH = path.resolve(process.cwd(), 'data', 'current_batch.json');
const FPS = 24;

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
    `Write a warm, natural, conversational Taglish (mix of everyday Filipino and English) voiceover pitch of 36 to 44 words tailored to Philippine real estate buyers and brokers.`,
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
    `Requirements: Use natural Filipino pacing (phrases like "mga ka-property", "nasa around", "kaya maganda ito", "paalala lang", "bago mag-"). Always write "Pag-ibig" (not all-caps "Pag-IBIG") so TTS reads it naturally. Mention the price per sqm, give a clear note about occupancy status, state the bidding deadline, and output plain spoken Taglish only with no markdown, bullets, or emojis.`,
  ].join('\n');
}

export function buildFallbackScript(listing: PropertyListing): string {
  const effectiveArea =
    listing.floorAreaSqm && listing.floorAreaSqm > 0
      ? listing.floorAreaSqm
      : listing.lotAreaSqm;
  const pricePerSqmText =
    effectiveArea && effectiveArea > 0
      ? `nasa around ${Math.round(listing.minimumBidPrice / effectiveArea).toLocaleString('en-PH')} pesos per square meter`
      : 'sulit na entry pricing';

  const occupancyNote =
    listing.occupancyStatus === 'Unoccupied'
      ? 'Unoccupied na ito, kaya mas madali ang turnover kung pang-tirahan or rental investment.'
      : listing.occupancyStatus === 'Occupied'
        ? 'Paalala lang, occupied pa ang unit, kaya i-budget ang oras at gastos sa settlement bago mag-bid.'
        : 'I-check muna natin ang occupancy status via ocular inspection bago mag-submit ng offer.';

  const deadlineNote = listing.biddingDeadline
    ? `I-submit ang bid bago ang ${listing.biddingDeadline}.`
    : 'I-confirm ang active submission cutoff sa institution.';

  const spokenSource = listing.source === 'Pag-IBIG' ? 'Pag-ibig' : listing.source;
  return `Mula sa ${spokenSource}, tingnan natin itong ${listing.propertyType} sa ${listing.location.city}, ${listing.location.province}. Ang minimum bid ay nasa ${listing.minimumBidPrice.toLocaleString('en-PH')} pesos, o ${pricePerSqmText}. ${occupancyNote} ${deadlineNote}`;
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
        'You are a friendly, trustworthy female Philippine real estate host writing natural Taglish voiceover scripts (36–44 words) with smooth pacing and easy pronunciation.',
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
              'You write concise, natural 45-55 word spoken Taglish property pitches for Philippine real estate buyers and brokers.',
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

  const isLegacyEnglish = (text?: string): boolean => {
    if (!text) return true;
    const t = text.trim();
    return (
      /^(From\s+(Pag-IBIG|BDO|BPI|Security Bank)|Listed by\s+BDO|BPI Buena Mano (offers|brings|highlights)|In\s+[A-Z][\w\s]+,|A strong entry-level|BDO (presents|lists|offers|highlights)|For volume affordable|Security Bank (features|lists)|Near Calamba|Close to Clark|Rounding out this week)/i.test(
        t,
      ) && !/\b(mula sa|tingnan natin|paalala lang|nasa around|bago ang|galing sa|unoccupied na ito|dito)\b/i.test(t)
    );
  };

  let updatedCount = 0;
  for (let i = 0; i < batch.length; i += 1) {
    const item = batch[i];
    if (
      !item.narrationScript ||
      process.argv.includes('--force') ||
      isLegacyEnglish(item.narrationScript)
    ) {
      console.log(`[ScriptGen] (${i + 1}/${batch.length}) ${item.location.city} (${item.source}) -> Taglish`);
      item.narrationScript = await generateNarrationScript(item);
      const wordCount = item.narrationScript.split(/\s+/).filter(Boolean).length;
      const estimatedSeconds = Math.max(14, Math.min(22, wordCount / 2.55 + 1.0));
      item.durationInFrames = Math.ceil(estimatedSeconds * FPS);
      updatedCount += 1;
    } else if (/\bPag-IBIG\b/.test(item.narrationScript)) {
      item.narrationScript = item.narrationScript.replace(/\bPag-IBIG\b/g, 'Pag-ibig');
      updatedCount += 1;
    }
  }

  await fs.writeFile(CURRENT_BATCH_PATH, JSON.stringify(batch, null, 2));
  console.log(`[ScriptGen] Updated ${updatedCount}/${batch.length} scripts to Taglish (${FPS}fps).`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runCli().catch((err) => {
    console.error('[ScriptGen] Error:', err);
    process.exit(1);
  });
}
