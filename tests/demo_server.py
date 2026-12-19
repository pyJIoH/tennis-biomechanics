"""Serve an isolated, illustrated fixture for browser tests and README screenshots.

Every position below is invented. Nothing is derived from a person's recording.
The videos and sessions exist only in a temporary directory.
"""

from math import cos, pi, sin
from pathlib import Path
from tempfile import TemporaryDirectory

import av
import numpy as np
import uvicorn
from PIL import Image, ImageDraw

from server import media
from server.app import PORT, app

# Head, toss shoulder/elbow/wrist, hitting shoulder/elbow/wrist, hips,
# knees, ankles and the center of the strings. Coordinates are in an 800 px square.
KEYS = [0, 11, 13, 15, 12, 14, 16, 23, 24, 25, 26, 27, 28, "racket"]
POSES = {
    0: [
        (422, 314),
        (439, 367),
        (477, 423),
        (511, 464),
        (380, 366),
        (403, 431),
        (472, 461),
        (427, 495),
        (378, 495),
        (448, 575),
        (362, 569),
        (445, 657),
        (317, 657),
        (565, 487),
    ],
    8: [
        (417, 333),
        (448, 379),
        (471, 442),
        (499, 484),
        (382, 389),
        (355, 448),
        (385, 507),
        (420, 502),
        (370, 502),
        (451, 576),
        (365, 580),
        (445, 657),
        (318, 657),
        (435, 614),
    ],
    15: [
        (403, 292),
        (444, 341),
        (503, 355),
        (557, 327),
        (365, 361),
        (326, 412),
        (294, 466),
        (429, 481),
        (378, 483),
        (468, 566),
        (353, 568),
        (445, 657),
        (325, 655),
        (247, 569),
    ],
    22: [
        (381, 301),
        (426, 345),
        (478, 302),
        (520, 246),
        (352, 370),
        (293, 395),
        (233, 384),
        (423, 487),
        (373, 498),
        (469, 562),
        (360, 583),
        (445, 657),
        (320, 653),
        (120, 378),
    ],
    30: [
        (373, 314),
        (414, 346),
        (449, 280),
        (476, 216),
        (339, 384),
        (272, 404),
        (258, 334),
        (435, 500),
        (379, 509),
        (494, 566),
        (402, 592),
        (445, 657),
        (340, 646),
        (223, 211),
    ],
    36: [
        (385, 297),
        (422, 329),
        (462, 275),
        (495, 219),
        (350, 367),
        (297, 363),
        (311, 297),
        (441, 482),
        (387, 488),
        (481, 562),
        (400, 576),
        (445, 657),
        (348, 643),
        (241, 197),
    ],
    41: [
        (405, 284),
        (435, 334),
        (478, 358),
        (511, 320),
        (368, 349),
        (314, 300),
        (380, 281),
        (449, 458),
        (397, 464),
        (467, 553),
        (397, 557),
        (445, 649),
        (357, 641),
        (307, 382),
    ],
    45: [
        (429, 270),
        (468, 334),
        (487, 394),
        (442, 385),
        (402, 315),
        (411, 251),
        (413, 185),
        (456, 447),
        (416, 446),
        (461, 545),
        (404, 546),
        (454, 641),
        (373, 632),
        (307, 125),
    ],
    48: [
        (467, 256),
        (503, 327),
        (512, 390),
        (470, 368),
        (439, 297),
        (484, 240),
        (507, 173),
        (471, 433),
        (425, 437),
        (478, 528),
        (407, 534),
        (471, 624),
        (370, 611),
        (538, 65),
    ],
    51: [
        (495, 281),
        (523, 341),
        (522, 401),
        (463, 412),
        (455, 309),
        (518, 281),
        (579, 280),
        (488, 448),
        (449, 449),
        (504, 541),
        (413, 537),
        (489, 626),
        (355, 599),
        (686, 342),
    ],
    56: [
        (541, 326),
        (557, 381),
        (549, 441),
        (502, 454),
        (494, 351),
        (532, 416),
        (514, 473),
        (503, 478),
        (452, 482),
        (527, 566),
        (391, 541),
        (501, 652),
        (317, 513),
        (468, 584),
    ],
    63: [
        (543, 337),
        (562, 388),
        (604, 437),
        (633, 482),
        (505, 367),
        (477, 423),
        (435, 459),
        (511, 500),
        (465, 496),
        (528, 570),
        (405, 561),
        (505, 656),
        (334, 573),
        (326, 484),
    ],
    72: [
        (536, 315),
        (556, 371),
        (585, 429),
        (602, 476),
        (493, 365),
        (479, 427),
        (504, 484),
        (535, 493),
        (489, 494),
        (563, 578),
        (481, 579),
        (544, 656),
        (436, 657),
        (526, 592),
    ],
}


def pose(step):
    left = max(k for k in POSES if k <= step)
    right = min(k for k in POSES if k >= step)
    fraction = (step - left) / max(1, right - left)
    coords = np.array(POSES[left]) * (1 - fraction) + np.array(POSES[right]) * fraction
    row = dict(zip(KEYS, coords.round().astype(int).tolist()))
    if 15 <= step <= 48:
        t = (step - 15) / 33
        row["ball"] = [round(561 - 23 * t), round(315 - 690 * t + 440 * t * t)]
    return row


def court():
    image = Image.new("RGB", (800, 800))
    d = ImageDraw.Draw(image)
    for y in range(400):
        d.line((0, y, 800, y), (118 + y // 4, 188 + y // 9, 225 + y // 18))
    d.ellipse((561, 113, 652, 204), "#ffefc4")
    d.polygon(
        [
            (0, 230),
            (139, 147),
            (287, 260),
            (401, 213),
            (569, 322),
            (800, 178),
            (800, 480),
            (0, 480),
        ],
        "#77aabb",
    )
    d.polygon(
        [
            (0, 311),
            (242, 208),
            (395, 335),
            (527, 268),
            (615, 305),
            (800, 236),
            (800, 460),
            (0, 460),
        ],
        "#487c8a",
    )
    for x in range(-30, 850, 38):
        d.ellipse((x, 320 + int(12 * sin(x)), x + 82, 425), "#17535a")
    d.rectangle((0, 362, 800, 533), "#103e45")
    for x in range(30, 801, 184):
        d.line((x, 290, x, 535), "#223f48", 5)
        d.line((x + 3, 290, x + 3, 535), "#81a3a5", 1)
    for y in (295, 359, 508):
        d.line((0, y, 800, y), "#3b686d", 4)
    d.rectangle((0, 530, 800, 800), "#3a9190")
    d.polygon([(51, 530), (800, 530), (800, 731), (-80, 680)], "#3976aa")
    for a, b in [
        ((50, 531), (-31, 678)),
        ((0, 558), (800, 582)),
        ((0, 676), (800, 730)),
        ((634, 574), (688, 533)),
    ]:
        d.line([a, b], "#caeced", 4)
    d.polygon([(0, 800), (800, 729), (800, 800)], "#338180")
    return image


def draw_player(background, row):
    image = background.copy()
    d = ImageDraw.Draw(image)
    skin, shirt, shorts, shoe = "#b86c48", "#ee6745", "#16243a", "#f4f3e6"

    def disk(p, r, color):
        x, y = p
        d.ellipse((x - r, y - r, x + r, y + r), color)

    def rod(a, b, width, color):
        d.line([tuple(a), tuple(b)], color, width)
        for p in [a, b]:
            disk(p, width // 2, color)

    def mix(a, b, t):
        return [round(u + (v - u) * t) for u, v in zip(a, b)]

    d.ellipse((154, 656, 516, 681), "#21557c")
    for k in [1, 0]:
        a, b, c = (row[j + k] for j in (23, 25, 27))
        rod(a, b, 38, skin)
        rod(b, c, 27, skin)
        rod(mix(b, c, 0.58), c, 29, shoe)
        rod(mix(b, c, 0.65), mix(b, c, 0.72), 30, shorts)
        x, y = c
        rod((x - 6, y + 5), (x + 38, y + 10), 19, shorts)
        rod((x - 6, y + 2), (x + 36, y + 6), 18, shoe)
        rod((x, y), (x + 17, y + 6), 9, "#ff8056")
        rod(a, mix(a, b, 0.54), 54, shorts)
    rod(row[23], row[24], 55, shorts)
    rod(row[0], mix(row[11], row[12], 0.5), 34, skin)
    chest = [row[11], row[12], row[24], row[23]]
    d.polygon(list(map(tuple, chest)), shirt)
    for a, b in zip(chest, chest[1:] + chest[:1]):
        rod(a, b, 34, shirt)
    rod(row[12], row[24], 25, "#c54a39")
    for k in [0, 1]:
        a, b, c = (row[j + k] for j in (11, 13, 15))
        rod(a, b, 27, skin)
        rod(b, c, 22, skin)
        rod(a, mix(a, b, 0.45), 41, shirt)
        rod(mix(b, c, 0.72), mix(b, c, 0.84), 24, shoe)
        disk(c, 13, skin)
    x, y = row[0]
    disk((x, y + 5), 30, skin)
    disk((x - 6, y), 27, "#202334")
    d.pieslice((x - 37, y - 33, x + 31, y + 26), 155, 350, shorts)
    rod((x - 8, y - 8), (x + 43, y - 25), 8, shorts)
    disk((x + 17, y + 6), 6, "#dd9261")
    a, b = row[16], row["racket"]
    u, v = np.array(b) - np.array(a)
    u, v = np.array([u, v]) / np.hypot(u, v)

    def point(h, w):
        return (round(b[0] + u * h - v * w), round(b[1] + v * h + u * w))

    rod(mix(a, b, -0.12), point(-64, 0), 8, shoe)
    for sign in [-1, 1]:
        rod(point(-70, 0), point(-33, sign * 18), 5, shorts)
    for n in range(-4, 5):
        limit = (1 - (n / 5) ** 2) ** 0.5
        for t in [0, 1]:
            axis = 8 * n if t else 5 * n
            tip = limit * (28 if t else 44)
            ends = [
                point(axis, tip * i) if t else point(tip * i, axis) for i in [-1, 1]
            ]
            d.line(ends, "#c5dde0", 1)
    d.line(
        [point(45 * cos(k * pi / 36), 29 * sin(k * pi / 36)) for k in range(73)],
        shorts,
        7,
        joint="curve",
    )
    if "ball" in row:
        disk(row["ball"], 11, "#677a20")
        disk(row["ball"], 9, "#def551")
    return image


def prepare():
    media.VIDEOS.mkdir()
    background = court()
    path = media.VIDEOS / "Demo serve A.mp4"
    with av.open(str(path), "w") as out:
        stream = out.add_stream("libx264", rate=30)
        stream.width = stream.height = 800
        stream.options = {"bf": "0", "preset": "veryfast"}
        for i in range(73):
            frame = np.asarray(draw_player(background, pose(i)))
            for _ in range(3):
                for packet in stream.encode(
                    av.VideoFrame.from_ndarray(frame, format="rgb24")
                ):
                    out.mux(packet)
        for packet in stream.encode():
            out.mux(packet)
    # A second name and later markers exercise clip isolation and phase matching.
    (media.VIDEOS / "Demo serve B.mp4").write_bytes(path.read_bytes())
    for n, clip in enumerate(media.scan()):
        points = {
            i: {k: [x, y, 1] for k, (x, y) in pose(i // 3).items()} for i in range(219)
        }
        marks = dict(
            setup=0,
            release=45,
            trophy=90,
            drop=123,
            contact=144 + n,
            landing=168,
            finish=189,
        )
        session = dict(
            id=f"demo-{n}",
            clip=clip["id"],
            name="Practice " + str(n + 1),
            player="Example",
            role="My attempt",
            movement="Serve",
            hand="Right",
            view="Side",
            stance="Platform",
            serveType="Flat",
            number="First",
            target="Wide",
            radar="",
            unit="mph",
            timing="Slow motion",
            start=0,
            end=218,
            region=None,
            markers=marks,
            notes="Synthetic example for interface testing.",
            practice={},
            points=points,
            edits={},
            blur=[],
            savedAt="2025-01-01T00:00:00.000Z",
        )
        media.write(media.DATA / clip["id"] / "sessions.json", [session])


if __name__ == "__main__":
    with TemporaryDirectory(prefix="tennis-review-") as temp:
        media.VIDEOS = Path(temp) / "videos"
        media.DATA = Path(temp) / "analysis"
        prepare()
        uvicorn.run(app, host="127.0.0.1", port=PORT, log_level="error")
