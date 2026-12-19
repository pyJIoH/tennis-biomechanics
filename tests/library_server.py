"""Disposable library for the end-to-end tests. Never writes into ./videos/."""

import sys
from pathlib import Path
import av
import numpy as np
from PIL import Image, ImageDraw
import uvicorn

from server import media
from server.app import app, PORT
from tests.test_server import sample


def flight_sample(path):
    """Two ticks 400 px apart represent 2 m. Ball advances 60 px per frame."""
    with av.open(str(path), "w") as out:
        stream = out.add_stream("libx264", rate=120)
        stream.width, stream.height = 960, 540
        stream.options = {"bf": "0"}
        for i in range(13):
            image = Image.new("RGB", (960, 540), "#283339")
            draw = ImageDraw.Draw(image)
            for x in (200, 600):
                draw.line((x, 363, x, 397), "white", 6)
            x = 100 + i * 60
            draw.ellipse((x - 17, 223, x + 17, 257), fill="yellow")
            fr = av.VideoFrame.from_ndarray(np.asarray(image), format="rgb24")
            for packet in stream.encode(fr):
                out.mux(packet)
        for packet in stream.encode():
            out.mux(packet)


if __name__ == "__main__":
    base = Path(sys.argv[1])
    media.VIDEOS = base / "videos"
    media.DATA = base / "derived"
    sample(base / "sample.mp4")
    if "--flight" in sys.argv:
        media.VIDEOS.mkdir()
        flight_sample(media.VIDEOS / "synthetic-flight.mp4")
    uvicorn.run(app, host="127.0.0.1", port=PORT, log_level="error")
