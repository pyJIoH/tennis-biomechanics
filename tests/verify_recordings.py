"""Optional read-only check of timestamp and image registration against this library.
Run with .venv/bin/python -m tests.verify_recordings after startup.
"""

import json

import av
import numpy as np

from server import media


def verify(path):
    folder = media.DATA / media.identity(path)
    if not (folder / "sessions.json").exists():
        return
    sessions = json.loads((folder / "sessions.json").read_text())
    times = json.loads((folder / "meta.json").read_text())["times"]
    markers = {i for s in sessions for i in s["markers"].values()}
    errors = []
    count = 0
    with (
        media.regular_source(path) as f,
        media.decode(f, path.suffix.lower()) as c,
        av.open(str(folder / "play.mp4")) as proxy,
    ):
        for i, (src, play) in enumerate(
            zip(c.decode(video=0), proxy.decode(video=0), strict=True)
        ):
            if not i:
                origin = src.time
            assert abs(src.time - origin - play.time) < 1 / 9000
            assert abs(src.time - origin - times[i]) < 1 / 9000
            count += 1
            if i in markers:
                rgb = media.upright(src)
                ref = play.to_ndarray(format="rgb24")
                if rgb.shape == ref.shape:
                    errors.append(
                        round(float(np.mean(np.abs(rgb.astype(float) - ref))), 2)
                    )
    assert count == len(times)
    print(
        path.name,
        "· timestamps checked",
        count,
        "· marker mean absolute RGB errors (0–255)",
        errors,
    )


if __name__ == "__main__":
    for path in media.VIDEOS.iterdir():
        if (
            path.is_file()
            and not path.is_symlink()
            and path.suffix.lower() in media.EXTENSIONS
        ):
            verify(path)
