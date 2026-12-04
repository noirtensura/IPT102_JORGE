"""Exercise the running API with real waste photos and invalid inputs."""

import io
import json
import os
from http.client import HTTPConnection, HTTPSConnection
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

from PIL import Image
from websockets.sync.client import connect

from .evaluate import FIXTURES, iou


API = os.getenv("ECOSORT_TEST_API", "http://127.0.0.1:8000").rstrip("/")


def call(path, data=None, content_type="image/jpeg", status=200):
    request = Request(f"{API}{path}", data=data, headers={"Content-Type": content_type} if data is not None else {})
    try:
        with urlopen(request, timeout=30) as response:
            assert response.status == status
            return json.load(response)
    except HTTPError as error:
        assert error.code == status, error.read()
        return json.load(error)


def encode(image, image_format, **options):
    with io.BytesIO() as buffer:
        image.save(buffer, format=image_format, **options)
        return buffer.getvalue()


def check_upload_limit():
    target = urlsplit(API)
    connection_class = HTTPSConnection if target.scheme == "https" else HTTPConnection
    connection = connection_class(target.netloc, timeout=10)
    try:
        connection.putrequest("POST", "/api/detect")
        connection.putheader("Content-Type", "image/jpeg")
        connection.putheader("Content-Length", str(10 * 1024 * 1024 + 1))
        connection.endheaders()
        with connection.getresponse() as response:
            assert response.status == 413
    finally:
        connection.close()


def check_boxes(result):
    for hit in result["detections"]:
        x1, y1, x2, y2 = hit["box"]
        assert 0 <= x1 < x2 <= result["width"] and 0 <= y1 < y2 <= result["height"]
        assert 0 <= hit["confidence"] <= 1
        assert hit["uncertain"] or hit["confidence"] >= result["threshold"]
        if hit["uncertain"]:
            assert hit["waste_category"] == "unknown"


def check_visual_examples():
    checks = [("ECOSORT_TEST_CIGARETTE_PHOTO", "cigarette_awss"), ("ECOSORT_TEST_BANANA_PHOTO", "banana_awss")]
    for variable, expected_label in checks:
        path = os.getenv(variable)
        if not path:
            continue
        assert call("/api/health")["visual_check_loaded"]
        image = Path(path).read_bytes()
        upload = call("/api/detect", image)
        with connect(API.replace("http", "ws", 1) + "/ws/detect", origin="http://localhost") as socket:
            socket.send(image)
            camera = json.loads(socket.recv(timeout=30))
        for response in (upload, camera):
            check_boxes(response)
            labels = {hit["label"] for hit in response["detections"] if not hit["uncertain"]}
            assert labels == {expected_label}, (expected_label, labels)
        print(f"PASS upload and WebSocket visual check for {expected_label}")


def main():
    health = call("/api/health")
    assert health["model_loaded"]
    assert len(call("/api/classes")["classes"]) == 19
    for label, category in {
        "battery_awss": "special", "banana_awss": "biodegradable", "paper_awss": "recyclable",
        "plasticFoodPacket_awss": "residual", "bottle_awss": "unknown", "glass_manual": "recyclable",
    }.items():
        assert call(f"/api/recycling/{label}")["waste_category"] == category
    call("/api/recycling/absent", status=404)
    call("/api/detect", b"", status=422)
    call("/api/detect", b"invalid image", status=422)
    call("/api/detect", b"wrong media type", "application/octet-stream", status=415)
    check_upload_limit()
    call("/api/detect", encode(Image.new("RGB", (40, 40)), "PNG"), "image/png", 422)
    call("/api/detect", encode(Image.new("RGB", (12_001, 64)), "PNG"), "image/png", 413)

    jpeg = (FIXTURES / "metal.jpg").read_bytes()
    call("/api/detect", jpeg, "image/webp", 415)
    baseline = call("/api/detect", jpeg)
    check_boxes(baseline)
    can = next(hit for hit in baseline["detections"] if hit["label"] == "aluminumCan_awss")
    assert not can["uncertain"]
    with Image.open(FIXTURES / "metal.jpg") as photo:
        for image_format, mime in [("PNG", "image/png"), ("WEBP", "image/webp")]:
            result = call("/api/detect", encode(photo, image_format), mime)
            check_boxes(result)
            assert any(hit["label"] == can["label"] and iou(hit["box"], can["box"]) > 0.8 for hit in result["detections"])
        exif = photo.getexif()
        exif[274] = 6
        rotated = encode(photo.transpose(Image.Transpose.ROTATE_90), "JPEG", exif=exif)
        oriented = call("/api/detect", rotated)
        assert (oriented["width"], oriented["height"]) == photo.size
        assert any(hit["label"] == can["label"] and iou(hit["box"], can["box"]) > 0.8 for hit in oriented["detections"])
        combined = Image.new("RGB", (660, 400), "white")
        combined.paste(photo.crop((90, 50, 390, 350)), (20, 40))
        with Image.open(FIXTURES / "plastic.jpg") as second:
            combined.paste(second.crop((100, 95, 400, 375)), (340, 55))
        multi = call("/api/detect", encode(combined, "JPEG"))
        check_boxes(multi)
        confident = [hit for hit in multi["detections"] if not hit["uncertain"]]
        assert any(hit["label"] == "aluminumCan_awss" and iou(hit["box"], [111, 97, 249, 265]) > 0.5 for hit in confident), multi
        assert any(iou(hit["box"], [379, 95, 603, 335]) > 0.5 for hit in confident), multi
        if health["robot_bottle_check_loaded"]:
            assert any(hit["label"] == "bottle_awss" and iou(hit["box"], [379, 95, 603, 335]) > 0.5
                       for hit in confident), multi
        print("Two-object scene labels:", [hit["label"] for hit in confident])

    blank = call("/api/detect", encode(Image.new("RGB", (160, 160), "black"), "JPEG"))
    assert blank["status"] == "no_detection" and blank["warnings"]
    cardboard = call("/api/detect", (FIXTURES / "cardboard.jpg").read_bytes())
    check_boxes(cardboard)
    assert cardboard["status"] == "no_detection"
    tentative = call("/api/detect", (FIXTURES / "unknown.jpg").read_bytes())
    check_boxes(tentative)
    if tentative["threshold"] == 0.6:
        assert tentative["status"] == "uncertain"
    with connect(API.replace("http", "ws", 1) + "/ws/detect", origin="http://localhost") as socket:
        socket.send(jpeg)
        live = json.loads(socket.recv(timeout=30))
        check_boxes(live)
        assert live["width"] == baseline["width"] and live["height"] == baseline["height"]
        assert any(hit["label"] == can["label"] and iou(hit["box"], can["box"]) > 0.99 for hit in live["detections"])
    print("PASS API, disposal rules, validation, JPEG/PNG/WebP, EXIF alignment, multiple objects, blank image, and camera WebSocket")
    check_visual_examples()


if __name__ == "__main__":
    main()
