// Paste your deployed Cloudflare Worker origin here, without a trailing path.
// Example: https://lunarion-widgets.your-subdomain.workers.dev
window.LUNARION_API_BASE = 'https://lunarion-widgets.theturtleinwater.workers.dev';

// Where Princess HYPE's Wellp files load from. They're kept out of the public repo (see
// assets/wellp/NOTICE.txt): locally they come from assets/wellp/, live from the R2 bucket.
// Paste the bucket's public URL here, with a trailing slash.
window.WELLP_ASSETS = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? '/assets/wellp/' : 'https://pub-44943fc7826f44f08334b5c13e233ddd.r2.dev/';
