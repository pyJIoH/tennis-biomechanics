"""Independent pose, toss candidate and user-seeded object tracking."""

import math
import os
from contextlib import contextmanager

from . import media

os.environ.setdefault("MPLCONFIGDIR", str(media.ROOT / ".private" / "mpl"))
import cv2
import numpy as np

BODY = (0, 7, 8, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32)


@contextmanager
def pose_model():
    import mediapipe as mp
    from mediapipe.tasks.python import vision

    base = mp.tasks.BaseOptions(
        model_asset_path=str(media.ROOT / ".models" / "pose_landmarker_full.task"),
        delegate=mp.tasks.BaseOptions.Delegate.CPU,
    )
    options = vision.PoseLandmarkerOptions(
        base_options=base,
        min_pose_detection_confidence=0.35,
        min_pose_presence_confidence=0.42,
    )
    with vision.PoseLandmarker.create_from_options(options) as model:

        def pose(crop, x, y):
            result = model.detect(
                mp.Image(image_format=mp.ImageFormat.SRGB, data=crop.copy())
            )
            if not result.pose_landmarks:
                return {}
            h, w = crop.shape[:2]
            return {
                str(k): [
                    round(x + p.x * w, 1),
                    round(y + p.y * h, 1),
                    round(min(p.visibility, p.presence), 3),
                ]
                for k, p in enumerate(result.pose_landmarks[0])
                if k in BODY and 0 < p.x < 1 and 0 < p.y < 1
            }

        yield pose


def candidates(rgb, gray):
    """Small round shapes against bright sky or optically yellow against court."""
    h, w = gray.shape
    scale = min(1.0, 1080 / max(1, w))
    thumb = cv2.resize(rgb[: int(0.78 * h)], None, fx=scale, fy=scale)
    hsv = cv2.cvtColor(thumb, cv2.COLOR_RGB2HSV)
    yellow = cv2.inRange(hsv, (22, 95, 123), (48, 255, 255))
    dark = cv2.inRange(hsv, (0, 0, 0), (180, 255, 142))
    found = []
    for mask in (dark, yellow):
        for contour in cv2.findContours(mask, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)[
            0
        ]:
            x, y, a, b = cv2.boundingRect(contour)
            if not (
                4 <= a <= 0.04 * w * scale and 0.73 <= a / b <= 1.35 and x > a and y > b
            ):
                continue
            if cv2.contourArea(contour) < 0.5 * a * b:
                continue
            if mask is dark and dark[y - b : y + 2 * b, x - a : x + 2 * a].mean() > 42:
                continue
            found.append(((x + a / 2) / scale, (y + b / 2) / scale, a / scale))
    return found[:45]


def toss_track(detections, width, height):
    """Keep only the strongest continuous rising and falling arc. Reject static clutter."""
    live, done = [], []
    for i, cand in detections:
        unused = list(cand)
        for track in live[:]:
            j, x, y, d = track[-1]
            if i - j > 4:
                done.append(track)
                live.remove(track)
                continue
            if unused:
                a, b, r = min(
                    unused,
                    key=lambda p: (
                        (p[0] - x) ** 2 + (p[1] - y) ** 2 + 4 * (p[2] - d) ** 2
                    ),
                )
                if (
                    abs(a - x) <= max(2 * d, 0.022 * width)
                    and abs(b - y) <= 0.055 * height
                    and 0.64 <= r / d <= 1.55
                ):
                    track.append((i, a, b, r))
                    unused.remove((a, b, r))
        live.extend([[(i, *pt)] for pt in unused])
    best, score = [], 0
    for track in live + done:
        if len(track) < 6:
            continue
        ys = np.array([v[2] for v in track])
        rise, fall = ys[0] - ys.min(), ys[-1] - ys.min()
        if min(rise, fall) < 0.035 * height or np.abs(np.diff(ys)).sum() > 1.5 * (
            rise + fall
        ):
            continue
        if rise + fall > score:
            best, score = track, rise + fall
    return {i: [round(x, 1), round(y, 1), 0.8] for i, x, y, d in best}


def frames(path, start, end):
    with (
        media.regular_source(path) as source,
        media.decode(source, path.suffix.lower()) as inp,
    ):
        inp.streams.video[0].thread_type = "AUTO"
        for i, f in enumerate(inp.decode(video=0)):
            if i > end:
                break
            if i >= start:
                yield i, media.upright(f)


def track(path, start, end, region=None):
    detections, body, blur = [], {}, []
    previous = None
    with pose_model() as pose:
        for i, rgb in frames(path, start, end):
            h, w = rgb.shape[:2]
            x, y, a, b = region or [0, 0, w, h]
            crop = rgb[y : y + b, x : x + a]
            gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
            detections.append((i, candidates(rgb, gray)))
            tiny = cv2.resize(
                gray[y : y + b, x : x + a], (128, 160), interpolation=cv2.INTER_AREA
            )
            if previous is None or cv2.absdiff(tiny, previous).mean() > 0.29:
                previous = tiny
                pts = pose(crop, x, y)
                patch = cv2.resize(
                    gray[y : y + b, x : x + a], (360, 420), interpolation=cv2.INTER_AREA
                )
                sharpness = cv2.Laplacian(patch, cv2.CV_32F).var()
            if sharpness < 32:
                blur.append(i)
            body[i] = dict(pts)
    if not body:
        raise ValueError("Empty segment")
    for i, pt in toss_track(detections, w, h).items():
        body[i]["ball"] = pt
    return dict(points=body, blur=blur)


def racket_center(gray, x, y, scale, previous_diameter=None):
    """Fit the rim itself. Features inside the string bed may belong to the background."""
    h, w = gray.shape
    left, top = max(round(x - 3 * scale), 0), max(round(y - 3 * scale), 0)
    crop = gray[top : min(h, round(y + 3 * scale)), left : min(w, round(x + 3 * scale))]
    if not crop.size:
        return None
    masks = [cv2.Canny(crop, 40, 100)]
    masks.extend((crop < z).astype("uint8") for z in (45, 65, 90, 120, 150, 180))
    matches = []
    for mask in masks:
        for contour in cv2.findContours(mask, cv2.RETR_LIST, cv2.CHAIN_APPROX_NONE)[0]:
            if not max(5, 2 * scale) < len(contour) < 11 * scale:
                continue
            (a, b), (minor, major), angle = cv2.fitEllipse(contour)
            distance = math.hypot(a + left - x, b + top - y) / scale
            if not (0.7 * scale < major < 3 * scale and 0.16 * major < minor <= major):
                continue
            if previous_diameter is None:
                if distance > 0.42:
                    continue
            elif distance > 1.25 or not 0.72 < major / previous_diameter < 1.4:
                continue
            # Measure boundary coverage around a unit circle in the ellipse's coordinates.
            theta = math.radians(angle)
            co, si = math.cos(theta), math.sin(theta)
            rotated = (contour[:, 0, :] - [a, b]) @ np.array([[co, -si], [si, co]])
            unit = rotated / [minor / 2, major / 2]
            error = np.abs(np.linalg.norm(unit, axis=1) - 1)
            boundary = unit[error < 0.10]
            bins = np.arctan2(boundary[:, 1], boundary[:, 0]) * 10
            coverage = len(np.unique(np.round(bins))) / 63
            if coverage < 0.88 or np.mean(error) > 0.085:
                continue
            score = np.mean(error) + 0.1 * (1 - coverage) + 0.04 * distance
            matches.append((score, a + left, b + top, major))
    return min(matches)[1:] if matches else None


def follow(path, name, start, end, x, y):
    """Follow a marked rim, or use forward/backward checked optical flow for a ball."""
    diameter = None
    points = {}
    prev = None
    for i, rgb in frames(path, start, end):
        gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
        h, w = gray.shape
        r = max(8, round(min(w, h) * (0.044 if name == "racket" else 0.011)))
        if name == "racket":
            rim = racket_center(gray, x, y, r, diameter)
            if not rim:
                break
            x, y, diameter = rim
            if i > start:
                points[i] = [round(x, 1), round(y, 1), 0.75]
            continue
        if prev is None:
            mask = np.zeros_like(gray)
            cv2.circle(mask, (round(x), round(y)), r, 255, -1)
            features = cv2.goodFeaturesToTrack(gray, 35, 0.01, 3, mask=mask)
            if features is None:
                break
        else:
            flow = dict(winSize=(25, 25), maxLevel=3)
            moved, ok, error = cv2.calcOpticalFlowPyrLK(
                prev, gray, features, None, **flow
            )
            back, valid, _ = cv2.calcOpticalFlowPyrLK(gray, prev, moved, None, **flow)
            keep = (
                ((ok * valid).ravel() > 0)
                & (error.ravel() < 23)
                & (np.linalg.norm(back - features, axis=2).ravel() < 1.25)
            )
            if not keep.any():
                break
            delta = (moved - features)[keep, 0]
            shift = np.median(delta, axis=0)
            if np.median(np.linalg.norm(delta - shift, axis=1)) > r * 0.4:
                break
            x, y = float(x + shift[0]), float(y + shift[1])
            if not (0 < x < w and 0 < y < h):
                break
            points[i] = [round(x, 1), round(y, 1), 0.7]
            features = moved[keep]
        prev = gray
    return points
