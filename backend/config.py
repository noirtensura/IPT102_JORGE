import os
from pathlib import Path


ROOT = Path(__file__).resolve().parent
MODEL = Path(os.getenv("ECOSORT_MODEL", ROOT / "models" / "best.pt"))
MODEL_SHA256 = "f64e94c7da5f655a82b60a368add374e6e9769c0b03b97c51bfa8c27942ee09c"
VERIFIER_MODEL = ROOT / "models" / "clip-verifier.onnx"
VERIFIER_SHA256 = "0898a3facfdb27f0a041e57649b4989cfd094e4a0040d6ae75ed69917dfc7328"
VERIFIER_TOKENIZER = ROOT / "models" / "clip-tokenizer.json"
VERIFIER_TOKENIZER_SHA256 = "f7f3b7af117d467b58374797691a6438d3e6b9e9cef800dfd5dced7f697a90cd"
DEVICE = os.getenv("ECOSORT_DEVICE", "cpu")
CPU_THREADS = int(os.getenv("ECOSORT_CPU_THREADS", "4"))
CONFIDENCE = float(os.getenv("ECOSORT_CONFIDENCE", "0.60"))
if not 0.25 <= CONFIDENCE <= 1 or CPU_THREADS < 1:
    raise ValueError("Set ECOSORT_CONFIDENCE between 0.25 and 1 and ECOSORT_CPU_THREADS above zero.")

def _build_origins() -> list[str]:
    configured = [
        origin.strip().rstrip("/")
        for origin in os.getenv(
            "ECOSORT_CORS_ORIGINS",
            "http://localhost,http://127.0.0.1,http://localhost:8080,http://127.0.0.1:8080",
        ).split(",")
        if origin.strip()
    ]
    for env_name in ("VERCEL_URL", "VERCEL_BRANCH_URL", "VERCEL_PROJECT_PRODUCTION_URL"):
        host = os.getenv(env_name, "").strip().removeprefix("https://").removeprefix("http://").rstrip("/")
        if host:
            configured.append(f"https://{host}")
    return list(dict.fromkeys(configured))


ORIGINS = _build_origins()
UPLOAD_BYTES = 10 * 1024 * 1024
FRAME_BYTES = 2 * 1024 * 1024
MAX_PIXELS = 40_000_000
MAX_SIDE = 12_000
SUPPORTED_FORMATS = {"JPEG": "image/jpeg", "PNG": "image/png", "WEBP": "image/webp"}
UNSUPPORTED = ["Glass as a material", "Cardboard", "General electronic waste"]
