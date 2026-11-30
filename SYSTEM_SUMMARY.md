# EcoSort system summary

EcoSort has six PHP screens with a shared layout. Photo analysis and personal scan storage run in the browser.

## Workflow

| Screen | Behavior |
|---|---|
| Welcome | Four introductory cards link to the scanner, waste guide, and history. The carousel supports previous, next, and pause controls. |
| Scan | A file picker, drag-and-drop area, and live camera feed supply one photo. |
| Result | The page shows the photo, suggested material, confidence when available, and preparation tip. Users can correct the material before saving. |
| Overview | Opens the latest result and provides links to scan again, History, and Waste Guide. |
| History | Ranks materials across all saved scans. Search and filters apply to the paginated list, and individual records open in a dialog. |
| Waste Guide | Lists household materials. Material links open preparation instructions in a dialog, and special handling has its own instructions. |

## Implementation

| File | Responsibility |
|---|---|
| `includes/layout.php` | Shared PHP shell with header, content, bottom navigation, and dialogs. |
| `assets/js/app.js` | Named routes, History API navigation, and result and record actions. |
| `assets/js/pages.js`, `data.js` | Views, material definitions, and preparation guidance. |
| `assets/js/scanner.js` | Image validation, camera lifecycle, and cancellable classification requests. |
| `assets/js/classifier.js` | Browser worker that preprocesses images and runs the bundled ONNX model. |
| `assets/js/storage.js` | Transactional IndexedDB storage for the latest result and saved records. |
| `assets/js/walkthrough.js` | Carousel controls, motion, and focus. |
| `assets/css/styles.css` | Height-aware viewport grid, responsive styles, shared design tokens, and reduced motion. |

Uploads accept JPEG, PNG, and WebP through 10 MB and 40 megapixels. EcoSort stores a JPEG preview no larger than 1,280 pixels on either side. The worker uses the model’s 224 px center crop, merges cardboard and paper, and marks low-confidence results and the model’s trash category as Uncertain. Camera tracks stop after capture, when switching sources, and on navigation. Camera and classifier errors leave upload or manual selection available.

The first visit starts with an empty history. Each result has a stable ID for duplicate prevention. Clearing History also removes the latest result if it was saved. Browser storage and photos are scoped to the current site and profile.

See setup and verification in the README and the visual system in the design notes. [README](README.md), [Design notes](design-system/ecosort-ai/MASTER.md)
