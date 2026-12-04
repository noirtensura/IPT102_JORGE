"""Train a bottle check from the Robot Trash Detector YOLO export."""

import argparse
import json
import re
from collections import Counter
from pathlib import Path
from random import Random

import cv2
import numpy as np
from scipy.optimize import minimize
from scipy.special import expit
from yaml import safe_load

from .config import ROOT
from .visual_check import VisualCheck, crop_tensor


QUOTAS = {"Bottle": 180, "Plastic bag - wrapper": 180, "Plastic container": 60, "Can": 60, "Cup": 60}


def source_name(label: Path) -> str:
    return re.sub(r"(?:[_-](?:jpg|jpeg|png))+$", "", label.stem.lower().split(".rf.", 1)[0])


def sample_crops(dataset, split, classes, limit):
    labels = sorted((dataset / split / "labels").glob("*.txt"))
    Random(42).shuffle(labels)
    per_source = {name: Counter() for name in QUOTAS}
    selected = Counter()
    images = {path.stem: path for path in (dataset / split / "images").iterdir() if path.is_file()}
    for label in labels:
        source = source_name(label)
        if label.stem not in images:
            continue
        entries = []
        for line in label.read_text(encoding="utf-8").splitlines():
            if not line.strip():
                continue
            class_id, cx, cy, width, height = line.split()
            name = classes[int(class_id)]
            if name not in QUOTAS or per_source[name][source] >= 3 or selected[name] >= limit[name]:
                continue
            entries.append((name, tuple(map(float, (cx, cy, width, height)))))
            per_source[name][source] += 1
            selected[name] += 1
        if not entries:
            continue
        image = cv2.imread(str(images[label.stem]))
        if image is None:
            continue
        height, width = image.shape[:2]
        for name, (cx, cy, w, h) in entries:
            box = [max(0, (cx - w / 2) * width), max(0, (cy - h / 2) * height),
                   min(width, (cx + w / 2) * width), min(height, (cy + h / 2) * height)]
            if box[2] > box[0] and box[3] > box[1]:
                yield crop_tensor(image, box), name == "Bottle"


def encode(check, crops):
    features, labels = [], []
    batch = []
    for crop, is_bottle in crops:
        batch.append(crop)
        labels.append(is_bottle)
        if len(batch) == 8:
            features.extend(check.bottle_features(np.stack(batch)))
            batch.clear()
    if batch:
        features.extend(check.bottle_features(np.stack(batch)))
    if not labels or all(labels) or not any(labels):
        raise ValueError("This split needs both bottle and non-bottle examples.")
    return np.column_stack((features, np.ones(len(labels)))), np.array(labels, dtype=float)


def fit(features, labels):
    weights = np.where(labels, 0.5 / labels.sum(), 0.5 / (len(labels) - labels.sum()))

    def loss(params):
        scores = features @ params
        loss = (np.logaddexp(0, scores) - labels * scores) @ weights
        penalty = np.r_[params[:-1], 0] * 0.001
        gradient = features.T @ (weights * (expit(scores) - labels)) + penalty
        return loss + (penalty @ params) / 2, gradient

    fit = minimize(loss, np.zeros(features.shape[1]), method="L-BFGS-B", jac=True)
    if not fit.success:
        raise ValueError(fit.message)
    return fit.x


def counts(scores, labels, threshold):
    predicted = scores >= threshold
    return int((predicted & (labels == 1)).sum()), int((predicted & (labels == 0)).sum())


def without_near_duplicates(features, labels, reserved):
    # The merged export reuses filenames across unrelated photos.
    keep = (features[:, :512] @ reserved[:, :512].T).max(axis=1) < 0.98
    return features[keep], labels[keep]


def train(dataset, output):
    classes = safe_load((dataset / "data.yaml").read_text(encoding="utf-8"))["names"]
    if not set(QUOTAS) <= set(classes):
        raise ValueError("The dataset is missing bottle or comparison classes.")
    check = VisualCheck()
    limit = {name: 150 for name in QUOTAS}
    test_x, test_y = encode(check, sample_crops(dataset, "test", classes, limit))
    val_x, val_y = without_near_duplicates(*encode(check, sample_crops(dataset, "valid", classes, limit)), test_x)
    train_x, train_y = without_near_duplicates(*encode(check, sample_crops(dataset, "train", classes, QUOTAS)),
                                               np.vstack((val_x, test_x)))
    print(f"Encoded {len(train_y)} training crops.")
    params = fit(train_x, train_y)
    val_scores = expit(val_x @ params)
    thresholds = (0.60, 0.65, 0.70, 0.75, 0.80, 0.85, 0.90, 0.93, 0.95, 0.97, 0.99)
    for threshold in thresholds:
        tp, fp = counts(val_scores, val_y, threshold)
        if tp >= 5 and tp / (tp + fp) >= 0.80:
            break
    else:
        raise ValueError(f"The bottle check could not reach 80% precision on the validation crops: "
                         f"{[(level, *counts(val_scores, val_y, level)) for level in thresholds]}")

    tp, fp = counts(expit(test_x @ params), test_y, threshold)
    print(f"Threshold {threshold:.2f}. Held-out crops: {tp}/{int(test_y.sum())} bottles and {fp} false bottle matches.")
    artifact = {"threshold": threshold, "bias": float(params[-1]), "weights": params[:-1].round(6).tolist()}
    output.write_text(json.dumps(artifact, separators=(",", ":")) + "\n", encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dataset", type=Path)
    parser.add_argument("--output", type=Path, default=ROOT / "data" / "robot-bottle.json")
    args = parser.parse_args()
    train(args.dataset, args.output)
