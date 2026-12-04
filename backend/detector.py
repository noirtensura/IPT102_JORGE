import hashlib
from time import perf_counter

import torch
from ultralytics import YOLO

from . import config
from .classifier import CLASSES, recommendation
from .preprocessing import decode_image, image_warnings


class WasteDetector:
    def __init__(self):
        with config.MODEL.open("rb") as checkpoint:
            digest = hashlib.file_digest(checkpoint, "sha256").hexdigest()
        if digest != config.MODEL_SHA256:
            raise ValueError("The checkpoint does not match the published v1.0.0 SHA-256.")
        if config.DEVICE == "cpu":
            torch.set_num_threads(config.CPU_THREADS)
        self.model = YOLO(str(config.MODEL), task="detect")
        if self.model.names != CLASSES:
            raise ValueError("The checkpoint classes do not match the recycling knowledge base.")

    def detect(self, data: bytes, media_type: str) -> dict:
        image = decode_image(data, media_type)
        height, width = image.shape[:2]
        warnings = image_warnings(image)
        start = perf_counter()
        result = self.model.predict(
            image, imgsz=640, rect=False, conf=0.25, iou=0.45, max_det=30,
            device=config.DEVICE, verbose=False, save=False,
        )[0]
        inference_ms = round((perf_counter() - start) * 1000, 1)
        detections = []
        for x1, y1, x2, y2, confidence, raw_id in result.boxes.data.cpu().tolist():
            if x2 <= x1 or y2 <= y1:
                continue
            class_id = int(raw_id)
            label = CLASSES[class_id]
            uncertain = confidence < config.CONFIDENCE
            guide = recommendation("unknown" if uncertain else label)
            detections.append({
                "label": label,
                "object_name": recommendation(label)["object_name"],
                "class_id": class_id,
                "confidence": confidence,
                "box": [x1, y1, x2, y2],
                "uncertain": uncertain,
                "material_type": guide["material_type"],
                "waste_category": guide["waste_category"],
                "recommendation": guide,
            })
        return {
            "width": width, "height": height, "inference_ms": inference_ms,
            "threshold": config.CONFIDENCE, "warnings": warnings, "detections": detections,
            "status": "detected" if any(not item["uncertain"] for item in detections)
            else "uncertain" if detections else "no_detection",
        }
