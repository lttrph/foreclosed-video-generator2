/**
 * Normalizes Philippine real estate text into smooth, natural-sounding Taglish
 * pronunciation for Edge-TTS Filipino neural voices (fil-PH-BlessicaNeural / fil-PH-AngeloNeural).
 * Keep the original text clean for on-screen captions; pass this output ONLY to TTS.
 */
export function normalizeForTaglishTts(input: string): string {
  let out = input;

  const replacements: Array<[RegExp, string]> = [
    // Currency & abbreviations
    [/₱\s*([\d,]+(?:\.\d+)?)/g, '$1 pesos'],
    [/\bPHP\s*([\d,]+(?:\.\d+)?)/gi, '$1 pesos'],
    [/\bBrgy\.?\s+/gi, 'Barangay '],
    [/\bBlk\.?\s+/gi, 'Block '],
    [/\bSubd\.?\s+/gi, 'Subdivision '],
    [/\bFlr\.?\s+/gi, 'Floor '],
    [/\bsq\.?\s*m\.?\b|\bsqm\b/gi, 'square meters'],
    [/\bm²/g, 'square meters'],
    [/\bTCT\b/g, 'T C T'],
    [/\bCCT\b/g, 'C C T'],
    [/\bROI\b/g, 'R O I'],
    [/\bPH\b/g, 'Philippines'],
    // Institutions
    [/\bPag-IBIG\b/gi, 'Pag-ee-big'],
    [/\bBDO\b/g, 'B D O'],
    [/\bBPI\b/g, 'B P I'],
    [/\bSecurityBank\b/gi, 'Security Bank'],
    // Tricky Philippine place names for cleaner Filipino TTS delivery
    [/\bParañaque\b|\bParanaque\b/gi, 'Para-nya-keh'],
    [/\bLas Piñas\b|\bLas Pinas\b/gi, 'Las Pin-yas'],
    [/\bDasmariñas\b|\bDasmarinas\b/gi, 'Das-ma-reen-yas'],
    [/\bTaguig\b/gi, 'Ta-geeg'],
    [/\bMa-a\b/gi, 'Ma-ah'],
    [/\bMandaue\b/gi, 'Man-da-weh'],
    [/\bCagayan de Oro\b/gi, 'Ka-ga-yan de Oh-ro'],
    // Month shorthands
    [/\bJan\b\.?\s+/g, 'January '],
    [/\bFeb\b\.?\s+/g, 'February '],
    [/\bMar\b\.?\s+/g, 'March '],
    [/\bApr\b\.?\s+/g, 'April '],
    [/\bJun\b\.?\s+/g, 'June '],
    [/\bJul\b\.?\s+/g, 'July '],
    [/\bAug\b\.?\s+/g, 'August '],
    [/\bSep\b\.?\s+|\bSept\b\.?\s+/g, 'September '],
    [/\bOct\b\.?\s+/g, 'October '],
    [/\bNov\b\.?\s+/g, 'November '],
    [/\bDec\b\.?\s+/g, 'December '],
  ];

  for (const [pattern, replacement] of replacements) {
    out = out.replace(pattern, replacement);
  }

  // Soften long punctuation dashes into brief natural breathing pauses.
  out = out
    .replace(/\s*[—–]\s*/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();

  return out;
}
