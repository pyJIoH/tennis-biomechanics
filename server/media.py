"""Index ordinary files and normalize phone video without modifying the source."""

import hashlib
import json
import os
import stat
import threading
from fractions import Fraction
from pathlib import Path

import av
import numpy as np
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
VIDEOS = ROOT / "videos"
DATA = ROOT / ".private" / "library"
LOCK = threading.RLock()
SOURCES = {}
EXTENSIONS = {".mov", ".mp4", ".m4v", ".mkv", ".avi", ".webm"}
CLOCK = Fraction(1, 90000)
CELLS = 48


def write(path, obj):
    temp = path.with_suffix(".part")
    temp.write_text(json.dumps(obj, allow_nan=False, separators=(",", ":")))
    temp.replace(path)


def regular_source(path):
    # Refuse directory swaps, symlinks, special files and external hard links.
    directory = os.open(VIDEOS, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        fd = os.open(
            path.name, os.O_RDONLY | os.O_NONBLOCK | os.O_NOFOLLOW, dir_fd=directory
        )
    finally:
        os.close(directory)
    info = os.fstat(fd)
    if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
        os.close(fd)
        raise ValueError("Expected a regular recording")
    return os.fdopen(fd, "rb")


def identity(path):
    with regular_source(path) as source:
        digest = hashlib.file_digest(source, "sha256")
    digest.update(path.name.encode())
    return digest.hexdigest()[:32]


def upright(frame):
    rgb = frame.to_ndarray(format="rgb24")
    return np.ascontiguousarray(np.rot90(rgb, round(frame.rotation / 90)))


def decode(source, suffix):
    # File handle only. Disable playlist and external-reference protocols.
    fmt = {".avi": "avi", ".mkv": "matroska", ".webm": "matroska"}.get(suffix, "mov")
    return av.open(source, format=fmt, options={"protocol_whitelist": "pipe"})


def prepare(path, folder):
    """Use source presentation timestamps, allowing for a nonzero stream start."""
    with regular_source(path) as source, decode(source, path.suffix.lower()) as inp:
        s = inp.streams.video[0]
        s.thread_type = "AUTO"
        times = []
        repeated = []
        samples = []
        last = None
        rate = s.average_rate or Fraction(30, 1)
        n = s.frames or max(1, int((inp.duration or 0) * rate / av.time_base))
        accurate = True
        with av.open(
            str(folder / "play.mp4"), "w", options={"movflags": "faststart"}
        ) as out:
            for i, frame in enumerate(inp.decode(s)):
                if not i:
                    rotation = frame.rotation
                    start = frame.time or 0
                    w, h = frame.width, frame.height
                    if rotation % 180:
                        w, h = h, w
                    scale = min(1, 1920 / max(w, h))
                    enc = out.add_stream("libx264", rate=rate.limit_denominator(1000))
                    enc.width = int(w * scale / 2) * 2
                    enc.height = int(h * scale / 2) * 2
                    enc.time_base = enc.codec_context.time_base = CLOCK
                    enc.pix_fmt = "yuv420p"
                    enc.options = {
                        "crf": "16",
                        "preset": "veryfast",
                        "bf": "0",
                        "g": "12",
                    }
                t = frame.time
                if t is None or (times and t - start <= times[-1]):
                    accurate = False
                    t = (times[-1] + float(1 / rate) if times else 0) + start
                times.append(round(t - start, 7))
                rgb = upright(frame)
                pic = Image.fromarray(rgb)
                small = np.asarray(
                    pic.resize((96, 120), Image.Resampling.BILINEAR).convert("L"),
                    dtype=np.int16,
                )
                if last is not None and np.mean(np.abs(small - last)) < 0.22:
                    repeated.append(i)
                last = small
                if (
                    i >= round(len(samples) * (n - 1) / (CELLS - 1))
                    and len(samples) < CELLS
                ):
                    samples.append(
                        (i, ImageOps.fit(pic, (110, 120), centering=(0.55, 0.55)))
                    )
                if i == int(n * 0.63) or i == 0:
                    ImageOps.fit(pic, (240, 240), centering=(0.55, 0.55)).save(
                        folder / "thumb.jpg", quality=88
                    )
                normal = av.VideoFrame.from_ndarray(rgb, format="rgb24")
                normal.pts = round(times[-1] / CLOCK)
                normal.time_base = CLOCK
                for packet in enc.encode(normal):
                    out.mux(packet)
            if not times:
                raise ValueError("No readable video frames")
            for packet in enc.encode():
                out.mux(packet)
        strip = Image.new("RGB", (110 * len(samples), 120))
        for j, (_, cell) in enumerate(samples):
            strip.paste(cell, (110 * j, 0))
        strip.save(folder / "strip.jpg", quality=88)
        end = times[-1] + (
            float(frame.duration * frame.time_base)
            if frame.duration
            else float(1 / rate)
        )
        vfr = len(times) > 2 and np.ptp(np.diff(times)) > 0.001
        info = dict(
            width=w,
            height=h,
            fps=round(float(rate), 3),
            codec=s.codec_context.name,
            rotation=rotation,
            times=times,
            duration=round(end, 6),
            vfr=bool(vfr),
            repeated=repeated,
            accurate=accurate,
            samples=[k for k, _ in samples],
        )
        write(folder / "meta.json", info)
        return info


def scan():
    with LOCK:
        VIDEOS.mkdir(exist_ok=True)
        if VIDEOS.is_symlink():
            raise ValueError("Use a regular videos directory")
        available = {}
        results = []
        for path in sorted(VIDEOS.iterdir(), key=lambda p: p.name.casefold()):
            if (
                path.suffix.lower() not in EXTENSIONS
                or path.name.startswith(".")
                or path.is_symlink()
                or not path.is_file()
                or path.stat().st_nlink != 1
            ):
                continue
            try:
                key = identity(path)
                folder = DATA / key
                folder.mkdir(parents=True, exist_ok=True)
                meta = folder / "meta.json"
                info = (
                    json.loads(meta.read_text())
                    if meta.exists()
                    else prepare(path, folder)
                )
                available[key] = path
                results.append(dict(name=path.name, id=key, **info))
            except (ValueError, IndexError, OSError, av.FFmpegError):
                results.append(
                    dict(
                        name=path.name,
                        error="Cannot decode. Convert locally to H.264 MP4 and refresh.",
                    )
                )
        SOURCES.clear()
        SOURCES.update(available)
        return results
