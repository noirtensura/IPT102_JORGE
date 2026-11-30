# EcoSort

EcoSort uses a photo of one waste item to suggest a material and show how to prepare it for collection.

## Run locally

Start Apache in XAMPP and open **http://localhost/IPT_JORGE/**. The classifier is bundled with the project. The app runs without a build step, API key, or database server.

Camera capture requires browser permission and a secure context such as localhost or HTTPS. Photo uploads are available over local HTTP.

## Scan and save

1. On **Scan**, choose or drop a JPEG, PNG, or WebP up to 10 MB and 40 megapixels. Use **Start camera** to take a new photo.
2. Select **Analyze photo**. The model suggests plastic, paper, metal, or glass. Cardboard uses the paper guide. If the model is uncertain, check the item and choose a material if you can identify it.
3. Review the preparation tip and confirm the material. **Save to history** stores the scan and its photo in this browser. The latest scan also appears on **Overview**.
4. Use **History** to search and filter saved scans, move between pages, open details, and clear saved scans. In **Waste guide**, select a material or **Special handling** to open its instructions.

Check what your barangay, LGU, or local collector accepts before recycling. Model confidence describes the photo match.

| Screen | URL path |
|---|---|
| Welcome | `landingpage.php` |
| Scanner | `scan.php` |
| Result | `scan-result.php` |
| Overview | `overview.php` |
| History | `history.php` |
| Waste guide | `waste-guide.php` |

The root and `index.html` redirect to Welcome. Older Analytics bookmarks redirect to History. Link directly to a material with a URL such as `waste-guide.php?material=glass`.

## Photos and storage

Photo analysis runs in a browser worker. EcoSort keeps photos in the browser. IndexedDB stores the latest result and saved scans across refreshes in the same browser profile and site. Clearing History deletes saved scans and their photos.

The app uses Raffaele Terracino’s MobileNetV3 Small waste classifier and ONNX Runtime Web 1.31.1. The browser loads both from the project when you first analyze a photo. Each asset directory includes its license. [Model source](https://github.com/weiss25r/EcoSort/tree/0d747661e5c5187e5c53bc88516c50f3a398bcdd), [ONNX Runtime Web](https://www.npmjs.com/package/onnxruntime-web/v/1.31.1)

## Verification

Run the browser checks with Apache running, Node.js 22 or later, and Chrome or Edge installed.

```powershell
node tests/run.mjs
node tests/run.mjs http://127.0.0.1/IPT_JORGE/ --screenshots
```

The checks exercise PHP routes, real photo predictions, camera capture with Chromium’s test device, manual correction, and persistent history. They verify that the six screens, history pages, and guide dialogs fit at 100% zoom in mobile and desktop viewports. The optional `--screenshots` flag writes current views to `artifacts/`.

See the system summary for implementation details and the design notes for layout and styling. [System summary](SYSTEM_SUMMARY.md), [Design notes](design-system/ecosort-ai/MASTER.md)
