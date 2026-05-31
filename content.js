/**
 * @fileoverview ProShield Content Script.
 * Executes at document_start to inject cosmetic filters, override anti-adblockers,
 * and record precise performance metrics for reporting to background.js.
 * [ProShield]
 */

(() => {
  const SELECTORS = [
    'div[id*="ad"]', 'div[class*="ad-"]', 'div[class*="-ad"]',
    'div[id*="banner"]', '[class*="advertisement"]',
    '[id*="sponsor"]', '[class*="sponsored"]',
    'iframe[src*="doubleclick"]', 'iframe[src*="googlesyndication"]',
    'div[class*="dfp-"]', '[data-ad-slot]', '[data-google-query-id]',
    'ins.adsbygoogle', '[id*="google_ads_iframe_"]', '.ad-placeholder',
    '[class*="promoted-"]', '[class*="native-ad"]'
  ];

  let cosmeticStyleElement = null;

  /**
   * Safe helper to execute a callback when the DOM documentElement or head becomes available.
   * Prevents null pointer errors when document_start content scripts load before nodes are constructed.
   * @param {Function} callback
   */
  function runWhenDocumentElementAvailable(callback) {
    if (document.head || document.documentElement) {
      callback();
      return;
    }

    const observer = new MutationObserver((_, obs) => {
      if (document.head || document.documentElement) {
        obs.disconnect();
        callback();
      }
    });

    observer.observe(document, { childList: true, subtree: true });
  }

  /**
   * Aggressively injects CSS into the page DOM to hide ads.
   */
  function injectCosmeticFilters() {
    runWhenDocumentElementAvailable(() => {
      try {
        const css = SELECTORS.map(sel => `${sel} { display: none !important; opacity: 0 !important; pointer-events: none !important; height: 0 !important; width: 0 !important; }`).join('\n');
        
        cosmeticStyleElement = document.createElement('style');
        cosmeticStyleElement.id = "proshield-cosmetic-sheet";
        cosmeticStyleElement.textContent = css;
        
        const parent = document.head || document.documentElement;
        if (parent) {
          parent.appendChild(cosmeticStyleElement);
        }
      } catch (err) {
        console.error("[ProShield] Failed to inject cosmetic filters:", err);
      }
    });
  }



  /**
   * Scans DOM to count how many visual ad elements were intercepted.
   * @returns {number}
   */
  function countBlockedElements() {
    let matchCount = 0;
    for (const sel of SELECTORS) {
      try {
        const matches = document.querySelectorAll(sel);
        matchCount += matches.length;
      } catch {
        // Safe skip on selectors containing unrecognized vendor attributes
      }
    }
    return matchCount;
  }

  /**
   * Extracts page performance load timing and sends to background worker.
   */
  function reportPageTelemetry() {
    // Wait slightly to ensure navigation measurements are fully finalized by browser
    setTimeout(() => {
      try {
        const [nav] = performance.getEntriesByType('navigation');
        const loadTimeSec = nav ? nav.duration / 1000 : 0;
        const hiddenCount = countBlockedElements();

        chrome.runtime.sendMessage({
          action: "reportTelemetry",
          data: {
            hiddenCount,
            loadTime: loadTimeSec,
            hostname: window.location.hostname
          }
        });
      } catch (err) {
        console.error("[ProShield] Failed to collect telemetry:", err);
      }
    }, 300);
  }

  // Self-Starting Sequence
  function init() {
    // Ask background if we should apply shield blockers to this domain
    chrome.runtime.sendMessage({
      action: "checkWhitelist",
      hostname: window.location.hostname
    }, (response) => {
      if (chrome.runtime.lastError) return;

      const { isWhitelisted, enabled } = response || { isWhitelisted: false, enabled: true };
      
      if (!enabled || isWhitelisted) {
        console.log(`[ProShield] Shields disarmed on ${window.location.hostname} (whitelisted or globally paused).`);
        
        // Signal MAIN world anti-adblock bypass to disarm
        document.documentElement.setAttribute('data-proshield-disabled', 'true');
        window.dispatchEvent(new CustomEvent('proshield-disarm'));
        
        // Remove style node if already loaded
        if (cosmeticStyleElement && cosmeticStyleElement.parentNode) {
          cosmeticStyleElement.parentNode.removeChild(cosmeticStyleElement);
        }
        return;
      }

      console.log(`[ProShield] Shields armed on ${window.location.hostname}.`);
    });

    // Run styling immediately to suppress rendering flicker
    injectCosmeticFilters();

    // Trigger telemetry reporting when page loading resolves
    if (document.readyState === 'complete') {
      reportPageTelemetry();
    } else {
      window.addEventListener('load', reportPageTelemetry);
    }
  }

  init();
})();
