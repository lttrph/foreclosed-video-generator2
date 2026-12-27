import json
import os
import re
import subprocess
import sys
from pathlib import Path
from typing import List, Dict, Any, Tuple


def normalize_token(word: str) -> str:
    return re.sub(r"[^a-z0-9]", "", word.lower())


def get_audio_duration(audio_path: str) -> float:
    res = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            audio_path,
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    dur = float(res.stdout.strip())
    if dur <= 0:
        raise ValueError("Audio duration must be positive.")
    return dur


def detect_silence_gaps(audio_path: str, min_duration: float = 0.42, noise_db: str = "-32dB") -> List[Tuple[float, float]]:
    res = subprocess.run(
        [
            "ffmpeg",
            "-i",
            audio_path,
            "-af",
            f"silencedetect=noise={noise_db}:d={min_duration}",
            "-f",
            "null",
            "-",
        ],
        capture_output=True,
        text=True,
    )
    output = res.stderr or ""
    starts = [float(x) for x in re.findall(r"silence_start:\s*([0-9.]+)", output)]
    ends = [float(x) for x in re.findall(r"silence_end:\s*([0-9.]+)", output)]
    gaps: List[Tuple[float, float]] = []
    for s, e in zip(starts, ends):
        if e > s:
            gaps.append((s, e))
    return gaps


def proportional_boundaries(segments: List[Dict[str, Any]], total_duration: float) -> List[float]:
    weights = [max(4, int(seg.get("wordCount") or len(seg.get("text", "").split()))) for seg in segments]
    total_w = float(sum(weights))
    bounds = [0.0]
    acc = 0.0
    for w in weights[:-1]:
        acc += (w / total_w) * total_duration
        bounds.append(acc)
    bounds.append(total_duration)
    return bounds


def align_with_silencedetect(
    segments: List[Dict[str, Any]],
    audio_path: str,
    total_duration: float,
) -> Tuple[List[float], str]:
    n = len(segments)
    expected = proportional_boundaries(segments, total_duration)
    gaps = detect_silence_gaps(audio_path, min_duration=0.40, noise_db="-32dB")
    if len(gaps) < max(3, n // 3):
        return expected, "proportional-fallback"

    # For each internal boundary, snap to nearest detected silence midpoint within a safe window.
    bounds = [0.0]
    prev_t = 0.0
    mids = [(s + e) / 2.0 for s, e in gaps]
    for i in range(1, n):
        target = expected[i]
        avg_seg = total_duration / max(1, n)
        window = min(10.0, avg_seg * 0.45)
        candidates = [m for m in mids if m > prev_t + 2.5 and abs(m - target) <= window]
        if candidates:
            chosen = min(candidates, key=lambda m: abs(m - target))
        else:
            chosen = max(prev_t + 2.5, min(total_duration - 2.0, target))
        bounds.append(chosen)
        prev_t = chosen
    bounds.append(total_duration)
    return bounds, "ffmpeg-silencedetect"


def align_with_faster_whisper(
    segments: List[Dict[str, Any]],
    audio_path: str,
    total_duration: float,
) -> Tuple[List[float], str, int]:
    from faster_whisper import WhisperModel  # type: ignore

    model_name = os.environ.get("WHISPER_MODEL", "base")
    print(f"[Align] Loading faster-whisper model '{model_name}' on CPU (int8)...")
    model = WhisperModel(model_name, device="cpu", compute_type="int8")

    # Auto-detect language so Taglish (Filipino + English) is transcribed naturally.
    tr_segments, info = model.transcribe(
        audio_path,
        word_timestamps=True,
        vad_filter=True,
        beam_size=1,
    )
    print(f"[Align] Detected language: {info.language} (prob {info.language_probability:.2f})")

    words: List[Dict[str, Any]] = []
    for s in tr_segments:
        if s.words:
            for w in s.words:
                tok = normalize_token(w.word)
                if tok:
                    words.append({"tok": tok, "start": float(w.start), "end": float(w.end)})

    print(f"[Align] Extracted {len(words)} timestamped words.")
    if len(words) < 30:
        raise RuntimeError("Too few transcribed words from Whisper; falling back.")

    expected = proportional_boundaries(segments, total_duration)
    n = len(segments)
    bounds: List[float] = [0.0]
    matched_count = 0
    cursor_idx = 0

    for i in range(1, n):
        seg = segments[i]
        seg_text_tokens = [normalize_token(t) for t in seg.get("text", "").split()[:10]]
        seg_text_tokens = [t for t in seg_text_tokens if len(t) >= 3]
        keywords = [normalize_token(k) for k in seg.get("keywords", [])]
        keywords = [k for k in keywords if len(k) >= 3]

        target_t = expected[i]
        avg_seg = total_duration / max(1, n)
        min_t = max(bounds[-1] + 2.5, target_t - max(12.0, avg_seg * 1.15))
        max_t = min(total_duration - 2.0, target_t + max(12.0, avg_seg * 1.15))

        best_score = 0.0
        best_start: float | None = None
        best_idx: int | None = None

        # Search window of words starting from monotonic cursor.
        for j in range(cursor_idx, len(words)):
            wt = words[j]["start"]
            if wt < min_t:
                continue
            if wt > max_t:
                break

            window_toks = [words[k]["tok"] for k in range(j, min(len(words), j + 16))]
            window_set = set(window_toks)

            # Weight distinctive opening tokens and city/source keywords strongly.
            opening_hits = sum(1 for t in seg_text_tokens[:5] if t in window_set)
            keyword_hits = sum(1 for k in keywords if k in window_set)
            # Small proximity preference toward expected boundary.
            dist_penalty = abs(wt - target_t) / max(8.0, avg_seg * 1.4)
            score = opening_hits * 1.4 + keyword_hits * 2.1 - dist_penalty * 0.6

            if score > best_score:
                best_score = score
                best_start = wt
                best_idx = j

        if best_start is not None and best_score >= 2.2:
            # Start 0.18s slightly ahead of the matched word for smooth visual lead-in.
            snapped = max(bounds[-1] + 2.0, best_start - 0.18)
            bounds.append(snapped)
            matched_count += 1
            if best_idx is not None:
                cursor_idx = max(cursor_idx, best_idx + 1)
        else:
            bounds.append(max(bounds[-1] + 2.0, min(total_duration - 2.0, target_t)))

    bounds.append(total_duration)
    return bounds, "faster-whisper", matched_count


def main() -> None:
    if len(sys.argv) < 4:
        print("Usage: align_voiceover.py <audio_path> <segments_json> <output_json>", file=sys.stderr)
        sys.exit(1)

    audio_path = sys.argv[1]
    segments_json = sys.argv[2]
    output_json = sys.argv[3]
    fps = int(os.environ.get("VIDEO_FPS", "24"))

    with open(segments_json, "r", encoding="utf-8") as f:
        manifest = json.load(f)
    segments: List[Dict[str, Any]] = manifest["segments"]

    total_duration = get_audio_duration(audio_path)
    total_frames = max(len(segments) * 48, round(total_duration * fps))
    print(f"[Align] Master audio duration: {total_duration:.2f}s ({total_frames} frames @ {fps}fps)")

    method = "proportional-fallback"
    matched_count = 0
    bounds: List[float]

    try:
        bounds, method, matched_count = align_with_faster_whisper(segments, audio_path, total_duration)
        if matched_count < max(2, len(segments) // 4):
            print(
                f"[Align] Only {matched_count}/{len(segments) - 1} boundaries matched via Whisper; trying silencedetect.",
            )
            bounds, method = align_with_silencedetect(segments, audio_path, total_duration)
    except Exception as exc:
        print(f"[Align] Whisper unavailable or failed ({exc}); falling back to FFmpeg silencedetect.")
        bounds, method = align_with_silencedetect(segments, audio_path, total_duration)

    # Convert continuous seconds into exact integer frames whose sum equals total_frames with zero drift.
    frame_bounds = [0]
    for b in bounds[1:-1]:
        f_idx = max(frame_bounds[-1] + 24, min(total_frames - 24, round(b * fps)))
        frame_bounds.append(f_idx)
    frame_bounds.append(total_frames)

    aligned_segments: List[Dict[str, Any]] = []
    for i, seg in enumerate(segments):
        start_f = frame_bounds[i]
        end_f = frame_bounds[i + 1]
        dur_f = max(24, end_f - start_f)
        aligned_segments.append(
            {
                "kind": seg["kind"],
                "id": seg["id"],
                "index": seg["index"],
                "city": seg.get("city"),
                "startSeconds": round(start_f / fps, 2),
                "endSeconds": round(end_f / fps, 2),
                "durationSeconds": round(dur_f / fps, 2),
                "startFrame": start_f,
                "durationInFrames": dur_f,
            }
        )

    out = {
        "mode": "master",
        "audioPath": "audio/voiceover-master.mp3",
        "fps": fps,
        "alignmentMethod": method,
        "matchedBoundaries": matched_count,
        "totalSegments": len(segments),
        "totalDurationSeconds": round(total_duration, 2),
        "totalDurationFrames": total_frames,
        "introDurationFrames": aligned_segments[0]["durationInFrames"],
        "outroDurationFrames": aligned_segments[-1]["durationInFrames"],
        "segments": aligned_segments,
    }

    Path(output_json).parent.mkdir(parents=True, exist_ok=True)
    with open(output_json, "w", encoding="utf-8") as f:
        json.dump(out, f, indent=2)

    print(
        f"[Align] Done via {method} ({matched_count} matched). Intro={out['introDurationFrames']}f, Outro={out['outroDurationFrames']}f, Total={total_frames}f ({total_duration / 60:.2f} mins).",
    )


if __name__ == "__main__":
    main()
