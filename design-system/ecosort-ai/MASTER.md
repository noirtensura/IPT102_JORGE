# EcoSort design

## Product and journeys

An educational waste-sorting assistant for students, households, and communities. Each screen supports one step in the photo-to-guidance workflow.

1. Landing → Scan → Scan Result → Overview.
2. Bottom navigation → History → search / material filter → record details.
3. Bottom navigation → Guide → check preparation tips and special handling.

## Sitemap

```text
Landing (landingpage.php; root redirects here)
  Start scanning → Scan (scan.php)
    Scan Result (scan-result.php)
      Continue to Overview (overview.php)
Bottom navigation, all app screens and viewport sizes:
  Scan | Overview | History | Guide
Record details / About (dialogs)
```

## Layout

- The landing carousel introduces scanning, checking the material, and saving results. It shows one card at a time with a five-second interval and previous, next, and pause controls. Start scanning remains available from the header.
- The scanner supports uploads, drag and drop, and a live camera preview. After selecting a photo, the primary action is Analyze photo. A secondary action opens manual material selection.
- The result page shows the photo, suggested material, model confidence when available, and preparation advice. Users can correct the material before saving.
- Overview: latest result in a white card with a full-width Scan Another Item action, followed by shortcuts to History and Guide.
- History shows saved scan counts by material, searchable and filterable results, record details, and a clear confirmation. The ranking covers all saved scans. The viewport determines how many records fit on each page.
- Guide cards open preparation instructions and special handling in dialogs. Search and the material filter stay on the guide screen.
- The header, content, and bottom navigation share one viewport-height grid. Navigation provides four labeled icon destinations, a pale blue active state, safe-area padding, and at least 44 px touch targets. About is available in the header.
- Screen changes focus the new h1 and open at the top. Browser back/forward and direct PHP URLs stay usable. Guide material links use waste-guide.php?material=plastic. Shared layout and view files keep the six screen entries consistent. analytics.php and legacy #analytics bookmarks redirect to History.

## Visual direction

Follow the supplied recycling UI reference: rounded pistachio section frames (`#93C572`), white content cards and form fields (`#FFFFFF`), forest-green headings and decorative icons (`#254D32`), and navy action buttons (`#244A73`). Use a pale neutral canvas, light borders, and subtle single shadows for separation. Secondary actions use blue outlines or text; selected controls use a pale blue tint. Destructive confirmations retain their red treatment. Use direct instructions and avoid repeated notices. Name the product EcoSort. The welcome card uses the sheet-4 illustration. Use native controls for file selection, material selection, disclosure, and dialogs.

Follow a clear hierarchy: page title, section or card title, instructions, action, then metadata. Keep one filled navy next action per workflow state. On a new result, Save to History leads; after saving, Continue to Overview leads. Start camera leads before permission, followed by Capture photo. Disabled actions are neutral. Keep content aligned within section frames and distinguish groups through spacing, white surfaces, and light borders.

| Token | Value / use |
|---|---|
| Canvas | `#F6F8F3` |
| Section frame | `#93C572` |
| Cards and forms | `#FFFFFF` |
| Body text | `#283E2E` |
| Muted text | `#354B31` on section frames; `#526458` in white cards |
| Primary action | `#244A73` with white text; `#1B3959` on hover |
| Headings and decorative icons | `#254D32` |
| Sage support areas | `#EAF2E4` |
| Selected action tint | `#EAF0F6` |
| Border | `#D8E3D2`; form borders `#69845B` |
| Card shadow | `0 8px 24px #254d3212` |
| Caution | `#93601f` |
| Error | `#af3430` |
| Type | Local Segoe UI / system sans-serif; 16 px body, 14 px supporting text, 12 px metadata |
| Heading scale | 32–40 px page titles; 28–32 px feature titles; 24 px sections; 18 px card titles |
| Corners | 12–14 px controls; 18–22 px panels |
| Spacing | Viewport-based spacing from 8 to 24 px, with compact groups on short screens |
| Motion | Short color transitions, analysis spinner, reduced-motion override |

Use text and material illustrations alongside color. Primary controls target at least 44 px. Inputs are 16 px on small phones. Use visible keyboard focus, labeled fields, live feedback, native dialog focus management, and a skip link. Decorative SVGs are hidden from assistive technology. Material rankings expose exact counts as text.

## State coverage

- Landing includes live links to the scanner, history, and guide.
- The scanner covers upload validation, live camera, capture, permission errors, analysis, and cancellation.
- Results cover suggested, uncertain, manual, and saved materials and the empty direct link.
- History covers fresh, populated, filtered, empty, and confirm-delete states.
- The guide covers all materials, detail dialogs, search results, and special handling.

The landing page opens first. Scanning, results, and the overview are separate screens. Results require an explicit Continue to Overview action. Repeating a scan replaces its dedicated result without saving automatically. Navigation cancels pending processing; previous hash bookmarks migrate to their named PHP URLs.

## Walkthrough motion

Use synchronized 600 ms full-width horizontal slides for the incoming and outgoing cards, with a smoothly resized carousel height. Keep outgoing cards inert and hidden from assistive technology, then hide them visually when their animation finishes. Retain previous, next, and pause controls. Cancel animations, playback, and size observations on navigation. Pause playback while a card has focus or the document is hidden. With reduced motion enabled, start with playback paused and switch cards without animation. Phone layouts use the same carousel and touch-sized controls as desktop.
