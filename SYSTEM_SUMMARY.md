# EcoSort system summary

EcoSort has two screens. **Scan** accepts one item through the live camera or multiple items in an uploaded photo. **Guide** provides recycling and disposal instructions by material.

The scanner sends live camera frames to the detection service. When it detects one item, a box follows the item over the video and displays the model's confidence. Two consecutive frames must agree before the scanner offers a material suggestion. If it detects several items, the user must leave one in view before proceeding. The scanner releases the camera after capture and when the user leaves the camera view. The result displays the detected item and its guidance together, with an optional material correction.

## Implementation

| File | Responsibility |
|---|---|
| `includes/layout.php` and `assets/js/app.js` | Shared shell, Scan and Guide navigation, and dialogs |
| `frontend/src` | Live detection overlay, photo upload, and results for each detected item |
| `assets/js/pages.js` and `assets/js/data.js` | Searchable guide, material details, and disposal instructions |
| `backend/main.py` and `backend/detector.py` | Detection over HTTP and WebSocket |
| `backend/data/recycling.json` | Item-specific guidance |

Photos and submitted camera frames are processed in memory. See the [README](README.md) for setup and verification.
