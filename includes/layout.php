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
  <script src="assets/js/pages.js" defer></script>
  <script src="assets/js/app.js" defer></script>
</head>
<body>
  <a class="skip-link" href="#main">Skip to content</a>
  <?php require __DIR__ . '/icons.php'; ?>

  <span id="page-label" class="sr-only" aria-live="polite"><?= htmlspecialchars($pageTitle, ENT_QUOTES, 'UTF-8') ?></span>

  <div class="app-shell">
    <header class="site-header">
      <a class="brand" href="scan.php" aria-label="EcoSort scan page"><span class="brand-mark"><svg class="icon" aria-hidden="true"><use href="#i-leaf"/></svg></span><span>EcoSort</span></a>
    </header>
    <main id="main" tabindex="-1"><noscript><div class="empty-state"><h1>EcoSort needs JavaScript</h1><p>Enable JavaScript to scan an item and browse the waste guide.</p></div></noscript></main>
    <nav id="bottom-nav" class="bottom-nav" aria-label="Main navigation">
      <a class="nav-link" href="scan.php"><svg class="icon" aria-hidden="true"><use href="#i-scan"/></svg>Scan</a>
      <a class="nav-link" href="waste-guide.php"><svg class="icon" aria-hidden="true"><use href="#i-book"/></svg>Guide</a>
    </nav>
  </div>

  <dialog id="guide-dialog" class="modal" aria-labelledby="guide-dialog-title"></dialog>
</body>
</html>
