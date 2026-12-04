"""Evaluate thresholded object detections against independently labeled image boxes."""

import argparse
import json
import mimetypes
from collections import Counter
from pathlib import Path
from statistics import mean, median
from urllib.request import Request, urlopen


FIXTURES = Path(__file__).resolve().parents[2] / "scripts" / "tests" / "fixtures"


def iou(a, b):
    overlap = max(0, min(a[2], b[2]) - max(a[0], b[0])) * max(0, min(a[3], b[3]) - max(a[1], b[1]))
    union = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - overlap
    return overlap / union if union else 0


def evaluate(url, labels, minimum_iou):
    truth = json.loads(labels.read_text(encoding="utf-8"))
    totals = Counter()
    times = []
    for name, expected in truth.items():
        image = labels.parent / name
        request = Request(f"{url}/api/detect", data=image.read_bytes(), headers={"Content-Type": mimetypes.guess_type(name)[0]})
        with urlopen(request, timeout=30) as response:
            result = json.load(response)
        times.append(result["inference_ms"])
        remaining = list(expected)
        counts = Counter()
        predictions = sorted(result["detections"], key=lambda item: item["confidence"], reverse=True)
        for prediction in predictions:
            if prediction["uncertain"]:
                continue
            matches = [(iou(prediction["box"], item["box"]), index) for index, item in enumerate(remaining) if item["label"] == prediction["label"]]
            if matches and (best := max(matches))[0] >= minimum_iou:
                counts["tp"] += 1
                remaining.pop(best[1])
            else:
                counts["fp"] += 1
        counts["fn"] = len(remaining)
        totals.update(counts)
        print(f"{name}: {dict(counts)} | {result['status']} | {result['inference_ms']} ms")
        for hit in predictions:
            print(f"  {hit['label']} {hit['confidence']:.3f} {hit['box']} {'tentative' if hit['uncertain'] else ''}")

    tp, fp, fn = (totals[key] for key in ("tp", "fp", "fn"))
    precision = tp / (tp + fp) if tp + fp else 0
    recall = tp / (tp + fn) if tp + fn else 0
    f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0
    print(json.dumps({"images": len(truth), "threshold": result["threshold"], "iou": minimum_iou,
                      "tp": tp, "fp": fp, "fn": fn, "precision": precision, "recall": recall, "f1": f1,
                      "mean_ms": round(mean(times), 1), "median_ms": round(median(times), 1)}, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--api", default="http://127.0.0.1:8000")
    parser.add_argument("--labels", type=Path, default=FIXTURES / "recognition-labels.json")
    parser.add_argument("--iou", type=float, default=0.5)
    args = parser.parse_args()
    evaluate(args.api.rstrip("/"), args.labels, args.iou)
