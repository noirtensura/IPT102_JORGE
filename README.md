# EcoSort AI

EcoSort AI is an intelligent waste classification and segregation system. It detects multiple waste objects from an uploaded photo or a live camera and gives disposal and recycling guidance. The single-item scanner, waste guide, overview, and browser history are also available.

## Run locally

Start Apache in XAMPP and open **http://localhost/IPT_JORGE/**. The single-item scanner uses the classifier bundled with the project. The multi-object scanner uses the Python detection service and a React frontend built into the PHP app.

Camera capture requires browser permission and a secure context such as localhost or HTTPS. Photo uploads are available over local HTTP.

### Multi-object scanner setup

Use Python 3.12, Node.js 22.12 or later, and npm. From the repository root in PowerShell, install the dependencies, download the verified model files, and build the frontend.

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt
.\.venv\Scripts\python.exe -m backend.download_model
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend run build
```

On Linux or macOS, use `python3.12 -m venv .venv`, `.venv/bin/python`, and `npm`. For a CPU-only PyTorch installation on Linux, install `torch==2.7.1` and `torchvision==0.22.1` with `--index-url https://download.pytorch.org/whl/cpu` before installing the backend requirements. The download command saves the checkpoint to `backend/models/best.pt` and checks its published size and SHA-256. The backend checks the hash and all 19 class labels again at startup. [Model release](https://github.com/siyad23/waste-sorting-model/releases/tag/v1.0.0), [Model metadata](https://github.com/siyad23/waste-sorting-model/blob/v1.0.0/metadata/model.json)

The same command downloads about 156 MB of checksum-pinned CLIP verifier assets. EcoSort runs the verifier locally on crops that YOLO labels as cigarettes, bananas, or paper cups. It can correct a label when the visual evidence is strong. Ambiguous candidates, or candidates scanned without the verifier files, remain tentative. [OpenAI CLIP](https://github.com/openai/CLIP), [MIT-licensed quantized ONNX release](https://huggingface.co/Xenova/clip-vit-base-patch32)

Start the backend in a separate terminal and use **Scan → Open multi-object scanner** in the running PHP app. The frontend is served by Apache. During development, `npm.cmd --prefix frontend run dev` rebuilds the React assets when files change.

```powershell
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --ws websockets --ws-max-size 2097152 --ws-max-queue 1
```

The scanner is also available at **http://localhost/IPT_JORGE/recognition.php**. Select **Upload photo** to preview and analyze a single image with one or more objects. On **Live camera**, start the camera and capture or pause on the latest analyzed frame. A camera selector appears when the browser reports more than one camera. On narrow screens use **View preview** and **View results** to switch panes. Confirm the suggestion or use **Choose an item or material** to search and select a correction. The box label follows your confirmation. **Disposal**, **Recycle**, **Safety**, and **More** switch guidance sections. Check barangay or LGU acceptance and item condition before using the suggested stream. [Philippine waste segregation requirements](https://nswmc.emb.gov.ph/wp-content/uploads/2025/04/RA-9003.pdf#page=31)

### Configuration

Set backend variables in the shell or copy [`.env.example`](.env.example) to `.env` and add `--env-file .env` to the Uvicorn command. Set `ECOSORT_API_ORIGIN` in Apache’s PHP environment.

| Variable | Default | Purpose |
|---|---|---|
| `ECOSORT_MODEL` | `backend/models/best.pt` | Path to the verified checkpoint |
| `ECOSORT_DEVICE` | `cpu` | Ultralytics device, such as `cpu` or `0` with a matching GPU build |
| `ECOSORT_CPU_THREADS` | `4` | PyTorch CPU threads |
| `ECOSORT_CONFIDENCE` | `0.60` | Acceptance threshold from `0.25` to `1`. Lower-scoring candidates above the detection floor appear as tentative. |
| `ECOSORT_CORS_ORIGINS` | Localhost and 127.0.0.1 on ports 80 and 8080 | Comma-separated origins for browser REST and WebSocket traffic |
| `ECOSORT_API_ORIGIN` | `http://127.0.0.1:8000` | Detection service origin, or `same-origin` for a reverse proxy |

### API

| Method and path | Contract |
|---|---|
| `GET /api/health` | Model status, visual verifier availability, class count, and threshold. Returns `503` if detector initialization failed. |
| `GET /api/classes` | Model labels, class IDs, manual guides, and unsupported material information. |
| `POST /api/detect` | Raw JPEG, PNG, or WebP bytes with the matching `Content-Type`. Up to 10 MiB, 40 megapixels, and 64 to 12,000 pixels per side. |
| `GET /api/recycling/{class_name}` | Disposal and reuse guidance for an exact model label or manual key. |
| `WS /ws/detect` | Send one binary JPEG frame up to 2 MiB. Wait for its JSON response before sending the next frame. Idle connections close after 15 seconds. |

Detection responses include image dimensions after EXIF orientation, processing time in milliseconds, status, image quality warnings, and per-object class IDs, names, confidence and recommendations. `confidence_source` identifies the source of the score. A `visual_check` score represents relative agreement among the verifier's choices. The scanner shows item-specific guidance after the user confirms the item. `box` is `[left, top, right, bottom]` in oriented image pixels. The default inference size is 640 × 640 and the detector uses class-aware non-maximum suppression. The REST API returns `413` for oversize input, `415` for an unsupported format, `422` for unreadable input, and `429` while the inference worker is busy. Camera frames receive structured errors where the connection can stay open.

```powershell
curl.exe -H "Content-Type: image/jpeg" --data-binary "@tests/fixtures/metal.jpg" http://127.0.0.1:8000/api/detect
```

Visit **http://127.0.0.1:8000/docs** for the REST schema. The scanner processes images in memory and uses no database or paid API. The existing single-item history can still keep photos in the browser when you save a result.

### Deployment and model limitations

Build the frontend before deployment and serve the PHP project and `assets/recognition` over HTTPS. Run Uvicorn on a private network interface with one worker per model instance. In Apache’s HTTPS virtual host, enable `mod_proxy`, `mod_proxy_http`, `mod_proxy_wstunnel`, and `mod_env`. Configure the following rules and set the backend CORS allowlist to the exact public HTTPS origin.

```apache
SetEnv ECOSORT_API_ORIGIN same-origin
ProxyPass /ws/detect ws://127.0.0.1:8000/ws/detect
ProxyPass /api/ http://127.0.0.1:8000/api/
ProxyPassReverse /api/ http://127.0.0.1:8000/api/
```

Allow WebSocket upgrades, enforce a 10 MiB upload limit at the proxy, and keep the Python source, environment files, and weights out of public file serving. The project’s `.htaccess` blocks these paths on XAMPP with rewrite overrides enabled. Test camera access on HTTPS with a phone before deploying to mobile users.

This checkpoint has 19 object classes and provides no separate glass, cardboard, or general e-waste class. Its battery class is supported. A bottle detection does not establish whether it is plastic or glass, and a food-container detection does not establish the material. Use the manual guide for unsupported materials and confirm ambiguous items. Confidence describes an individual model match and can be high for an incorrect prediction. [Dataset and class definitions](https://github.com/siyad23/waste-sorting-model/blob/v1.0.0/docs/DATASET.md)

The model was published by Rahat Khan Siyad and colleagues with their 2026 *Results in Engineering* paper, article 111286. The publisher releases the weights under AGPL-3.0-only. Keep the original notices and license with redistributed weights and satisfy applicable AGPL corresponding-source requirements when deploying covered code over a network. Review Ultralytics’ licensing terms for the framework as well. [Research paper](https://doi.org/10.1016/j.rineng.2026.111286), [Model notice](https://github.com/siyad23/waste-sorting-model/blob/v1.0.0/NOTICE.md), [Model license](https://github.com/siyad23/waste-sorting-model/blob/v1.0.0/LICENSE), [Ultralytics licensing](https://www.ultralytics.com/license)

## Codex development with Ponytail

With Node.js on your PATH, run these commands from the repository root to set up Ponytail in Codex.

```powershell
codex plugin marketplace add DietrichGebert/ponytail
codex plugin add ponytail@ponytail
```

Open `/hooks` in Codex, review and trust the Ponytail hooks, then start a new thread. Use `$ponytail:ponytail-help` to see the available skills or `$ponytail:ponytail-review` to review a diff for unnecessary complexity.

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
| Multi-object scanner | `recognition.php` |
| Result | `scan-result.php` |
| Overview | `overview.php` |
| History | `history.php` |
| Waste guide | `waste-guide.php` |

The root and `index.html` redirect to Welcome. Older Analytics bookmarks redirect to History. Link directly to a material with a URL such as `waste-guide.php?material=glass`.

## Photos and storage

The single-item scanner runs in a browser worker. It keeps the latest result and saved scans across refreshes in IndexedDB in the same browser profile and site. Clearing History deletes saved scans and their photos. The multi-object scanner sends photos and frames to the Python service for analysis, then discards them.

The app uses Raffaele Terracino’s MobileNetV3 Small waste classifier and ONNX Runtime Web 1.31.1. The browser loads both from the project when you first analyze a photo. Each asset directory includes its license. [Model source](https://github.com/weiss25r/EcoSort/tree/0d747661e5c5187e5c53bc88516c50f3a398bcdd), [ONNX Runtime Web](https://www.npmjs.com/package/onnxruntime-web/v/1.31.1)

## Verification

Run the browser checks with Apache running, Node.js 22 or later, and Chrome or Edge installed.

```powershell
node tests/run.mjs
node tests/run.mjs http://127.0.0.1/IPT_JORGE/ --screenshots
```

The checks exercise PHP routes, real photo predictions, camera capture with Chromium’s test device, manual correction, and persistent history. They verify that the six screens, history pages, and guide dialogs fit at 100% zoom in mobile and desktop viewports. The recognition checks also cover preview, review, and live camera fit. The optional `--screenshots` flag writes current views to `artifacts/`.

Run the following with Apache and the Python service running to verify YOLO uploads, WebSocket camera transport, and scanner controls. The evaluator scores detections at the configured confidence threshold using one-to-one class and IoU matches on a small set of hand-labeled household photos. Use `--labels` to evaluate a larger labeled set with the same JSON format.

```powershell
.\.venv\Scripts\python.exe -m backend.tests.smoke
.\.venv\Scripts\python.exe -m backend.tests.evaluate
node tests/run.mjs --recognition
```

Set `ECOSORT_TEST_CIGARETTE_PHOTO` or `ECOSORT_TEST_BANANA_PHOTO` to the path of an authorized JPEG to run that label check over upload and WebSocket as part of `backend.tests.smoke`.

At the default 0.60 confidence threshold and 0.50 IoU, the six-photo CPU run produced four true positives, zero false positives, and one false negative. Precision was 1.00, recall was 0.80, F1 was 0.89, and median inference time was 130 ms. The crumpled paper photo produced tentative matches. A separate composite contained two localized objects, and the detector mislabeled its crushed bottle as a plastic packet. These samples check the integration and cannot establish general accuracy or rule out overlap with the publisher’s undistributed training data.

See the system summary for implementation details and the design notes for layout and styling. [System summary](SYSTEM_SUMMARY.md), [Design notes](design-system/ecosort-ai/MASTER.md)
