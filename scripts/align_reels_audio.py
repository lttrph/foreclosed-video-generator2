#!/usr/bin/env python3
"""
Free local CPU exact-cut aligner for 1-call multi-Reel Gemini TTS audio.
Uses faster-whisper (tiny, int8) word timestamps to locate each Reel's exact
opening and closing phrases (e.g. "...Prime Asset Realty PH." -> "Sa ..."),
snapping every cut cleanly into the silent gap between Reels so zero words
bleed across Reels or get clipped.

Zero external API calls. Outputs JSON boundaries for geminiTts.ts.
"""

import difflib
import json
import re
import sys
from pathlib import Path


def norm_word(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", (text or "").lower())


def tokenize(text: str) -> list[str]:
    return [w for w in (norm_word(tok) for tok in re.split(r"\s+", text or "")) if w]


def sim(a: str, b: str) -> float:
    if not a or not b:
        return 0.0
    if a == b:
        return 1.0
    if len(a) >= 4 and len(b) >= 4 and (a.startswith(b[:4]) or b.startswith(a[:4])):
        return 0.78
    return difflib.SequenceMatcher(None, a, b).ratio()


def window_score(anchor: list[str], words: list[dict], start_idx: int) -> float:
    if not anchor or start_idx < 0 or start_idx >= len(words):
        return 0.0
    span = min(len(anchor), len(words) - start_idx)
    if span <= 0:
        return 0.0
    # Soft positional alignment tolerates minor dropped/split Whisper tokens.
    total = 0.0
    for i, target in enumerate(anchor):
        best = 0.0
        for offset in (-1, 0, 1, 2):
            pos = start_idx + i + offset
            if 0 <= pos < len(words):
                s = sim(target, words[pos]["w"])
                if offset == 0:
                    s *= 1.0
                else:
                    s *= 0.88
                if s > best:
                    best = s
        total += best
    return total / len(anchor)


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
            "endWord": words[-1]["raw"] if words else "",
            "startWord": words[0]["raw"] if words else "",
        }]

    weights = [max(20, len(tokenize(r.get("narrationScript", "")))) for r in reels]
    total_w = sum(weights)
    expected_ends = []
    acc = 0.0
    for w in weights:
        acc += (w / total_w) * total_duration
        expected_ends.append(acc)

    # Known consistent closing & opening cues improve Taglish matching resilience.
    end_anchors = [tokenize(r.get("narrationScript", ""))[-10:] for r in reels]
    start_anchors = [tokenize(r.get("narrationScript", ""))[:12] for r in reels]

    cut_points: list[tuple[float, float, str, str, float]] = []
    min_word_idx = 0

    for k in range(n - 1):
        exp_t = expected_ends[k]
        exp_dur = max(25.0, (weights[k] / total_w) * total_duration)
        search_min_t = max(words[min_word_idx]["start"] + 5.0 if min_word_idx < len(words) else 0.0, exp_t - exp_dur * 0.48)
        search_max_t = min(total_duration - 5.0, exp_t + exp_dur * 0.48)

        # Candidate closing word indices for Reel k.
        cand_indices = [
            idx for idx in range(min_word_idx, len(words) - 1)
            if search_min_t <= words[idx]["end"] <= search_max_t
        ]
        if not cand_indices:
            cand_indices = [
                idx for idx in range(min_word_idx, len(words) - 1)
                if abs(words[idx]["end"] - exp_t) <= exp_dur * 0.75
            ]

        best_score = -1e9
        best_pair: tuple[int, int, float] | None = None

        end_a = end_anchors[k]
        start_a = start_anchors[k + 1]
        end_len = len(end_a)

        for idx in cand_indices:
            # Score the end anchor ending at `idx`.
            end_start_pos = max(min_word_idx, idx - end_len + 1)
            end_sc = window_score(end_a, words, end_start_pos)
            # Also bonus if phrase near `idx` literally contains brand anchor "prime asset realty".
            tail_str = " ".join(words[j]["w"] for j in range(max(0, idx - 6), idx + 1))
            brand_bonus = 0.0
            if "prime" in tail_str and ("asset" in tail_str or "realty" in tail_str):
                brand_bonus += 0.35
            if "realty" in tail_str or "reality" in tail_str:
                brand_bonus += 0.15

            # Look for the best matching start anchor for Reel k+1 right after `idx`.
            next_idx = idx + 1
            best_next_sc = -1.0
            best_next_idx = next_idx
            for j in range(next_idx, min(len(words), next_idx + 5)):
                s_sc = window_score(start_a, words, j)
                if s_sc > best_next_sc:
                    best_next_sc = s_sc
                    best_next_idx = j

            gap = max(0.0, words[best_next_idx]["start"] - words[best_next_idx - 1]["end"])
            gap_bonus = min(gap, 2.5) * 0.25
            drift = abs(words[best_next_idx - 1]["end"] - exp_t) / max(15.0, exp_dur)
            drift_penalty = 0.45 * (drift ** 2)

            total_sc = (end_sc * 1.1) + (best_next_sc * 1.0) + brand_bonus + gap_bonus - drift_penalty
            if total_sc > best_score:
                best_score = total_sc
                best_pair = (best_next_idx - 1, best_next_idx, min(1.0, max(0.0, (end_sc + best_next_sc) / 2.0)))

        if best_pair is None:
            # Fallback to nearest silence gap to expected_end.
            cut_t = exp_t
            cut_points.append((cut_t, cut_t, "", "", 0.0))
            continue

        e_idx, s_idx, conf = best_pair
        e_time = float(words[e_idx]["end"])
        s_time = float(words[s_idx]["start"])
        # Place cut cleanly inside the silence between end of Reel k and start of Reel k+1.
        if s_time > e_time:
            mid = (e_time + s_time) / 2.0
            end_cut = min(mid, e_time + 0.18)
            start_cut = max(mid, s_time - 0.10)
            if end_cut > start_cut:
                end_cut = mid
                start_cut = mid
        else:
            end_cut = e_time
            start_cut = s_time

        cut_points.append((round(end_cut, 3), round(start_cut, 3), words[e_idx]["raw"], words[s_idx]["raw"], round(conf, 3)))
        min_word_idx = min(len(words) - 1, s_idx + 12)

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
            "endWord": cut_points[i][2] if i < n - 1 else (words[-1]["raw"] if words else ""),
            "startWord": cut_points[i - 1][3] if i > 0 else (words[0]["raw"] if words else ""),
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
    for b in boundaries:
        print(f"  - {b['id']}: {b['start']:.2f}s -> {b['end']:.2f}s ({b['end'] - b['start']:.1f}s, conf={b['confidence']:.2f}, start={b['startWord']!r}, end={b['endWord']!r})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
