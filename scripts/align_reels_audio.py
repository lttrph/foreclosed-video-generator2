#!/usr/bin/env python3
"""
Free local CPU exact-cut aligner for 1-call multi-Reel Gemini TTS audio.
Uses faster-whisper (base by default, auto-fallback to tiny) word timestamps
with Taglish initial_prompt + Outro-Leak Guard + pure-stdlib WAV silence-valley
snapping to locate EVERY Reel's exact closing brand phrase
("Prime Asset Realty Philippines") followed by the next Reel's opening phrase
("Sa <N> foreclosed properties...").

Strictly prevents cutting on earlier mid-Reel pauses (e.g. after "pesos?"
before "Mag-iwan ng komento..."). Zero external API calls.
"""

import difflib
import json
import os
import re
import struct
import sys
import wave
from pathlib import Path


WORD_ALIASES = {
    "ph": "philippines",
    "philippine": "philippines",
    "pilipinas": "philippines",
    "filipinas": "philippines",
    "filipino": "philippines",
    "philipines": "philippines",
    "phillipines": "philippines",
    "reality": "realty",
    "realitie": "realty",
    "realtor": "realty",
    "relty": "realty",
    "aset": "asset",
    "assets": "asset",
    "asit": "asset",
    "prym": "prime",
    "pryme": "prime",
    "primeasset": "prime",
    "php": "pesos",
    "peso": "pesos",
    "sqm": "square",
    "billy": "bili",
    "billie": "bili",
    "pas": "pass",
    "past": "pass",
    "forclosed": "foreclosed",
    "foreclose": "foreclosed",
    "fourclosed": "foreclosed",
    "forclose": "foreclosed",
    "propertys": "properties",
    "property": "properties",
    "commento": "komento",
    "comento": "komento",
    "comment": "komento",
    "ifollow": "follow",
    "magiwan": "magiwan",
    "trenta": "30",
    "treinta": "30",
    "thirty": "30",
    "bente": "20",
    "twenty": "20",
    "sampu": "10",
    "sampung": "10",
    "ten": "10",
}

DEFAULT_INITIAL_PROMPT = (
    "Sa 30 foreclosed properties na ating sinuri, 10 lamang ang may aktwal na larawan "
    "mula sa listing. Bili o pass? Sa inyong palagay, bili o pass po ba ito? "
    "Mag-iwan ng komento sa ibaba, at i-follow lamang ang Prime Asset Realty Philippines."
)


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
    adj_idx = end_idx
    if adj_idx + 1 < len(words) and sim(words[adj_idx + 1]["w"], "philippines") >= 0.68:
        adj_idx += 1

    window = [words[j]["w"] for j in range(max(0, adj_idx - 5), adj_idx + 1)]
    has_prime = any(sim(w, "prime") >= 0.72 for w in window)
    has_asset = any(sim(w, "asset") >= 0.70 for w in window)
    has_realty = any(sim(w, "realty") >= 0.68 for w in window)
    ends_ph = sim(words[adj_idx]["w"], "philippines") >= 0.68
    has_ph = any(sim(w, "philippines") >= 0.68 for w in window)

    score = 0.0
    if has_prime and (has_asset or has_realty):
        score += 1.6
    if has_asset and has_realty:
        score += 0.9
    if ends_ph and (has_prime or has_realty or has_asset):
        score += 1.9
    elif has_ph and (has_prime or has_realty):
        score += 0.35
    if sim(words[adj_idx]["w"], "realty") >= 0.72 and not ends_ph:
        score += 0.15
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
    if words[start_idx]["w"] in ("sa", "so", "sha", "za", "the"):
        bonus += 0.65
    head = " ".join(words[j]["w"] for j in range(start_idx, min(len(words), start_idx + 7)))
    if "foreclosed" in head or "properties" in head or "sinuri" in head:
        bonus += 0.60
    if "larawan" in head or "aktwal" in head or "lamang" in head:
        bonus += 0.30
    if any(tok.isdigit() for tok in head.split()[:4]):
        bonus += 0.30
    return base + bonus


def looks_like_outro_word(w: str) -> bool:
    return any(
        sim(w, target) >= 0.75
        for target in ("magiwan", "komento", "ibaba", "follow", "prime", "asset", "realty", "philippines")
    )


def apply_outro_leak_guard(
    words: list[dict],
    e_idx: int,
    s_idx: int,
    start_anchor: list[str],
    max_lookahead: int = 20,
) -> tuple[int, int, bool]:
    """
    Hard guard preventing ANY Reel from starting with the previous Reel's
    closing line ("Mag-iwan ng komento sa ibaba, at i-follow lamang ang
    Prime Asset Realty Philippines.").
    """
    triggered = False
    limit = min(len(words) - 1, s_idx + max_lookahead)

    # Check if the opening of Reel k+1 looks like an outro line or if a
    # closing brand phrase ("Prime Asset Realty Philippines") appears just ahead.
    head_words = [words[j]["w"] for j in range(s_idx, min(len(words), s_idx + 14))]
    has_outro_cue = (
        any(sim(w, "komento") >= 0.72 or sim(w, "magiwan") >= 0.72 or sim(w, "follow") >= 0.75 for w in head_words)
        or (
            any(sim(w, "prime") >= 0.72 for w in head_words)
            and any(sim(w, "realty") >= 0.68 or sim(w, "philippines") >= 0.68 for w in head_words)
        )
    )
    if not has_outro_cue and not looks_like_outro_word(words[s_idx]["w"]):
        return e_idx, s_idx, False

    best_brand_idx = -1
    best_brand_sc = 0.0
    for j in range(s_idx, limit):
        sc, adj = brand_phrase_end_score(words, j)
        if sc >= 1.6 and sc >= best_brand_sc:
            best_brand_sc = sc
            best_brand_idx = adj

    if best_brand_idx != -1:
        triggered = True
        new_e_idx = best_brand_idx
        new_s_idx = min(len(words) - 1, new_e_idx + 1)
        # Prefer the first "Sa <N> foreclosed..." right after the brand word.
        best_open = opening_cue_score(words, new_s_idx, start_anchor)
        for j in range(new_s_idx + 1, min(len(words), new_s_idx + 4)):
            cand_sc = opening_cue_score(words, j, start_anchor)
            if cand_sc > best_open + 0.12:
                best_open = cand_sc
                new_s_idx = j
        return new_e_idx, new_s_idx, triggered

    # Even if Whisper garbled the brand name slightly, still skip past an obvious
    # "Mag-iwan ng komento..." sentence to the first "Sa <N> foreclosed..." cue.
    if has_outro_cue:
        for j in range(s_idx + 1, limit):
            if words[j]["w"] in ("sa", "so") and opening_cue_score(words, j, start_anchor) >= 1.15:
                return j - 1, j, True

    return e_idx, s_idx, False


def snap_cut_to_silence_valley(
    wav_path: Path,
    e_time: float,
    s_time: float,
) -> tuple[float, float]:
    """
    Pure-stdlib 16-bit PCM RMS silence-valley snapper.
    Finds the quietest 20ms window inside [e_time - 0.10, s_time + 0.18] so cuts
    never clip the trailing syllable of "Philippines" or the opening "Sa".
    """
    if s_time > e_time:
        mid = (e_time + s_time) / 2.0
        fallback_end = min(mid, e_time + 0.22)
        fallback_start = max(mid, s_time - 0.10)
        if fallback_end > fallback_start:
            fallback_end = fallback_start = mid
    else:
        fallback_end = e_time
        fallback_start = s_time

    try:
        with wave.open(str(wav_path), "rb") as wf:
            ch = wf.getnchannels()
            sw = wf.getsampwidth()
            sr = wf.getframerate()
            n_frames = wf.getnframes()
            if sw != 2 or sr <= 0 or ch <= 0 or n_frames <= 0:
                return fallback_end, fallback_start

            win_start_t = max(0.0, e_time - 0.08)
            win_end_t = min(n_frames / sr, max(s_time + 0.16, e_time + 0.85))
            start_frame = int(win_start_t * sr)
            end_frame = int(win_end_t * sr)
            count = end_frame - start_frame
            if count < int(sr * 0.08):
                return fallback_end, fallback_start

            wf.setpos(start_frame)
            raw = wf.readframes(count)
            total_samples = len(raw) // 2
            samples = struct.unpack(f"<{total_samples}h", raw[: total_samples * 2])

            step_frames = max(1, int(sr * 0.02))  # 20ms hop
            win_frames = max(step_frames, int(sr * 0.06))  # 60ms RMS window

            best_rms = float("inf")
            best_t = (fallback_end + fallback_start) / 2.0
            total_frames = total_samples // ch

            # Prefer the silence region right between e_time and s_time.
            for f in range(0, max(1, total_frames - win_frames), step_frames):
                seg_start = f * ch
                seg_end = (f + win_frames) * ch
                chunk = samples[seg_start:seg_end]
                if not chunk:
                    continue
                rms = (sum(x * x for x in chunk) / len(chunk)) ** 0.5
                t_mid = win_start_t + (f + win_frames / 2.0) / sr
                # Mild bias toward the original Whisper midpoint if RMS is tied.
                if s_time > e_time and e_time <= t_mid <= s_time + 0.08:
                    adj_rms = rms * 0.85
                else:
                    adj_rms = rms
                if adj_rms < best_rms:
                    best_rms = adj_rms
                    best_t = t_mid

            # Only snap when the valley is genuinely quiet (< 600 / 32768 ~ -35 dBFS).
            if best_rms < 900.0:
                end_cut = max(e_time - 0.04, min(best_t, e_time + 0.35))
                start_cut = min(s_time + 0.05, max(best_t, s_time - 0.12))
                if end_cut > start_cut:
                    end_cut = start_cut = best_t
                return end_cut, start_cut
    except Exception:
        pass

    return fallback_end, fallback_start


def format_context(words: list[dict], end_idx: int, start_idx: int) -> tuple[str, str]:
    before = " ".join(words[j]["raw"] for j in range(max(0, end_idx - 4), end_idx + 1))
    after = " ".join(words[j]["raw"] for j in range(start_idx, min(len(words), start_idx + 5)))
    return before, after


def find_boundaries(
    words: list[dict],
    reels: list[dict],
    total_duration: float,
    wav_path: Path | None = None,
) -> list[dict]:
    n = len(reels)
    if n == 0:
        return []
    if n == 1:
        return [{
            "id": reels[0]["id"],
            "start": 0.0,
            "end": round(total_duration, 3),
            "confidence": 1.0,
            "guardTriggered": False,
            "beforeCut": " ".join(w["raw"] for w in words[-5:]) if words else "",
            "afterCut": " ".join(w["raw"] for w in words[:5]) if words else "",
        }]

    weights = [max(20, len(tokenize(r.get("narrationScript", "")))) for r in reels]
    total_w = sum(weights)
    expected_ends: list[float] = []
    acc = 0.0
    for w in weights:
        acc += (w / total_w) * total_duration
        expected_ends.append(acc)

    end_anchors = [tokenize(r.get("narrationScript", ""))[-12:] for r in reels]
    start_anchors = [tokenize(r.get("narrationScript", ""))[:12] for r in reels]

    cut_points: list[tuple[float, float, str, str, float, bool]] = []
    min_word_idx = 0

    for k in range(n - 1):
        exp_t = expected_ends[k]
        exp_dur = max(25.0, (weights[k] / total_w) * total_duration)
        search_min_t = max(
            words[min_word_idx]["start"] + 12.0 if min_word_idx < len(words) else 0.0,
            exp_t - exp_dur * 0.55,
        )
        search_max_t = min(total_duration - 10.0, exp_t + exp_dur * 0.55)

        cand_indices = [
            idx for idx in range(min_word_idx, len(words) - 1)
            if search_min_t <= words[idx]["end"] <= search_max_t
        ]
        if not cand_indices:
            cand_indices = [
                idx for idx in range(min_word_idx, len(words) - 1)
                if abs(words[idx]["end"] - exp_t) <= exp_dur * 0.85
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

            start_idx = end_idx + 1
            best_start_sc = opening_cue_score(words, start_idx, start_a)
            best_start_idx = start_idx
            for j in range(start_idx + 1, min(len(words), start_idx + 4)):
                if words[j]["w"] in ("sa", "so"):
                    cand_s_sc = opening_cue_score(words, j, start_a)
                    if cand_s_sc > best_start_sc + 0.12:
                        best_start_sc = cand_s_sc
                        best_start_idx = j

            gap = max(0.0, words[best_start_idx]["start"] - words[end_idx]["end"])
            # Keep silence bonus strictly tiny so it only breaks ties — never
            # steals a cut from "Prime Asset Realty Philippines." to "pesos?".
            gap_bonus = min(gap, 2.0) * 0.15
            drift = abs(words[end_idx]["end"] - exp_t) / max(18.0, exp_dur)
            drift_penalty = 0.50 * (drift ** 2)

            total_sc = brand_sc + (end_sc * 0.9) + (best_start_sc * 1.25) + gap_bonus - drift_penalty
            conf = min(1.0, max(0.0, (min(brand_sc, 3.0) / 3.0) * 0.55 + (min(best_start_sc, 2.0) / 2.0) * 0.45))

            if total_sc > best_score:
                best_score = total_sc
                best_pair = (end_idx, best_start_idx, conf)

        if best_pair is None:
            cut_t = exp_t
            cut_points.append((round(cut_t, 3), round(cut_t, 3), "", "", 0.0, False))
            continue

        e_idx, s_idx, conf = best_pair
        e_idx, s_idx, guard_triggered = apply_outro_leak_guard(words, e_idx, s_idx, start_a)

        e_time = float(words[e_idx]["end"])
        s_time = float(words[s_idx]["start"])

        if wav_path is not None:
            end_cut, start_cut = snap_cut_to_silence_valley(wav_path, e_time, s_time)
        elif s_time > e_time:
            mid = (e_time + s_time) / 2.0
            end_cut = min(mid, e_time + 0.22)
            start_cut = max(mid, s_time - 0.10)
            if end_cut > start_cut:
                end_cut = start_cut = mid
        else:
            end_cut = e_time
            start_cut = s_time

        before_ctx, after_ctx = format_context(words, e_idx, s_idx)
        cut_points.append((round(end_cut, 3), round(start_cut, 3), before_ctx, after_ctx, round(conf, 3), guard_triggered))
        min_word_idx = min(len(words) - 1, s_idx + 15)

    results = []
    for i in range(n):
        start_t = 0.0 if i == 0 else cut_points[i - 1][1]
        end_t = round(total_duration, 3) if i == n - 1 else cut_points[i][0]
        conf = cut_points[i][4] if i < n - 1 else (cut_points[i - 1][4] if i > 0 else 1.0)
        guard = cut_points[i - 1][5] if i > 0 else False
        results.append({
            "id": reels[i]["id"],
            "start": round(max(0.0, start_t), 3),
            "end": round(min(total_duration, max(start_t + 1.0, end_t)), 3),
            "confidence": round(conf, 3),
            "guardTriggered": guard,
            "beforeCut": cut_points[i][2] if i < n - 1 else " ".join(w["raw"] for w in words[-5:]),
            "afterCut": cut_points[i - 1][3] if i > 0 else " ".join(w["raw"] for w in words[:5]),
        })
    return results


def transcribe_words(master_wav: Path) -> tuple[list[dict], float, str, str]:
    from faster_whisper import WhisperModel  # type: ignore

    preferred = os.environ.get("WHISPER_ALIGNER_MODEL", "base").strip() or "base"
    candidates = [preferred] if preferred == "tiny" else [preferred, "tiny"]
    lang_env = os.environ.get("WHISPER_ALIGNER_LANG", "en").strip()
    language = lang_env or None

    last_err: Exception | None = None
    for model_name in candidates:
        try:
            print(f"[Aligner] Loading faster-whisper model='{model_name}' (lang={language or 'auto'}, int8 CPU)...", flush=True)
            model = WhisperModel(model_name, device="cpu", compute_type="int8")
            segments, info = model.transcribe(
                str(master_wav),
                language=language,
                initial_prompt=DEFAULT_INITIAL_PROMPT,
                word_timestamps=True,
                vad_filter=False,
                condition_on_previous_text=False,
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
            if len(words) >= 10 and total_duration > 1.0:
                return words, total_duration, f"faster-whisper-{model_name}", getattr(info, "language", language or "auto")
            last_err = RuntimeError(f"model '{model_name}' returned only {len(words)} words")
        except Exception as exc:
            last_err = exc
            print(f"[Aligner] Model '{model_name}' failed: {exc}", file=sys.stderr, flush=True)

    raise RuntimeError(f"All faster-whisper models failed: {last_err}")


def main() -> int:
    if len(sys.argv) < 4:
        print("Usage: align_reels_audio.py <master_wav> <reels_json> <output_json>", file=sys.stderr)
        return 2

    master_wav = Path(sys.argv[1])
    reels_json = Path(sys.argv[2])
    output_json = Path(sys.argv[3])

    try:
        reels = json.loads(reels_json.read_text(encoding="utf-8"))
        if not reels:
            output_json.write_text(json.dumps({"ok": False, "error": "empty reels"}), encoding="utf-8")
            return 1

        words, total_duration, model_label, detected_lang = transcribe_words(master_wav)
        boundaries = find_boundaries(words, reels, total_duration, wav_path=master_wav)
        payload = {
            "ok": True,
            "method": "whisper",
            "model": model_label,
            "language": detected_lang,
            "wordCount": len(words),
            "totalDuration": round(total_duration, 3),
            "boundaries": boundaries,
        }
        output_json.write_text(json.dumps(payload, indent=2), encoding="utf-8")
        print(f"[Aligner] Aligned {len(boundaries)} Reels across {len(words)} words ({total_duration:.1f}s) using {model_label}.")
        for b in boundaries:
            guard_note = " [OUTRO-GUARD]" if b.get("guardTriggered") else ""
            print(
                f"  - {b['id']}: {b['start']:.2f}s -> {b['end']:.2f}s ({b['end'] - b['start']:.1f}s, conf={b['confidence']:.2f}){guard_note}"
                f"\n      starts: \"{b['afterCut']}...\" | ends: \"...{b['beforeCut']}\""
            )
        return 0
    except Exception as exc:
        err_msg = f"{type(exc).__name__}: {exc}"
        output_json.write_text(
            json.dumps({"ok": False, "method": "whisper-failed", "error": err_msg}, indent=2),
            encoding="utf-8",
        )
        print(f"[Aligner] FATAL: {err_msg}", file=sys.stderr, flush=True)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
