import asyncio
import logging
from contextlib import asynccontextmanager
from time import monotonic
from urllib.parse import urlsplit

from fastapi import FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool

from . import config
from .classifier import CLASSES, GUIDES, knowledge, recommendation
from .detector import WasteDetector
from .preprocessing import ImageError


log = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.detector = None
    app.state.inference_slot = asyncio.Semaphore(1)
    app.state.camera_slots = asyncio.Semaphore(8)
    try:
        app.state.detector = await run_in_threadpool(WasteDetector)
    except Exception:
        log.exception("Could not initialize the waste checkpoint")
    yield


app = FastAPI(title="EcoSort AI", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=config.ORIGINS, allow_methods=["GET", "POST"], allow_headers=["Content-Type"])


@app.exception_handler(ImageError)
async def image_error(_request: Request, error: ImageError):
    return JSONResponse({"detail": str(error)}, status_code=error.status)


@app.get("/api/health")
async def health():
    ready = app.state.detector is not None
    visual_check = app.state.detector.visual_check if ready else None
    return JSONResponse({
        "status": "ready" if ready else "unavailable", "model_loaded": ready,
        "visual_check_loaded": visual_check is not None,
        "robot_bottle_check_loaded": visual_check is not None and visual_check.robot_bottle is not None,
        "model": "YOLO11n Waste Sorting v1.0.0", "threshold": config.CONFIDENCE,
        "class_count": len(CLASSES) if ready else 0,
    }, status_code=200 if ready else 503)


@app.get("/api/classes")
async def classes():
    return {
        "classes": [{"class_id": index, "label": label, **recommendation(label)} for index, label in CLASSES.items()],
        "manual": [{"label": label, **guide} for label, guide in knowledge["manual"].items()],
        "unsupported": config.UNSUPPORTED,
    }


@app.get("/api/recycling/{class_name}")
async def recycling(class_name: str):
    if class_name not in GUIDES:
        raise HTTPException(404, "This item has no recycling entry.")
    return recommendation(class_name)


async def infer(data: bytes, media_type: str) -> dict:
    detector = app.state.detector
    if detector is None:
        raise HTTPException(503, "The detection model is unavailable.")
    slot = app.state.inference_slot
    if slot.locked():
        raise HTTPException(429, "The scanner is busy. Try again in a moment.", headers={"Retry-After": "1"})
    async with slot:
        try:
            return await run_in_threadpool(detector.detect, data, media_type)
        except ImageError:
            raise
        except Exception as exc:
            log.exception("Waste inference failed")
            raise HTTPException(500, "The model could not scan this image.") from exc


@app.post("/api/detect", openapi_extra={"requestBody": {"required": True, "content": {
    media_type: {"schema": {"type": "string", "format": "binary"}}
    for media_type in config.SUPPORTED_FORMATS.values()
}}})
async def detect(request: Request):
    media_type = request.headers.get("content-type", "").split(";", 1)[0].strip().lower()
    if media_type not in config.SUPPORTED_FORMATS.values():
        raise ImageError("Send JPEG, PNG, or WebP image bytes with their image content type.", 415)
    length = request.headers.get("content-length", "")
    if length.isdecimal() and int(length) > config.UPLOAD_BYTES:
        raise ImageError("Use a photo up to 10 MB.", 413)
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > config.UPLOAD_BYTES:
            raise ImageError("Use a photo up to 10 MB.", 413)
        data.extend(chunk)
    return await infer(bytes(data), media_type)


def is_allowed_origin(socket: WebSocket) -> bool:
    """Allow configured origins and same-origin browser WebSocket upgrades."""
    origin = socket.headers.get("origin")
    if not origin:
        return True
    normalized = origin.strip().rstrip("/")
    if normalized in config.ORIGINS:
        return True
    parsed = urlsplit(normalized)
    host = (socket.headers.get("x-forwarded-host") or socket.headers.get("host") or "").split(",", 1)[0].strip().lower()
    proto = (socket.headers.get("x-forwarded-proto") or "").split(",", 1)[0].strip().lower()
    expected_scheme = (
        "https" if proto in {"https", "wss"}
        else "http" if proto in {"http", "ws"}
        else ("https" if socket.url.scheme == "wss" else "http")
    )
    return bool(host) and parsed.scheme.lower() == expected_scheme and parsed.netloc.lower() == host


@app.websocket("/ws/detect")
async def camera(socket: WebSocket):
    if not is_allowed_origin(socket):
        await socket.close(code=1008)
        return
    slots = app.state.camera_slots
    if slots.locked():
        await socket.close(code=1013)
        return
    async with slots:
        await socket.accept()
        last_frame = float("-inf")
        try:
            while True:
                frame = await asyncio.wait_for(socket.receive_bytes(), timeout=15)
                now = monotonic()
                if len(frame) > config.FRAME_BYTES:
                    await socket.close(code=1009)
                    return
                if now - last_frame < 0.20:
                    await socket.send_json({"status": 429, "error": "Wait before sending another frame."})
                    continue
                last_frame = now
                try:
                    await socket.send_json(await infer(frame, "image/jpeg"))
                except ImageError as exc:
                    await socket.send_json({"status": exc.status, "error": str(exc)})
                except HTTPException as exc:
                    await socket.send_json({"status": exc.status_code, "error": exc.detail})
        except TimeoutError:
            await socket.close(code=1000)
        except (TypeError, KeyError):
            await socket.close(code=1003)
        except WebSocketDisconnect:
            pass
