import hashlib
from fractions import Fraction

import av
import numpy as np
import pytest
from fastapi.testclient import TestClient

from server import media
from server.app import app, PORT

HEADERS = {"X-Tennis": "local"}


def sample(path, rotate=False):
    with av.open(str(path), "w") as output:
        stream = output.add_stream("libx264", rate=30)
        stream.width = 160
        stream.height = 96
        stream.time_base = stream.codec_context.time_base = Fraction(1, 90000)
        stream.options = {"bf": "0"}
        if rotate:
            stream.set_display_rotation(90)
        for j, pts in enumerate([100, 3100, 6100, 12100, 15100, 21100]):
            arr = np.zeros((96, 160, 3), np.uint8)
            arr[10:30, 10 + j * 5 : 30 + j * 5, 0] = 255
            fr = av.VideoFrame.from_ndarray(arr, format="rgb24")
            fr.pts = pts
            fr.time_base = Fraction(1, 90000)
            for packet in stream.encode(fr):
                output.mux(packet)
        for packet in stream.encode():
            output.mux(packet)


@pytest.fixture()
def service(tmp_path, monkeypatch):
    monkeypatch.setattr(media, "VIDEOS", tmp_path / "videos")
    monkeypatch.setattr(media, "DATA", tmp_path / "private")
    monkeypatch.setattr(media, "SOURCES", {})
    with TestClient(app, base_url=f"http://127.0.0.1:{PORT}") as client:
        yield client


def refresh(client):
    r = client.post("/api/refresh", headers=HEADERS)
    assert r.status_code == 200
    return r.json()


def test_library_lifecycle_and_access(service, tmp_path):
    assert service.get("/api/library").json() == []
    first = media.VIDEOS / "First sample.MOV"
    sample(first)
    before = hashlib.sha256(first.read_bytes()).digest()
    assert service.get("/api/library").json() == []
    (a,) = refresh(service)
    assert a["name"] == first.name and a["vfr"] and a["accurate"]
    assert a["times"] == pytest.approx(
        [0, 1 / 30, 2 / 30, 4 / 30, 5 / 30, 7 / 30], abs=0.00003
    )
    key = a["id"]
    with av.open(str(media.DATA / key / "play.mp4")) as proxy:
        assert [f.time for f in proxy.decode(video=0)] == pytest.approx(
            a["times"], abs=0.00003
        )
    path = "/api/media/" + key + "/"
    assert (
        service.get(path + "play.mp4", headers={"Range": "bytes=0-8"}).status_code
        == 206
    )
    assert service.get(path + "thumb.jpg").content.startswith(b"\xff\xd8")
    assert service.get(path + "strip.jpg").status_code == 200
    sample(tmp_path / "outside.mp4")
    (media.VIDEOS / "escape.mp4").symlink_to(tmp_path / "outside.mp4")
    assert len(refresh(service)) == 1
    second = media.VIDEOS / "second.mp4"
    sample(second, True)
    a, b = refresh(service)
    assert (b["width"], b["height"]) == (96, 160)
    with av.open(str(media.DATA / b["id"] / "play.mp4")) as proxy:
        decoded = next(proxy.decode(video=0)).to_ndarray(format="rgb24")
        assert decoded.shape == (160, 96, 3)
        assert decoded[135, 20, 0] > 180
    assert service.get(path + "meta.json").status_code == 404
    assert service.get("/api/media/bad/play.mp4").status_code == 404
    assert service.get("/videos/First%20sample.MOV").status_code == 404
    assert (
        service.get("/api/library", headers={"Host": "example.net"}).status_code == 403
    )
    assert (
        service.get(
            "/api/library", headers={"Origin": "https://example.net"}
        ).status_code
        == 403
    )
    assert service.post("/api/refresh").status_code == 403
    base = "/api/sessions/"
    payload = dict(
        clip=key,
        id="x",
        name="test",
        player="Me",
        movement="Volley",
        markers={},
        edits={},
        points={},
        start=0,
        end=5,
    )
    for name in ("x", "y"):
        assert service.put(
            base + key, json={**payload, "id": name}, headers=HEADERS
        ).is_success
    assert len(service.get(base + key).json()) == 2
    assert service.get(base + b["id"]).json() == []
    assert service.put(base + b["id"], json=payload, headers=HEADERS).status_code == 409
    assert (
        service.put(base + key, json={**payload, "end": 6}, headers=HEADERS).status_code
        == 422
    )
    assert service.delete(base + key + "/x", headers=HEADERS).is_success
    assert [s["id"] for s in service.get(base + key).json()] == ["y"]
    assert hashlib.sha256(first.read_bytes()).digest() == before
    second.unlink()
    assert len(refresh(service)) == 1
    assert service.get("/api/media/" + b["id"] + "/play.mp4").status_code == 404


def test_decode_failure_isolated(service):
    (media.VIDEOS / "broken.mp4").write_bytes(b"invalid")
    sample(media.VIDEOS / "valid.MOV")
    bad, good = refresh(service)
    assert bad["error"] and "id" in good


def test_independent_tracks():
    from server.vision import toss_track

    det = [(i, [(100, 100, 10), (60, 200 + (5 - i) ** 2 * 4, 9)]) for i in range(11)]
    result = toss_track(det, 600, 800)
    assert len(result) == 11 and result[5][0:2] == [60, 200]
    assert not toss_track([(n, [(100, 100, 9)]) for n in range(12)], 600, 800)


def test_racket_center_follows_rim_and_stops_when_obscured():
    from server.vision import racket_center, cv2

    def image(x, y):
        a = np.full((300, 320), 210, dtype=np.uint8)
        cv2.ellipse(a, (x, y), (29, 45), 15, 0, 360, 10, 3)
        return a

    x, y, major = racket_center(image(100, 120), 102, 125, 47)
    assert (x, y) == pytest.approx((100, 120), abs=1)
    x, y, _ = racket_center(image(126, 114), x, y, 47, major)
    assert (x, y) == pytest.approx((126, 114), abs=1)
    assert (
        racket_center(np.full((300, 320), 210, dtype=np.uint8), x, y, 47, major) is None
    )
