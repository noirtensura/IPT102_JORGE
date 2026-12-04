import hashlib
import logging
import math
from time import perf_counter

import torch
from ultralytics import YOLO

from . import config
from .classifier import CLASSES, recommendation
from .preprocessing import decode_image, image_warnings
from .visual_check import CANDIDATES, VisualCheck


log = logging.getLogger(__name__)
CLASS_IDS = {label: class_id for class_id, label in CLASSES.items()}
PACKET_LABELS = {"plasticFoodPacket_awss", "plasticPacket_awss"}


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
        self.visual_check = None
        try:
            self.visual_check = VisualCheck()
        except (FileNotFoundError, ImportError):
            log.warning("Visual verification is unavailable. Install backend requirements and run backend.download_model.")
        except Exception:
            log.exception("Could not load the visual verifier")

    def bottle_in_packet_crop(self, image, box, robot_score):
        left, top, right, bottom = box
        crop = image[math.floor(top):math.ceil(bottom), math.floor(left):math.ceil(right)]
        threshold = max(config.CONFIDENCE, 0.65 if robot_score is not None else 0.8)
        result = self.model.predict(crop, imgsz=640, rect=False, conf=threshold, max_det=1,
                                    device=config.DEVICE, verbose=False, save=False)[0]
        for x1, y1, x2, y2, confidence, class_id in result.boxes.data.cpu().tolist():
            if CLASSES[int(class_id)] == "bottle_awss" and (x2 - x1) * (y2 - y1) >= crop.shape[0] * crop.shape[1] / 2:
                return confidence
        return None

    def detect(self, data: bytes, media_type: str) -> dict:
        image = decode_image(data, media_type)
        height, width = image.shape[:2]
        warnings = image_warnings(image)
        start = perf_counter()
        result = self.model.predict(
            image, imgsz=640, rect=False, conf=0.25, iou=0.45, max_det=30,
            device=config.DEVICE, verbose=False, save=False,
        )[0]
        boxes = [row for row in result.boxes.data.cpu().tolist() if row[2] > row[0] and row[3] > row[1]]
        candidates = [row[:4] for row in boxes if CLASSES[int(row[5])] in CANDIDATES]
        checks = iter(self.visual_check.classify(image, candidates) if self.visual_check else [None] * len(candidates))
        packets = [row[:4] for row in boxes if CLASSES[int(row[5])] in PACKET_LABELS and row[4] >= config.CONFIDENCE]
        bottle_checks = iter(self.visual_check.verify_bottles(image, packets) if self.visual_check else [None] * len(packets))
        detections = []
        for x1, y1, x2, y2, confidence, raw_id in boxes:
            class_id = int(raw_id)
            label = CLASSES[class_id]
            uncertain = confidence < config.CONFIDENCE
            confidence_source = "detector"
            if label in CANDIDATES:
                check = next(checks)
                if check is None:
                    uncertain = True
                elif check[0] != label:
                    label, confidence = check
                    class_id = CLASS_IDS[label]
                    confidence_source = "visual_check"
                    uncertain = uncertain or confidence < config.CONFIDENCE
            elif label in PACKET_LABELS and not uncertain:
                bottle_score = self.bottle_in_packet_crop(image, [x1, y1, x2, y2], next(bottle_checks))
                if bottle_score is not None:
                    label, confidence = "bottle_awss", bottle_score
                    class_id = CLASS_IDS[label]
                    confidence_source = "visual_check"
            guide = recommendation("unknown" if uncertain else label)
            detections.append({
                "label": label,
                "object_name": recommendation(label)["object_name"],
                "class_id": class_id,
                "confidence": confidence,
                "confidence_source": confidence_source,
                "box": [x1, y1, x2, y2],
                "uncertain": uncertain,
                "material_type": guide["material_type"],
                "waste_category": guide["waste_category"],
                "recommendation": guide,
            })
        return {
            "width": width, "height": height, "inference_ms": round((perf_counter() - start) * 1000, 1),
            "threshold": config.CONFIDENCE, "warnings": warnings, "detections": detections,
            "status": "detected" if any(not item["uncertain"] for item in detections)
            else "uncertain" if detections else "no_detection",
        }
