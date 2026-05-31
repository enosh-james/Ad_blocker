/**
 * @fileoverview ProShield MV3 Background Service Worker.
 * Handles installation, alarms, ruleset toggles, telemetry aggregation,
 * storage batching, dynamic badge counting, and runtime messaging.
 * [ProShield]
 */

import { storage } from './utils/storage.js';
import { statsManager } from './utils/stats.js';
import { rulesManager } from './utils/rules.js';

// Global transient state
const sessionTabBlocks = {}; // tabId -> count of items blocked on current page load
let dnrListenerRegistered = false;

// Default Constants
const DEFAULT_SETTINGS = {
  enabled: true,
  badgeCount: true,
  malwareNotifications: true,
  antiAdblockBypass: true,
  cosmeticFiltering: true,
  enabledStartup: true,
  categories: {
    ads: true,
    trackers: true,
    malware: true,
    social: true
  }
};

const DEFAULT_STATS = {
  lifetime: {
    total: 0,
    ads: 0,
    trackers: 0,
    malware: 0,
    social: 0
  },
  daily: {}, // YYYY-MM-DD -> { total, ads, trackers, malware, social }
  sites: {}, // hostname -> { blocked, ads, trackers, malware, social, dataSaved }
  pagesProtected: 0,
  totalLoadTime: 0,
  dataSavedBytes: 0,
  timeSavedSeconds: 0
};

/**
 * Calculates milliseconds until next midnight for alarm scheduling.
 * @returns {number} Timestamp
 */
function getNextMidnightTimestamp() {
  const now = new Date();
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
  return midnight.getTime();
}

/**
 * Updates the extension badge text and color for a specific tab ID.
 * @param {number} tabId
 */
async function updateBadgeForTab(tabId) {
  try {
    const settings = await storage.get('settings', DEFAULT_SETTINGS);
    if (!settings.enabled) {
      chrome.action.setBadgeText({ text: 'OFF', tabId });
      chrome.action.setBadgeBackgroundColor({ color: '#64748b', tabId }); // Grey
      return;
    }

    if (!settings.badgeCount) {
      chrome.action.setBadgeText({ text: '', tabId });
      return;
    }

    const count = sessionTabBlocks[tabId] || 0;
    let text = '';
    if (count > 0) {
      text = count >= 1000 ? `${(count / 1000).toFixed(1)}K` : `${count}`;
    }

    chrome.action.setBadgeText({ text, tabId });
    chrome.action.setBadgeBackgroundColor({ color: '#22c55e', tabId }); // Green
  } catch {
    // Suppress tab invalidation errors (tabs closed quickly)
  }
}

/**
 * Categorizes a matched DNR rule ID.
 * @param {number} ruleId
 * @param {string} rulesetId
 * @returns {Promise<string|null>} Category (ads, trackers, malware, social)
 */
async function getCategoryForRule(ruleId, rulesetId) {
  if (rulesetId && ['ads', 'trackers', 'malware', 'social'].includes(rulesetId)) {
    return rulesetId;
  }

  // Check dynamic rules metadata
  if (ruleId >= 100000 && ruleId < 200000) {
    const customRules = await storage.get('customRules', []);
    const match = customRules.find(r => r.id === ruleId);
    return match ? match.category : 'ads';
  }

  return null;
}

/**
 * Orchestrates declarativeNetRequest matching stats pipeline.
 */
function registerDnrRuleMatchedListener() {
  if (dnrListenerRegistered) return;

  // declarativeNetRequest.onRuleMatchedDebug is available unpacked or in enterprise
  if (chrome.declarativeNetRequest.onRuleMatchedDebug) {
    chrome.declarativeNetRequest.onRuleMatchedDebug.addListener(async (info) => {
      try {
        const { rule, request } = info;
        if (!rule || !request) return;

        // Skip whitelist allow rules
        if (rule.ruleId >= 200000) return;

        const category = await getCategoryForRule(rule.ruleId, rule.rulesetId);
        if (!category) return;

        const url = new URL(request.url);
        const hostname = url.hostname.replace(/^www\./, '');
        const todayStr = new Date().toISOString().split('T')[0];

        // 1. Transient Tab Session Counter
        const tabId = request.tabId;
        if (tabId && tabId !== -1) {
          sessionTabBlocks[tabId] = (sessionTabBlocks[tabId] || 0) + 1;
          updateBadgeForTab(tabId);
        }

        // 2. Estimate savings size
        const bytes = statsManager.estimateDataSaved(request.type, category);

        // 3. Batch storage updates
        const updates = {};
        updates['stats.lifetime.total'] = 1;
        updates[`stats.lifetime.${category}`] = 1;
        updates[`stats.daily.${todayStr}.total`] = 1;
        updates[`stats.daily.${todayStr}.${category}`] = 1;
        
        updates[`stats.sites.${hostname}.blocked`] = 1;
        updates[`stats.sites.${hostname}.${category}`] = 1;
        updates[`stats.sites.${hostname}.dataSaved`] = bytes;

        updates['stats.dataSavedBytes'] = bytes;

        await storage.batchIncrement(updates);

        // 4. Desktop notifications for high risk malware blocks
        if (category === 'malware') {
          const settings = await storage.get('settings', DEFAULT_SETTINGS);
          if (settings.malwareNotifications) {
            chrome.notifications.create({
              type: 'basic',
              iconUrl: 'icons/icon48.png',
              title: 'ProShield Threat Blocked',
              message: `Malicious resource blocked on ${hostname}: ${url.pathname.substring(0, 30)}...`,
              priority: 1
            });
          }
        }
      } catch (err) {
        // Safe catch-all for URL parses
      }
    });
    dnrListenerRegistered = true;
    console.log("[ProShield] declarativeNetRequest logger initialized.");
  }
}

// 1. Extension Install Handler
chrome.runtime.onInstalled.addListener(async (details) => {
  console.log(`[ProShield] Installed details: ${details.reason}`);

  // Create default storage schemas if not present
  const settings = await storage.get('settings');
  if (!settings) {
    await storage.set('settings', DEFAULT_SETTINGS);
  }

  const stats = await storage.get('stats');
  if (!stats) {
    await storage.set('stats', DEFAULT_STATS);
  }

  const whitelist = await storage.get('whitelist');
  if (!whitelist) {
    await storage.set('whitelist', []);
  }

  const customRules = await storage.get('customRules');
  if (!customRules) {
    await storage.set('customRules', []);
  }

  // Force storage sync immediately
  await storage.flush();

  // Create midnight rotation alarm
  chrome.alarms.create('dailyReset', {
    when: getNextMidnightTimestamp(),
    periodInMinutes: 1440 // Daily
  });

  registerDnrRuleMatchedListener();
});

// Start listening immediately on startup
chrome.runtime.onStartup.addListener(() => {
  registerDnrRuleMatchedListener();
});

// Sync database caches right before engine suspend
chrome.runtime.onSuspend.addListener(() => {
  console.log("[ProShield] Engine suspending. Flushing batched logs...");
  storage.flush();
});

// 2. Midnight Alarm handler
chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === 'dailyReset') {
    console.log("[ProShield] Alarm triggered: Midnight rotation.");
    
    // Prune daily stats older than 30 days to optimize browser storage constraints
    try {
      const stats = await storage.get('stats', DEFAULT_STATS);
      if (stats && stats.daily) {
        const dates = Object.keys(stats.daily).sort();
        if (dates.length > 30) {
          const obsoleteDates = dates.slice(0, dates.length - 30);
          for (const obs of obsoleteDates) {
            delete stats.daily[obs];
          }
          await storage.set('stats', stats);
          await storage.flush();
        }
      }
    } catch (err) {
      console.error("[ProShield] Failed to prune obsolete telemetry:", err);
    }
  }
});

// 3. Page Reset listeners
chrome.tabs.onActivated.addListener(({ tabId }) => {
  updateBadgeForTab(tabId);
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === 'loading') {
    sessionTabBlocks[tabId] = 0;
    updateBadgeForTab(tabId);
  }
});

// 4. Message Interface Route mapping
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const handleMessage = async () => {
    switch (message.action) {
      case 'getStats': {
        const stats = await storage.get('stats', DEFAULT_STATS);
        // Include session blocked for popup context representation
        const tabId = message.tabId;
        const pageBlocked = tabId ? (sessionTabBlocks[tabId] || 0) : 0;
        return { stats, pageBlocked };
      }

      case 'getSettings': {
        return await storage.get('settings', DEFAULT_SETTINGS);
      }

      case 'toggleExtension': {
        const { enabled } = message;
        
        const settings = await storage.get('settings', DEFAULT_SETTINGS);
        settings.enabled = enabled;
        await storage.set('settings', settings);

        // Adjust active declarativeNetRequest sets
        const rulesets = ['ads', 'trackers', 'malware', 'social'];
        if (enabled) {
          const toEnable = rulesets.filter(id => settings.categories[id]);
          const toDisable = rulesets.filter(id => !settings.categories[id]);
          await chrome.declarativeNetRequest.updateEnabledRulesets({
            enableRulesetIds: toEnable,
            disableRulesetIds: toDisable
          });

          // Re-arm all custom dynamic block rules
          const customRules = await storage.get('customRules', []);
          if (customRules.length > 0) {
            const rulesToAdd = customRules.map(r => ({
              id: r.id,
              priority: 2,
              action: { type: 'block' },
              condition: {
                urlFilter: `||${r.domain}^`,
                resourceTypes: ['script', 'image', 'sub_frame', 'xmlhttprequest', 'ping', 'other']
              }
            }));
            await chrome.declarativeNetRequest.updateDynamicRules({
              addRules: rulesToAdd
            });
          }

          chrome.action.setBadgeBackgroundColor({ color: '#22c55e' });
        } else {
          await chrome.declarativeNetRequest.updateEnabledRulesets({
            disableRulesetIds: rulesets
          });

          // Clear custom block rules from Chrome's active engine to prevent pause leaks
          const customRules = await storage.get('customRules', []);
          if (customRules.length > 0) {
            const ruleIdsToRemove = customRules.map(r => r.id);
            await chrome.declarativeNetRequest.updateDynamicRules({
              removeRuleIds: ruleIdsToRemove
            });
          }

          chrome.action.setBadgeBackgroundColor({ color: '#64748b' });
        }
        await storage.flush();
        return { success: true };
      }

      case 'toggleCategory': {
        const { category, enabled } = message;
        const settings = await storage.get('settings', DEFAULT_SETTINGS);
        settings.categories[category] = enabled;
        await storage.set('settings', settings);

        if (settings.enabled) {
          if (enabled) {
            await chrome.declarativeNetRequest.updateEnabledRulesets({ enableRulesetIds: [category] });
          } else {
            await chrome.declarativeNetRequest.updateEnabledRulesets({ disableRulesetIds: [category] });
          }
        }
        await storage.flush();
        return { success: true };
      }

      case 'addCustomRule': {
        const { domain, category } = message;
        const success = await rulesManager.addDynamicRule(domain, category);
        
        // Prevent blocking while globally paused: remove rule from active Chrome engine if disabled
        const settings = await storage.get('settings', DEFAULT_SETTINGS);
        if (!settings.enabled && success) {
          const cleanDomain = rulesManager.sanitizeDomain(domain);
          const customRules = await storage.get('customRules', []);
          const matched = customRules.find(r => r.domain === cleanDomain);
          if (matched) {
            await chrome.declarativeNetRequest.updateDynamicRules({
              removeRuleIds: [matched.id]
            });
          }
        }
        
        await storage.flush();
        return { success };
      }

      case 'removeCustomRule': {
        const { ruleId } = message;
        const success = await rulesManager.removeDynamicRule(ruleId);
        await storage.flush();
        return { success };
      }

      case 'addWhitelist': {
        const { domain } = message;
        const success = await rulesManager.addWhitelistDomain(domain);
        await storage.flush();
        return { success };
      }

      case 'removeWhitelist': {
        const { domain } = message;
        const success = await rulesManager.removeWhitelistDomain(domain);
        await storage.flush();
        return { success };
      }

      case 'clearStats': {
        await storage.set('stats', DEFAULT_STATS);
        await storage.flush();
        // Clear runtime state
        Object.keys(sessionTabBlocks).forEach(key => delete sessionTabBlocks[key]);
        // Sync badge on active tabs
        const activeTabs = await chrome.tabs.query({ active: true });
        for (const t of activeTabs) {
          updateBadgeForTab(t.id);
        }
        return { success: true };
      }

      case 'exportStats': {
        return await storage.exportAll();
      }

      case 'checkWhitelist': {
        const { hostname } = message;
        const isWhitelisted = await rulesManager.isWhitelisted(hostname);
        const settings = await storage.get('settings', DEFAULT_SETTINGS);
        return { isWhitelisted, enabled: settings.enabled };
      }

      case 'reportTelemetry': {
        const { hiddenCount, loadTime, hostname } = message.data;
        
        // 1. Pages Protected count
        await storage.increment('stats.pagesProtected', 1);

        // 2. Rolling load average & saved calculations
        const stats = await storage.get('stats', DEFAULT_STATS);
        const count = stats.pagesProtected || 1;
        const currentSum = (stats.totalLoadTime || 0) * (count - 1);
        const newAvg = (currentSum + loadTime) / count;
        
        stats.totalLoadTime = parseFloat(newAvg.toFixed(3));
        
        // Add 1.5 seconds average latency improvement saved per page visited
        stats.timeSavedSeconds = (stats.timeSavedSeconds || 0) + 1.5;
        
        // Also accumulate cosmetic blocks into host site analytics
        if (hiddenCount > 0) {
          if (!stats.sites[hostname]) {
            stats.sites[hostname] = { blocked: 0, ads: 0, trackers: 0, malware: 0, social: 0, dataSaved: 0 };
          }
          stats.sites[hostname].blocked = (stats.sites[hostname].blocked || 0) + hiddenCount;
          stats.sites[hostname].ads = (stats.sites[hostname].ads || 0) + hiddenCount;
          
          stats.lifetime.total += hiddenCount;
          stats.lifetime.ads += hiddenCount;

          const todayStr = new Date().toISOString().split('T')[0];
          if (!stats.daily[todayStr]) {
            stats.daily[todayStr] = { total: 0, ads: 0, trackers: 0, malware: 0, social: 0 };
          }
          stats.daily[todayStr].total += hiddenCount;
          stats.daily[todayStr].ads += hiddenCount;
        }

        await storage.set('stats', stats);
        await storage.flush();

        // Increment tab blocks for the active session count
        const senderTabId = sender.tab ? sender.tab.id : null;
        if (senderTabId && hiddenCount > 0) {
          sessionTabBlocks[senderTabId] = (sessionTabBlocks[senderTabId] || 0) + hiddenCount;
          updateBadgeForTab(senderTabId);
        }

        return { success: true };
      }

      default:
        return { error: 'Unknown message action' };
    }
  };

  handleMessage().then(sendResponse);
  return true; // Keep message channel open for asynchronous responses
});

// Initialize listeners on module load
registerDnrRuleMatchedListener();
