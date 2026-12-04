import hashlib
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.request import urlopen

from .config import MODEL, MODEL_SHA256


URL = "https://github.com/siyad23/waste-sorting-model/releases/download/v1.0.0/model_weight.pt"
EXPECTED_BYTES = 5_485_018


def main():
    MODEL.parent.mkdir(parents=True, exist_ok=True)
    pending = None
    try:
        with urlopen(URL, timeout=30) as response, NamedTemporaryFile(dir=MODEL.parent, delete=False) as output:
            pending = Path(output.name)
            data = response.read(EXPECTED_BYTES + 1)
            if len(data) != EXPECTED_BYTES or hashlib.sha256(data).hexdigest() != MODEL_SHA256:
                raise ValueError("The download does not match the publisher's checkpoint size and SHA-256.")
            output.write(data)
        pending.replace(MODEL)
        print(f"Verified checkpoint saved to {MODEL}")
    finally:
        if pending is not None:
            pending.unlink(missing_ok=True)


if __name__ == "__main__":
    main()
