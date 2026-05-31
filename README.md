# ProShield Ad Blocker Extension

ProShield is a production-grade, enterprise-ready Manifest V3 ad blocker and privacy shield Chrome extension. It is designed to aggressively block advertisements, trackers, malvertising, and social media pixels using highly optimized, declarativeNetRequest rulesets, high-frequency storage micro-batching, and CSP-compliant script injection.

---

## 🚀 Key Features

* **Advanced Blocking Engine:** Uses native Manifest V3 `declarativeNetRequest` for high-performance network filtering with zero JS execution overhead on critical paths.
* **80+ Built-in Rules:** Aggressively filters:
  * **Ads:** Google AdSense, DoubleClick, AppNexus, Amazon Ads, Media.net, Taboola, and more.
  * **Trackers:** Facebook Pixel, Google Analytics, Hotjar, Mixpanel, Segment, Amplitude, and mouse tracking heatmaps.
  * **Malware & Miners:** Known phishing links, malvertising networks, and in-browser cryptominers (like Coinhive variants).
  * **Social Trackers:** LinkedIn Insight, TikTok Pixel, Snapchat, Twitter, and Pinterest conversion tags.
* **High-Performance Write Batching:** Implements an in-memory cache and write-batching queue (`utils/storage.js`) to flush telemetry stats to `chrome.storage.local` only when 50 events accumulate or after a 2-second debounce. This prevents hitting Chrome's `MAX_WRITE_OPERATIONS_PER_MINUTE` limit.
* **Pure SVG Trigonometric Charts:** The administration dashboard renders high-definition charts (7-Day Line Trend & Category Donut segment charts) purely mathematically using raw SVG elements and coordinate math without relying on external heavy chart libraries.
* **CSP-Compliant Anti-Adblock Bypass:** Utilizes Cross-World Script Segregation. Overrides and mocks signature anti-adblock variables (such as `window.canRunAds`, `window.adsbygoogle`, and `BlockAdBlock` traps) inside the `MAIN` world context (`bypass.js`) natively without injecting inline `<script>` tags, making it compliant with pages using strict Content Security Policies.
* **Standard-Compliant Whitelisting:** Leverages the `"allowAllRequests"` action restricted to `["main_frame", "sub_frame"]` resource types to safely pause blocking engines on approved domains without causing Chrome engine runtime crashes.

---

## 📂 Project Structure

```
ad_blocker/
├── manifest.json         # Extension Manifest V3 configuration
├── background.js         # Core background telemetry router & state manager
├── content.js            # Isolated-world cosmetic stylesheet hiding & telemetry report
├── bypass.js             # Main-world anti-adblock spoofs & signature bypass
├── popup.html            # Action popup UI (360px wide, dark-themed)
├── popup.js              # Popup script binding and tab-specific whitelist trigger
├── dashboard.html        # Interactive administration panel UI
├── dashboard.js          # Dashboard controller & pure SVG graph engines
├── icons/                # Extension PNG icon formats (16px, 48px, 128px)
├── rules/                # Static rule JSON specifications
│   ├── ads.json
│   ├── trackers.json
│   ├── malware.json
│   └── social.json
└── utils/                # High-performance utility modules
    ├── storage.js        # Cached write-batching storage manager
    ├── stats.js          # Metrics aggregator & carbon/load-time converter
    └── rules.js          # Dynamic/allow rules controller & re-indexer
```

---

## 🛠️ Installation & Setup

1. **Clone or Download** this repository.
2. Open **Google Chrome** and navigate to `chrome://extensions/`.
3. Enable **Developer Mode** by toggling the switch in the top-right corner.
4. Click the **Load unpacked** button in the top-left corner.
5. In the file picker, select the project directory:
   `ad_blocker/`
6. The extension is now loaded! Pin **ProShield** to your toolbar to get started.

---

## 📊 View Dashboard & Statistics

* Open the Action Popup from your Chrome toolbar to view real-time blocked counts, estimated data, and time saved.
* Click the **View Full Dashboard** button in the popup to open the full administration page. There, you can:
  * View trend charts and a category distribution breakdown.
  * Audit the top 10 blocked domains and their risk levels.
  * Add custom block domains or whitelist corporate sites.
  * Adjust notifications, cosmetic filters, and bulk rules settings.
  * Export telemetry analytics as JSON or CSV.

---

## 🛡️ License

This project is open-source and ready for enterprise customization. Made with 🛡️ by ProShield.
