import io
import warnings

import cv2
import numpy as np
from PIL import Image, ImageOps, UnidentifiedImageError

from .config import MAX_PIXELS, MAX_SIDE, SUPPORTED_FORMATS


class ImageError(ValueError):
    def __init__(self, message: str, status: int = 422):
        super().__init__(message)
        self.status = status


def decode_image(data: bytes, media_type: str = "") -> np.ndarray:
    if not data:
        raise ImageError("Choose a photo or capture a camera frame.")
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(data)) as image:
                if image.format not in SUPPORTED_FORMATS:
                    raise ImageError("Use a JPEG, PNG, or WebP photo.", 415)
                if media_type and SUPPORTED_FORMATS[image.format] != media_type:
                    raise ImageError("The image contents do not match the file type.", 415)
                width, height = image.size
                if width * height > MAX_PIXELS or max(width, height) > MAX_SIDE:
                    raise ImageError("Use a photo up to 40 megapixels and 12,000 pixels per side.", 413)
                if min(width, height) < 64:
                    raise ImageError("The photo needs to be at least 64 pixels on each side.")
                if getattr(image, "is_animated", False):
                    raise ImageError("Choose a still photo.", 415)
                image = ImageOps.exif_transpose(image)
                if "A" in image.getbands() or "transparency" in image.info:
                    rgba = image.convert("RGBA")
                    image = Image.new("RGB", rgba.size, "white")
                    image.paste(rgba, mask=rgba.getchannel("A"))
                rgb = np.asarray(image.convert("RGB"))
                return cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
    except (Image.DecompressionBombError, Image.DecompressionBombWarning) as exc:
        raise ImageError("Use a photo up to 40 megapixels.", 413) from exc
    except (UnidentifiedImageError, OSError, SyntaxError, OverflowError) as exc:
        raise ImageError("The photo is unreadable or incomplete.") from exc


def image_warnings(image: np.ndarray) -> list[str]:
    height, width = image.shape[:2]
    scale = min(1, 320 / max(height, width))
    sample = cv2.resize(image, (max(1, int(width * scale)), max(1, int(height * scale))), interpolation=cv2.INTER_AREA)
    gray = cv2.cvtColor(sample, cv2.COLOR_BGR2GRAY)
    if gray.std() < 3:
        return ["Very little detail is visible. Include the entire item in good light."]
    messages = []
    if gray.mean() < 45:
        messages.append("The photo looks dark. Try brighter, even lighting.")
    if cv2.Laplacian(gray, cv2.CV_64F).var() < 30:
        messages.append("The photo may be blurry. Hold the camera steady and focus on the item.")
    return messages
