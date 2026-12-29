#!/usr/bin/env python3
"""
Free local CPU exact-cut aligner for 1-call multi-Reel Gemini TTS audio.
Uses faster-whisper (tiny, int8) word timestamps to locate EVERY Reel's exact
closing brand phrase ("Prime Asset Realty Philippines") followed immediately by
the next Reel's opening phrase ("Sa <N> foreclosed properties...").

Strictly prevents cutting on earlier mid-Reel pauses (e.g. after a question mark
before "Mag-iwan ng komento..."). Zero external API calls.
"""

import difflib
import json
import re
import sys
from pathlib import Path


WORD_ALIASES = {
    "ph": "philippines",
    "philippine": "philippines",
    "pilipinas": "philippines",
    "reality": "realty",
    "realitie": "realty",
    "aset": "asset",
    "assets": "asset",
    "asit": "asset",
    "prym": "prime",
    "pryme": "prime",
    "php": "pesos",
    "peso": "pesos",
    "sqm": "square",
    "bili": "bili",
    "billy": "bili",
    "billie": "bili",
    "pas": "pass",
    "past": "pass",
    "thirty": "30",
    "ten": "10",
    "twenty": "20",
}


def norm_word(text: str) -> str:
    w = re.sub(r"[^a-z0-9]+", "", (text or "").lower())
    return WORD_ALIASES.get(w, w)


def tokenize(text: str) -> list[str]:
    return [w for w in (norm_word(tok) for tok in re.split(r"\s+", text or "")) if w]


def sim(a: str, b: str) -> float:
    if not a or not b:
        return 0.0
    if a == b:
        return 1.0
    if len(a) >= 4 and len(b) >= 4 and (a.startswith(b[:4]) or b.startswith(a[:4])):
        return 0.80
    return difflib.SequenceMatcher(None, a, b).ratio()


def window_score(anchor: list[str], words: list[dict], start_idx: int) -> float:
    if not anchor or start_idx < 0 or start_idx >= len(words):
        return 0.0
    total = 0.0
    for i, target in enumerate(anchor):
        best = 0.0
        for offset in (-1, 0, 1):
            pos = start_idx + i + offset
            if 0 <= pos < len(words):
                s = sim(target, words[pos]["w"])
                if offset != 0:
                    s *= 0.90
                if s > best:
                    best = s
        total += best
    return total / len(anchor)


def brand_phrase_end_score(words: list[dict], end_idx: int) -> tuple[float, int]:
    """
    Checks if `end_idx` sits at the END of the closing brand phrase
    ("Prime Asset Realty Philippines"). Advances `end_idx` over a trailing
    "philippines" / "ph" token if needed so the closing word is never clipped
    into the next Reel.
    """
    # If the word right AFTER end_idx is "philippines" (e.g. end_idx landed on "realty"),
    # snap forward onto "philippines".
    adj_idx = end_idx
    if adj_idx + 1 < len(words) and sim(words[adj_idx + 1]["w"], "philippines") >= 0.72:
        adj_idx += 1

    # Look at the 4-6 words ending at adj_idx.
    window = [words[j]["w"] for j in range(max(0, adj_idx - 5), adj_idx + 1)]
    has_prime = any(sim(w, "prime") >= 0.75 for w in window)
    has_asset = any(sim(w, "asset") >= 0.72 for w in window)
    has_realty = any(sim(w, "realty") >= 0.70 for w in window)
    ends_ph = sim(words[adj_idx]["w"], "philippines") >= 0.70
    has_ph = any(sim(w, "philippines") >= 0.70 for w in window)

    score = 0.0
    if has_prime and (has_asset or has_realty):
        score += 1.6
    if has_asset and has_realty:
        score += 0.9
    if ends_ph and (has_prime or has_realty or has_asset):
        score += 1.8
    elif has_ph and (has_prime or has_realty):
        # Penalize stopping slightly before "Philippines".
        score += 0.4
    if sim(words[adj_idx]["w"], "realty") >= 0.75 and not ends_ph:
        # Don't accidentally prefer "Realty" if "Philippines" wasn't checked yet.
        score += 0.2
    return score, adj_idx


def opening_cue_score(words: list[dict], start_idx: int, start_anchor: list[str]) -> float:
    """
    Scores how strongly `start_idx` matches the opening sentence of Reel k+1
    (always starts with "Sa <count> foreclosed properties...").
    """
    if start_idx < 0 or start_idx >= len(words):
        return 0.0
    base = window_score(start_anchor, words, start_idx)
    bonus = 0.0
    if words[start_idx]["w"] in ("sa", "so", "sha", "za"):
        bonus += 0.65
    head = " ".join(words[j]["w"] for j in range(start_idx, min(len(words), start_idx + 6)))
    if "foreclosed" in head or "forclosed" in head or "foreclose" in head or "properties" in head or "property" in head:
        bonus += 0.55
    if any(tok.isdigit() for tok in head.split()[:3]):
        bonus += 0.30
    return base + bonus


def format_context(words: list[dict], end_idx: int, start_idx: int) -> tuple[str, str]:
    before = " ".join(words[j]["raw"] for j in range(max(0, end_idx - 3), end_idx + 1))
    after = " ".join(words[j]["raw"] for j in range(start_idx, min(len(words), start_idx + 4)))
    return before, after


def find_boundaries(words: list[dict], reels: list[dict], total_duration: float) -> list[dict]:
    n = len(reels)
    if n == 0:
        return []
    if n == 1:
        return [{
            "id": reels[0]["id"],
            "start": 0.0,
            "end": round(total_duration, 3),
            "confidence": 1.0,
            "beforeCut": " ".join(w["raw"] for w in words[-4:]) if words else "",
            "afterCut": " ".join(w["raw"] for w in words[:4]) if words else "",
        }]

    weights = [max(20, len(tokenize(r.get("narrationScript", "")))) for r in reels]
    total_w = sum(weights)
    expected_ends: list[float] = []
    acc = 0.0
    for w in weights:
        acc += (w / total_w) * total_duration
        expected_ends.append(acc)

    # Normalized closing/opening anchors ("PH" already expanded to "philippines").
    end_anchors = [tokenize(r.get("narrationScript", ""))[-12:] for r in reels]
    start_anchors = [tokenize(r.get("narrationScript", ""))[:12] for r in reels]

    cut_points: list[tuple[float, float, str, str, float]] = []
    min_word_idx = 0

    for k in range(n - 1):
        exp_t = expected_ends[k]
        exp_dur = max(25.0, (weights[k] / total_w) * total_duration)
        search_min_t = max(
            words[min_word_idx]["start"] + 12.0 if min_word_idx < len(words) else 0.0,
            exp_t - exp_dur * 0.52,
        )
        search_max_t = min(total_duration - 10.0, exp_t + exp_dur * 0.52)

        cand_indices = [
            idx for idx in range(min_word_idx, len(words) - 1)
            if search_min_t <= words[idx]["end"] <= search_max_t
        ]
        if not cand_indices:
            cand_indices = [
                idx for idx in range(min_word_idx, len(words) - 1)
                if abs(words[idx]["end"] - exp_t) <= exp_dur * 0.80
            ]

        end_a = end_anchors[k]
        start_a = start_anchors[k + 1]
        end_len = len(end_a)

        best_score = -1e9
        best_pair: tuple[int, int, float] | None = None
        seen_adj_end: set[int] = set()

        for raw_idx in cand_indices:
            brand_sc, end_idx = brand_phrase_end_score(words, raw_idx)
            if end_idx >= len(words) - 1 or end_idx in seen_adj_end:
                continue
            seen_adj_end.add(end_idx)

            end_start_pos = max(min_word_idx, end_idx - end_len + 1)
            end_sc = window_score(end_a, words, end_start_pos)

            # Opening cue must start immediately after the closing brand word.
            start_idx = end_idx + 1
            best_start_sc = opening_cue_score(words, start_idx, start_a)
            best_start_idx = start_idx
            for j in range(start_idx + 1, min(len(words), start_idx + 3)):
                # Only skip a stray filler/noise token if `j` is clearly "Sa ...".
                if words[j]["w"] in ("sa", "so"):
                    cand_s_sc = opening_cue_score(words, j, start_a)
                    if cand_s_sc > best_start_sc + 0.15:
                        best_start_sc = cand_s_sc
                        best_start_idx = j

            gap = max(0.0, words[best_start_idx]["start"] - words[end_idx]["end"])
            # Keep silence gap bonus small so it only breaks ties — never steals a cut
            # away from "Prime Asset Realty Philippines." to an earlier question mark.
            gap_bonus = min(gap, 2.0) * 0.18
            drift = abs(words[end_idx]["end"] - exp_t) / max(18.0, exp_dur)
            drift_penalty = 0.55 * (drift ** 2)

            total_sc = brand_sc + (end_sc * 0.9) + (best_start_sc * 1.15) + gap_bonus - drift_penalty
            conf = min(1.0, max(0.0, (min(brand_sc, 3.0) / 3.0) * 0.55 + (min(best_start_sc, 2.0) / 2.0) * 0.45))

            if total_sc > best_score:
                best_score = total_sc
                best_pair = (end_idx, best_start_idx, conf)

        if best_pair is None:
            cut_t = exp_t
            cut_points.append((round(cut_t, 3), round(cut_t, 3), "", "", 0.0))
            continue

        e_idx, s_idx, conf = best_pair
        e_time = float(words[e_idx]["end"])
        s_time = float(words[s_idx]["start"])

        # Place cut cleanly inside the silence AFTER "Philippines" and BEFORE "Sa".
        if s_time > e_time:
            mid = (e_time + s_time) / 2.0
            end_cut = min(mid, e_time + 0.22)
            start_cut = max(mid, s_time - 0.10)
            if end_cut > start_cut:
                end_cut = mid
                start_cut = mid
        else:
            end_cut = e_time
            start_cut = s_time

        before_ctx, after_ctx = format_context(words, e_idx, s_idx)
        cut_points.append((round(end_cut, 3), round(start_cut, 3), before_ctx, after_ctx, round(conf, 3)))
        min_word_idx = min(len(words) - 1, s_idx + 15)

    results = []
    for i in range(n):
        start_t = 0.0 if i == 0 else cut_points[i - 1][1]
        end_t = round(total_duration, 3) if i == n - 1 else cut_points[i][0]
        conf = cut_points[i][4] if i < n - 1 else (cut_points[i - 1][4] if i > 0 else 1.0)
        results.append({
            "id": reels[i]["id"],
            "start": round(max(0.0, start_t), 3),
            "end": round(min(total_duration, max(start_t + 1.0, end_t)), 3),
            "confidence": round(conf, 3),
            "beforeCut": cut_points[i][2] if i < n - 1 else " ".join(w["raw"] for w in words[-4:]),
            "afterCut": cut_points[i - 1][3] if i > 0 else " ".join(w["raw"] for w in words[:4]),
        })
    return results


def main() -> int:
    if len(sys.argv) < 4:
        print("Usage: align_reels_audio.py <master_wav> <reels_json> <output_json>", file=sys.stderr)
        return 2

    master_wav = Path(sys.argv[1])
    reels_json = Path(sys.argv[2])
    output_json = Path(sys.argv[3])

    reels = json.loads(reels_json.read_text(encoding="utf-8"))
    if not reels:
        output_json.write_text(json.dumps({"ok": False, "error": "empty reels"}), encoding="utf-8")
        return 1

    from faster_whisper import WhisperModel  # type: ignore

    model = WhisperModel("tiny", device="cpu", compute_type="int8")
    segments, info = model.transcribe(
        str(master_wav),
        word_timestamps=True,
        vad_filter=True,
        beam_size=1,
    )

    words: list[dict] = []
    for seg in segments:
        if not seg.words:
            continue
        for wd in seg.words:
            nw = norm_word(wd.word)
            if not nw:
                continue
            words.append({
                "w": nw,
                "raw": wd.word.strip(),
                "start": float(wd.start),
                "end": float(wd.end),
            })

    total_duration = float(getattr(info, "duration", 0.0) or (words[-1]["end"] if words else 0.0))
    if len(words) < 10 or total_duration <= 1.0:
        output_json.write_text(json.dumps({"ok": False, "error": "too few transcribed words"}), encoding="utf-8")
        return 1

    boundaries = find_boundaries(words, reels, total_duration)
    payload = {
        "ok": True,
        "model": "faster-whisper-tiny",
        "wordCount": len(words),
        "totalDuration": round(total_duration, 3),
        "boundaries": boundaries,
    }
    output_json.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    print(f"[Aligner] Aligned {len(boundaries)} Reels across {len(words)} words ({total_duration:.1f}s).")
    for i, b in enumerate(boundaries):
        print(
            f"  - {b['id']}: {b['start']:.2f}s -> {b['end']:.2f}s ({b['end'] - b['start']:.1f}s, conf={b['confidence']:.2f})"
            f"\n      starts: \"{b['afterCut']}...\" | ends: \"...{b['beforeCut']}\""
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
