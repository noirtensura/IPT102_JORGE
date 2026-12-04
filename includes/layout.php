<?php
if (!isset($pageTitle)) {
    http_response_code(404);
    exit;
}
header('Permissions-Policy: camera=(self), microphone=()');
$apiOrigin = getenv('ECOSORT_API_ORIGIN') ?: 'http://127.0.0.1:8000';
if ($apiOrigin !== 'same-origin' && !preg_match('#^https?://(?:[a-z0-9.-]+|\[[a-f0-9:]+\])(?::[0-9]{1,5})?$#iD', $apiOrigin)) {
    $apiOrigin = 'http://127.0.0.1:8000';
}
$connections = "'self'";
if ($apiOrigin === 'same-origin') {
    $connections .= ' ws: wss:';
} else {
    $connections .= ' ' . $apiOrigin . ' ' . str_replace(['https://', 'http://'], ['wss://', 'ws://'], $apiOrigin);
}
?>
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="Identify waste from a photo and get material-specific sorting guidance.">
  <meta name="theme-color" content="#F6F8F3">
  <meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob:; worker-src 'self'; connect-src <?= htmlspecialchars($connections, ENT_QUOTES, 'UTF-8') ?>; object-src 'none'; base-uri 'self'">
  <meta name="ecosort-api" content="<?= htmlspecialchars($apiOrigin, ENT_QUOTES, 'UTF-8') ?>">
  <title><?= htmlspecialchars($pageTitle, ENT_QUOTES, 'UTF-8') ?> · EcoSort</title>
  <link rel="icon" href="assets/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="assets/css/styles.css">
  <?php if (is_file(__DIR__ . '/../assets/recognition/scanner.css')): ?>
  <link rel="stylesheet" href="assets/recognition/scanner.css">
  <?php endif; ?>
  <script src="assets/js/data.js" defer></script>
  <script src="assets/js/storage.js" defer></script>
  <script src="assets/js/pages.js" defer></script>
  <script src="assets/js/walkthrough.js" defer></script>
  <script src="assets/js/scanner.js" defer></script>
  <script src="assets/js/app.js" defer></script>
</head>
<body>
  <a class="skip-link" href="#main">Skip to content</a>
  <?php require __DIR__ . '/icons.php'; ?>

  <span id="page-label" class="sr-only" aria-live="polite">Welcome</span>

  <div class="app-shell">
    <header class="site-header">
      <a class="brand" href="landingpage.php" aria-label="EcoSort welcome page"><span class="brand-mark"><svg class="icon" aria-hidden="true"><use href="#i-leaf"/></svg></span><span>EcoSort</span></a>
      <button class="text-button" data-action="about">About EcoSort</button>
    </header>
    <main id="main" tabindex="-1"><noscript><div class="empty-state"><h1>EcoSort needs JavaScript</h1><p>Enable JavaScript to scan an item and browse the waste guide.</p></div></noscript></main>
    <nav id="bottom-nav" class="bottom-nav" aria-label="Main navigation" hidden>
      <a class="nav-link" href="scan.php"><svg class="icon" aria-hidden="true"><use href="#i-scan"/></svg>Scan</a>
      <a class="nav-link" href="overview.php"><svg class="icon" aria-hidden="true"><use href="#i-grid"/></svg>Overview</a>
      <a class="nav-link" href="history.php"><svg class="icon" aria-hidden="true"><use href="#i-history"/></svg>History</a>
      <a class="nav-link" href="waste-guide.php"><svg class="icon" aria-hidden="true"><use href="#i-book"/></svg>Guide</a>
    </nav>
  </div>

  <dialog id="about-dialog" class="modal" aria-labelledby="about-title">
    <div class="dialog-heading"><h2 id="about-title">About EcoSort</h2><button class="icon-button" data-action="close-dialog" aria-label="Close about EcoSort"><svg class="icon" aria-hidden="true"><use href="#i-close"/></svg></button></div>
    <p>The single-item scan suggests plastic, paper, metal, or glass in your browser. The multi-object scanner sends photos or camera frames to the AI service for detection and disposal guidance.</p>
    <p>Verify the material and check what your local collector accepts before recycling.</p>
    <button class="button primary full-width" data-action="close-dialog">Done</button>
  </dialog>
  <dialog id="record-dialog" class="modal" aria-labelledby="record-title"></dialog>
  <dialog id="guide-dialog" class="modal" aria-labelledby="guide-dialog-title"></dialog>
  <dialog id="clear-dialog" class="modal small-modal" aria-labelledby="clear-title">
    <div class="dialog-heading"><h2 id="clear-title">Clear history?</h2><button class="icon-button" data-action="close-dialog" aria-label="Cancel clearing history"><svg class="icon" aria-hidden="true"><use href="#i-close"/></svg></button></div>
    <p>This removes your saved scans and their photos from this browser.</p>
    <div class="button-row"><button class="button secondary" data-action="close-dialog" autofocus>Keep scans</button><button class="button danger" data-action="confirm-clear">Clear history</button></div>
  </dialog>
  <div id="toast" class="toast" role="status" aria-live="polite" aria-atomic="true" hidden></div>
</body>
</html>
