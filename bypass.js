/**
 * @fileoverview ProShield MAIN World Anti-Adblock Bypass.
 * Executes natively in the page context. Bypasses strict Content Security Policies (CSP)
 * since it is loaded natively as an extension content script without inline tag injection.
 * [ProShield]
 */

(() => {
  let disarmed = false;

  // Intercept disarm event from Isolated World
  window.addEventListener('proshield-disarm', () => {
    disarmed = true;
    // Restore properties to standard defaults if needed
    try {
      delete window.canRunAds;
      delete window.BlockAdBlock;
      delete window.Sniffer;
      delete window.adblock;
      delete window.adBlockEnabled;
      delete window.hasAdBlocker;
    } catch {
      // Ignore if unconfigurable
    }
  });

  /**
   * Initializes context overrides before page scripts run.
   */
  function applyBypass() {
    if (disarmed) return;

    try {
      // Native variable spoofing
      window.canRunAds = true;
      
      // Google AdSense mock bypass
      const mockAdSense = {
        push: function(args) { 
          try { 
            if (typeof args === 'object' && args.onload) {
              args.onload();
            } 
          } catch {}
        },
        loaded: true,
        cmd: []
      };
      
      // Define adsbygoogle proxy
      Object.defineProperty(window, 'adsbygoogle', {
        get: () => {
          if (disarmed) return undefined;
          return mockAdSense;
        },
        set: () => {},
        configurable: true
      });

      // BlockAdBlock / AdBlock bypass traps
      const noop = () => {};
      const mockBlockAdBlock = function() {
        this.setOption = noop;
        this.on = (event, callback) => {
          if (event === 'notDetected') {
            setTimeout(() => { if (!disarmed) callback(); }, 50);
          }
          return this;
        };
        this.onDetected = noop;
        this.onNotDetected = (cb) => { 
          setTimeout(() => { if (!disarmed) cb(); }, 50); 
          return this; 
        };
        this.check = noop;
      };
      window.BlockAdBlock = mockBlockAdBlock;
      window.Sniffer = { AdBlock: false };

      // Preemptively spoof standard flag variables
      window.adblock = false;
      window.adBlockEnabled = false;
      window.hasAdBlocker = false;
    } catch (err) {
      console.warn("[ProShield] Main world bypass initialization halted:", err);
    }
  }

  // Execute immediately at document_start
  applyBypass();
})();
