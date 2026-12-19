import asyncio
import json
import os
from contextlib import asynccontextmanager
from datetime import date
from threading import Lock

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, PlainTextResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import media

PORT = int(os.getenv("TENNIS_PORT", "4173"))
processing = Lock()


@asynccontextmanager
async def lifespan(app):
    app.state.library = await asyncio.to_thread(media.scan)
    yield


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


@app.middleware("http")
async def private_only(request: Request, call_next):
    host = request.headers.get("host", "")
    origin = request.headers.get("origin")
    if (
        host not in {f"localhost:{PORT}", f"127.0.0.1:{PORT}"}
        or (origin and origin != "http://" + host)
        or request.headers.get("sec-fetch-site") == "cross-site"
        or (
            request.method not in ("GET", "HEAD")
            and request.headers.get("x-tennis") != "local"
        )
    ):
        return PlainTextResponse("Local access only", 403)
    response = await call_next(request)
    response.headers.update(
        {
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
            "Referrer-Policy": "no-referrer",
            "Content-Security-Policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
        }
    )
    return response


def find(key):
    if key not in media.SOURCES:
        raise HTTPException(404, "Refresh the library first.")
    return next(row for row in app.state.library if row.get("id") == key)


@app.get("/api/library")
def library():
    return app.state.library


@app.post("/api/refresh")
def refresh():
    with media.LOCK:
        app.state.library = media.scan()
    return library()


class RecordingDate(BaseModel):
    recordedOn: date | None


@app.put("/api/library/{key}/date")
def date_recording(key: str, update: RecordingDate):
    # Calendar day at the court. Never convert it to a UTC instant or edit the MOV.
    with media.LOCK:
        row = find(key)
        path = media.DATA / key / "meta.json"
        values = update.model_dump(mode="json")
        media.write(path, {**json.loads(path.read_text()), **values})
        row.update(values)
        return values


@app.get("/api/media/{key}/{filename}")
def file(key: str, filename: str):
    find(key)
    if filename not in {"play.mp4", "thumb.jpg", "strip.jpg"}:
        raise HTTPException(404)
    return FileResponse(media.DATA / key / filename)


def session_file(key):
    find(key)
    return media.DATA / key / "sessions.json"


@app.get("/api/sessions/{key}")
def sessions(key: str):
    p = session_file(key)
    return json.loads(p.read_text()) if p.exists() else []


class Session(BaseModel, extra="allow"):
    id: str = Field(pattern=r"^[a-zA-Z0-9-]{1,64}$")
    clip: str
    name: str
    player: str
    movement: str
    start: int
    end: int
    markers: dict[str, int]
    edits: dict
    points: dict


def check_range(row, start, end):
    if not 0 <= start <= end < len(row["times"]):
        raise HTTPException(422, "Choose a range inside this recording.")


@app.put("/api/sessions/{key}")
def save(key: str, session: Session):
    with media.LOCK:
        check_range(find(key), session.start, session.end)
        if key != session.clip:
            raise HTTPException(409, "Recording changed")
        rows = [session.model_dump()] + [
            r for r in sessions(key) if r["id"] != session.id
        ]
        media.write(session_file(key), rows)
    return {"ok": True}


@app.delete("/api/sessions/{key}/{sid}")
def delete(key: str, sid: str):
    with media.LOCK:
        media.write(session_file(key), [r for r in sessions(key) if r["id"] != sid])
    return {"ok": True}


class Job(BaseModel):
    start: int
    end: int
    region: tuple[int, int, int, int] | None = None
    object: str | None = None
    x: float = 0
    y: float = 0


@app.post("/api/track/{key}")
def analyze(key: str, job: Job):
    from . import vision

    row = find(key)
    check_range(row, job.start, job.end)
    w, h = row["width"], row["height"]
    source = media.SOURCES[key]
    if job.region:
        x, y, a, b = job.region
        if x < 0 or y < 0 or a < 32 or b < 32 or x + a > w or y + b > h:
            raise HTTPException(422, "Select a larger area within the video.")
    with processing:
        if media.identity(source) != key:
            raise HTTPException(409, "Source changed. Refresh the library.")
        if job.object:
            if job.object not in ("ball", "racket") or not (
                0 <= job.x < w and 0 <= job.y < h
            ):
                raise HTTPException(422, "Pick a ball or racket head first.")
            return vision.follow(
                source,
                job.object,
                job.start,
                min(job.end, job.start + 35),
                job.x,
                job.y,
            )
        if not (media.ROOT / ".models" / "pose_landmarker_full.task").exists():
            raise HTTPException(
                503, "Model missing. Run npm run setup, or mark visible points by hand."
            )
        return vision.track(source, job.start, job.end, job.region)


# Only the compiled web client is a static root. Never mount the workspace.
app.mount("/", StaticFiles(directory=media.ROOT / "dist", html=True, check_dir=False))
