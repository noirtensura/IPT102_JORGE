import json

from .config import ROOT


knowledge = json.loads((ROOT / "data" / "recycling.json").read_text(encoding="utf-8"))
CLASSES = {index: label for index, label in enumerate(knowledge["classes"])}
GUIDES = {**knowledge["classes"], **knowledge["manual"]}


def recommendation(label: str) -> dict:
    return GUIDES.get(label, GUIDES["unknown"])
