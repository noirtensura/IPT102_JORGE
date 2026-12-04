import hashlib
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.request import urlopen

from . import config


YOLO_URL = "https://github.com/siyad23/waste-sorting-model/releases/download/v1.0.0/model_weight.pt"
CLIP_URL = "https://huggingface.co/Xenova/clip-vit-base-patch32/resolve/6b7c523703ae26e39be4b03774966f8571c7f523"


def download_verified(url: str, target: Path, expected_bytes: int, expected_hash: str):
    if target.is_file() and target.stat().st_size == expected_bytes:
        with target.open("rb") as local:
            if hashlib.file_digest(local, "sha256").hexdigest() == expected_hash:
                print(f"Verified existing model asset {target}")
                return
    target.parent.mkdir(parents=True, exist_ok=True)
    pending = None
    try:
        with urlopen(url, timeout=60) as response, NamedTemporaryFile(dir=target.parent, prefix=".download-", delete=False) as output:
            pending = Path(output.name)
            received = 0
            digest = hashlib.sha256()
            while chunk := response.read(1024 * 1024):
                received += len(chunk)
                if received > expected_bytes:
                    raise ValueError(f"Download size exceeds the expected size for {target.name}.")
                digest.update(chunk)
                output.write(chunk)
        if received != expected_bytes or digest.hexdigest() != expected_hash:
            raise ValueError(f"Download size or SHA-256 does not match for {target.name}.")
        pending.replace(target)
        print(f"Verified model asset saved to {target}")
    finally:
        if pending is not None:
            pending.unlink(missing_ok=True)


if __name__ == "__main__":
    download_verified(YOLO_URL, config.MODEL, 5_485_018, config.MODEL_SHA256)
    download_verified(f"{CLIP_URL}/onnx/model_quantized.onnx?download=true", config.VERIFIER_MODEL, 153_695_702, config.VERIFIER_SHA256)
    download_verified(f"{CLIP_URL}/tokenizer.json", config.VERIFIER_TOKENIZER, 2_224_119, config.VERIFIER_TOKENIZER_SHA256)
