import hashlib
import json
import logging
import math

import numpy as np
from PIL import Image, ImageOps

from . import config


log = logging.getLogger(__name__)
CANDIDATES = ("cigarette_awss", "banana_awss", "paperCup_awss")
PROMPTS = (
    "a photo of a used cigarette butt", "a photo of a discarded cigarette filter", "a photo of a smoked cigarette stub",
    "a photo of a banana fruit", "a photo of a banana peel", "a photo of a banana skin",
    "a photo of a disposable paper drinking cup", "a photo of a takeaway coffee cup", "a photo of a paper beverage cup",
    "a photo of a piece of plastic litter", "a photo of a scrap of paper", "a photo of a metal bolt",
)
BOTTLE_PROMPTS = (
    "a photo of a crushed plastic water bottle", "a photo of an empty plastic drink bottle with a cap",
    "a photo of a glass beverage bottle", "a photo of a piece of plastic wrapper or a bag",
    "a photo of an empty plastic snack packet", "a photo of an aluminum drink can",
    "a photo of a disposable cup", "a photo of a plastic food container",
)
MIN_LOGIT_MARGIN = 2.0
MEAN = np.array([0.48145466, 0.4578275, 0.40821073], dtype=np.float32)
STD = np.array([0.26862954, 0.26130258, 0.27577711], dtype=np.float32)


def crop_tensor(image: np.ndarray, box: list[float]) -> np.ndarray:
    x1, y1, x2, y2 = box
    height, width = image.shape[:2]
    x_padding, y_padding = 0.12 * (x2 - x1), 0.12 * (y2 - y1)
    crop = image[max(0, math.floor(y1 - y_padding)):min(height, math.ceil(y2 + y_padding)),
                 max(0, math.floor(x1 - x_padding)):min(width, math.ceil(x2 + x_padding))]
    rgb = Image.fromarray(crop[:, :, ::-1])
    padded = ImageOps.pad(rgb, (224, 224), method=Image.Resampling.BICUBIC, color=(123, 117, 104))
    normalized = (np.asarray(padded, dtype=np.float32) / 255 - MEAN) / STD
    return normalized.transpose(2, 0, 1)


class VisualCheck:
    def __init__(self):
        for path, expected_hash in ((config.VERIFIER_MODEL, config.VERIFIER_SHA256),
                                    (config.VERIFIER_TOKENIZER, config.VERIFIER_TOKENIZER_SHA256)):
            with path.open("rb") as asset:
                if hashlib.file_digest(asset, "sha256").hexdigest() != expected_hash:
                    raise ValueError(f"The SHA-256 for {path.name} does not match the pinned release.")

        from onnxruntime import InferenceSession, SessionOptions
        from tokenizers import Tokenizer

        options = SessionOptions()
        options.intra_op_num_threads = config.CPU_THREADS
        options.inter_op_num_threads = 1
        self.model = InferenceSession(str(config.VERIFIER_MODEL), sess_options=options, providers=["CPUExecutionProvider"])
        tokenizer = Tokenizer.from_file(str(config.VERIFIER_TOKENIZER))
        tokenizer.enable_padding(pad_id=49407, pad_token="<|endoftext|>")

        def text_inputs(prompts):
            encoded = tokenizer.encode_batch(list(prompts))
            return {
                "input_ids": np.array([item.ids for item in encoded], dtype=np.int64),
                "attention_mask": np.array([item.attention_mask for item in encoded], dtype=np.int64),
            }

        self.text = text_inputs(PROMPTS)
        self.bottle_text = text_inputs(BOTTLE_PROMPTS)
        self.robot_bottle = None
        try:
            path = config.ROOT / "data" / "robot-bottle.json"
            artifact = json.loads(path.read_text(encoding="utf-8"))
            weights = np.asarray(artifact["weights"], dtype=np.float32)
            bias, threshold = float(artifact["bias"]), float(artifact["threshold"])
            if weights.shape != (513,) or not np.isfinite(weights).all() or not math.isfinite(bias) or not 0.5 < threshold < 1:
                raise ValueError("Invalid bottle verifier parameters.")
            self.robot_bottle = weights, bias, threshold
        except FileNotFoundError:
            pass
        except (OSError, ValueError, TypeError, KeyError) as exc:
            log.warning("Robot bottle verifier unavailable: %s", exc)

    def classify(self, image: np.ndarray, boxes: list[list[float]]) -> list[tuple[str, float] | None]:
        checks = []
        prompt_count = len(CANDIDATES) * 3
        # Bound model memory even when YOLO returns many matching boxes in one frame.
        for start in range(0, len(boxes), 4):
            crops = np.stack([crop_tensor(image, box) for box in boxes[start:start + 4]])
            logits, = self.model.run(["logits_per_image"], {**self.text, "pixel_values": crops})
            for scores in logits:
                item_logits = scores[:prompt_count].reshape(len(CANDIDATES), 3).mean(axis=1)
                group_logits = np.append(item_logits, scores[prompt_count:].max())
                ranked = group_logits.argsort()
                best, runner_up = ranked[-1], ranked[-2]
                if best >= len(CANDIDATES) or group_logits[best] - group_logits[runner_up] < MIN_LOGIT_MARGIN:
                    checks.append(None)
                    continue
                relative_score = float(1 / np.exp(group_logits - group_logits[best]).sum())
                checks.append((CANDIDATES[best], relative_score))
        return checks

    def bottle_features(self, crops: np.ndarray) -> np.ndarray:
        embeddings, logits = self.model.run(["image_embeds", "logits_per_image"], {**self.bottle_text, "pixel_values": crops})
        embeddings /= np.maximum(np.linalg.norm(embeddings, axis=1, keepdims=True), 1e-8)
        text_margin = logits[:, :3].max(axis=1) - logits[:, 3:].max(axis=1)
        return np.column_stack((embeddings, text_margin / 5))

    def verify_bottles(self, image: np.ndarray, boxes: list[list[float]]) -> list[float | None]:
        if self.robot_bottle is None:
            return [None] * len(boxes)
        weights, bias, threshold = self.robot_bottle
        checks = []
        for start in range(0, len(boxes), 4):
            crops = np.stack([crop_tensor(image, box) for box in boxes[start:start + 4]])
            logits = self.bottle_features(crops) @ weights + bias
            scores = 1 / (1 + np.exp(-np.clip(logits, -60, 60)))
            checks.extend(float(score) if score >= threshold else None for score in scores)
        return checks
