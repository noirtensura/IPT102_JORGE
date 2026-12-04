# EcoSort AI

EcoSort helps you identify waste and find how to recycle it and where it goes. Open **Scan** for the live camera or a photo upload, or **Guide** to look up a material directly.

## Run locally

Start Apache in XAMPP and open **http://localhost/IPT_JORGE/**. Run the detection service and build the React scanner using the steps below. Camera access requires permission and localhost or HTTPS.

### Scanner setup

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

Start the backend in a separate terminal and open **Scan** in the running PHP app. The frontend is served by Apache. During development, `npm.cmd --prefix frontend run dev` rebuilds the React assets when files change.

```powershell
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --ws websockets --ws-max-size 2097152 --ws-max-queue 1
```

Start **Live camera** and hold one item in view. A box follows the detected item in the live feed and shows its name and the model's confidence. If the scanner sees several items, leave only one in view. Select **View result** to see the detected item, **Where it goes**, and **How to recycle** together. **Upload photo** accepts one JPEG, PNG, or WebP containing one or more items. **Analyze photo** shows the confidence and guidance for each detected item. Use **Change item or material** to correct a result. Check what your barangay, LGU, or local collector accepts.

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
| `GET /api/health` | Model and verifier availability, class count, and threshold. `robot_bottle_check_loaded` reports whether the Robot-trained bottle check is active. Returns `503` if detector initialization failed. |
| `GET /api/classes` | Model labels, class IDs, manual guides, and unsupported material information. |
| `POST /api/detect` | Raw JPEG, PNG, or WebP bytes with the matching `Content-Type`. Up to 10 MiB, 40 megapixels, and 64 to 12,000 pixels per side. |
| `GET /api/recycling/{class_name}` | Disposal and reuse guidance for an exact model label or manual key. |
| `WS /ws/detect` | Send one binary JPEG frame up to 2 MiB. Wait for its JSON response before sending the next frame. Idle connections close after 15 seconds. |

Detection responses include image dimensions after EXIF orientation, processing time in milliseconds, status, image quality warnings, and per-object class IDs, names, confidence and recommendations. `confidence_source` identifies the source of the score. A `visual_check` score comes from a focused check of the object crop. The scanner shows item-specific guidance with a confident match and general sorting guidance with a tentative match. `box` is `[left, top, right, bottom]` in oriented image pixels. The default inference size is 640 × 640 and the detector uses class-aware non-maximum suppression. The REST API returns `413` for oversize input, `415` for an unsupported format, `422` for unreadable input, and `429` while the inference worker is busy. Camera frames receive structured errors where the connection can stay open.

```powershell
curl.exe -H "Content-Type: image/jpeg" --data-binary "@scripts/tests/fixtures/metal.jpg" http://127.0.0.1:8000/api/detect
```

Visit **http://127.0.0.1:8000/docs** for the REST schema. The scanner processes images in memory and uses no database or paid API.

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

## Pages

| Screen | URL path |
|---|---|
| Scan | `scan.php` |
| Guide | `waste-guide.php` |

The root and former page addresses redirect to **Scan**. To link to a specific guide, use a URL such as `waste-guide.php?material=glass`.

## Verification

Run the browser checks with Apache running, Node.js 22 or later, and Chrome or Edge installed.

```powershell
node scripts/tests/run.mjs
node scripts/tests/run.mjs http://127.0.0.1/IPT_JORGE/ --screenshots
```

The browser checks cover navigation, live box positioning and confidence updates, multiple-detection rejection, single-item guidance, and releasing the camera. By default they use a test camera and simulated detector responses. The optional `--screenshots` flag writes current views to `artifacts/`.

Run the following with Apache and the Python service running to verify YOLO uploads, WebSocket camera transport, and scanner controls. The evaluator scores detections at the configured confidence threshold using one-to-one class and IoU matches on a small set of hand-labeled household photos. Use `--labels` to evaluate a larger labeled set with the same JSON format.

```powershell
.\.venv\Scripts\python.exe -m backend.tests.smoke
.\.venv\Scripts\python.exe -m backend.tests.evaluate
node scripts/tests/run.mjs --recognition
```

Set `ECOSORT_TEST_CIGARETTE_PHOTO` or `ECOSORT_TEST_BANANA_PHOTO` to the path of an authorized JPEG to run that label check over upload and WebSocket as part of `backend.tests.smoke`.

At the default 0.60 confidence threshold and 0.50 IoU, the six-photo CPU run produced four true positives, zero false positives, and one false negative. Precision was 1.00, recall was 0.80, F1 was 0.89, and median inference time was 130 ms. The crumpled paper photo produced tentative matches. These samples check the integration and cannot establish general accuracy or rule out overlap with the publisher’s undistributed training data.

## TACO training data

Prepare the reviewed TACO annotations and download photos whose labeled objects can all be mapped to EcoSort classes. The converter keeps the detector’s class IDs, creates fixed train, validation, and test splits by photo, and caches the photos under `backend/data/taco`. TACO is an outdoor litter dataset. Its held-out split measures performance on matching TACO classes, so also check close-up household photos before promoting a fine-tuned checkpoint. [TACO project and attribution](https://github.com/pedropro/TACO) · [Dataset paper](https://arxiv.org/abs/2003.06975)

```powershell
.\.venv\Scripts\python.exe -m backend.prepare_taco
.\.venv\Scripts\yolo.exe detect train model=backend/models/best.pt data=backend/data/taco/dataset.yaml project=backend/data/taco name=trial device=cpu workers=0 epochs=1 imgsz=320 batch=8
.\.venv\Scripts\yolo.exe detect val model=backend/models/best.pt data=backend/data/taco/dataset.yaml split=test device=cpu workers=0 imgsz=640 plots=False project=backend/data/taco name=baseline-test
.\.venv\Scripts\yolo.exe detect val model=backend/data/taco/trial/weights/best.pt data=backend/data/taco/dataset.yaml split=test device=cpu workers=0 imgsz=640 plots=False project=backend/data/taco name=trial-test
```

The local run prepared 176 photos, with 140 for training and 18 each for validation and testing. On the held-out test split, the verified release model scored 0.0916 mAP50–95. The one-epoch trial scored 0.0674, and a two-epoch trial with the backbone frozen scored 0.0844. The scanner uses the verified release model.

## Robot Trash Detector bottle check

EcoSort uses a bottle classifier trained on 527 labeled crops from the Robot Trash Detector v1 Merge Dataset by the temiloluwa-xqykj workspace, licensed CC BY 4.0. For a confident plastic-packet detection, YOLO checks the object again at a closer scale. It uses a lower score threshold when the Robot-trained classifier also identifies a bottle. The smaller classifier matched 7 of 13 labeled bottle crops and made one false bottle match in its crop test. The combined check corrected the crushed bottle in EcoSort's two-object photo. [Robot Trash Detector dataset](https://universe.roboflow.com/temiloluwa-xqykj/robot-trash-detector-fcleh/dataset/1)

To regenerate the small verifier from an extracted export, run the following command with the verified CLIP assets installed. The exported photos and labels stay local.

```powershell
.\.venv\Scripts\python.exe -m backend.train_robot_bottle 'Robot Trash Detector.v1-merge-dataset.yolov11'
```

See the system summary for implementation details and the design notes for layout and styling. [System summary](SYSTEM_SUMMARY.md), [Design notes](design-system/ecosort-ai/MASTER.md)
