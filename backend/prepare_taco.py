"""Prepare the labeled TACO photos that match EcoSort's detection classes."""

import json
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from random import Random
from urllib.request import Request, urlopen

from PIL import Image, ImageOps

from .classifier import CLASSES
from .config import ROOT, UPLOAD_BYTES
from .download_model import download_verified


DATASET = ROOT / "data" / "taco"
ANNOTATIONS = "https://raw.githubusercontent.com/pedropro/TACO/70479ad9adc3da971a8ae75ac97eb1026910eec7/data/annotations.json"
TACO_LABELS = {
    "Aluminium foil": "aluminumFoil_awss",
    "Battery": "battery_awss",
    "Other plastic bottle": "bottle_awss",
    "Clear plastic bottle": "bottle_awss",
    "Glass bottle": "bottle_awss",
    "Drink carton": "juiceBox_awss",
    "Paper cup": "paperCup_awss",
    "Magazine paper": "paper_awss",
    "Normal paper": "paper_awss",
    "Paper bag": "paperBag_awss",
    "Crisp packet": "plasticFoodPacket_awss",
    "Disposable food container": "foodContainer_awss",
    "Foam food container": "foodContainer_awss",
    "Cigarette": "cigarette_awss",
}


def save_photo(image, path):
    expected_ratio = image["width"] / image["height"]
    pending = path.with_suffix(".part")
    for url in dict.fromkeys((image.get("flickr_640_url"), image.get("flickr_url"))):
        if not url:
            continue
        try:
            request = Request(url, headers={"User-Agent": "EcoSort-TACO/1.0"})
            with urlopen(request, timeout=12) as response:
                data = response.read(UPLOAD_BYTES + 1)
            if len(data) > UPLOAD_BYTES:
                continue
            with Image.open(BytesIO(data)) as source:
                photo = ImageOps.exif_transpose(source)
                if abs(photo.width / photo.height / expected_ratio - 1) > 0.025:
                    continue
                photo.thumbnail((960, 960), Image.Resampling.LANCZOS)
                photo.convert("RGB").save(pending, "JPEG", quality=92)
            pending.replace(path)
            return True
        except (OSError, ValueError):
            pending.unlink(missing_ok=True)
    return False


def prepare():
    annotation_path = DATASET / "annotations.json"
    download_verified(ANNOTATIONS, annotation_path, 2_988_946,
                      "812c2e3f0d336b437f276597715de2abb08bb8a641599c45f593d233ec66457b")
    coco = json.loads(annotation_path.read_text(encoding="utf-8"))
    class_ids = {label: index for index, label in CLASSES.items()}
    category_ids = {category["name"]: category["id"] for category in coco["categories"]}
    mapped = {category_ids[name]: class_ids[label] for name, label in TACO_LABELS.items()}
    annotations = defaultdict(list)
    for annotation in coco["annotations"]:
        annotations[annotation["image_id"]].append(annotation)
    # Unmapped objects would otherwise be treated as background during training.
    images = [image for image in coco["images"] if annotations[image["id"]] and
              all(a["category_id"] in mapped for a in annotations[image["id"]])]
    Random(42).shuffle(images)
    splits = [("test", "val")[index % 10] if index % 10 < 2 else "train" for index in range(len(images))]
    for split in ("train", "val", "test"):
        for folder in ("images", "labels"):
            (DATASET / folder / split).mkdir(parents=True, exist_ok=True)

    def convert(entry):
        image, split = entry
        image_id, width, height = image["id"], image["width"], image["height"]
        photo = DATASET / "images" / split / f"{image_id}.jpg"
        label = DATASET / "labels" / split / f"{image_id}.txt"
        lines = []
        for annotation in annotations[image_id]:
            x, y, box_width, box_height = annotation["bbox"]
            left, right = max(0, x), min(width, x + box_width)
            top, bottom = max(0, y), min(height, y + box_height)
            if right <= left or bottom <= top:
                return None
            box = ((left + right) / (2 * width), (top + bottom) / (2 * height),
                   (right - left) / width, (bottom - top) / height)
            assert all(0 <= value <= 1 for value in box)
            lines.append(f"{mapped[annotation['category_id']]} " + " ".join(f"{value:.6f}" for value in box))
        if not photo.exists() and not save_photo(image, photo):
            return None
        label.write_text("\n".join(lines) + "\n", encoding="utf-8")
        return split

    with ThreadPoolExecutor(max_workers=8) as workers:
        downloaded = Counter(workers.map(convert, zip(images, splits, strict=True)))
    skipped = downloaded.pop(None, 0)
    if not all(downloaded[split] for split in ("train", "val", "test")):
        raise SystemExit(f"TACO needs photos in every split. Prepared {dict(downloaded)}, skipped {skipped}.")

    paths = {split: f"images/{split}" for split in ("train", "val", "test")}
    (DATASET / "dataset.yaml").write_text(json.dumps({
        "path": DATASET.as_posix(), **paths, "names": CLASSES,
    }, indent=2) + "\n", encoding="utf-8")
    print(f"TACO: {dict(downloaded)}, {skipped} unavailable or unmatched to image dimensions.")
    print(DATASET / "dataset.yaml")


if __name__ == "__main__":
    prepare()
