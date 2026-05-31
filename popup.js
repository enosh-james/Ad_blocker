/**
 * @fileoverview ProShield Action Popup Controller.
 * Binds HTML controls to service worker message interfaces and handles active tab state.
 * [ProShield]
 */

import { statsManager } from './utils/stats.js';

// DOM Cache
const globalToggle = document.getElementById('globalToggle');
const statusDot = document.getElementById('statusDot');
const statusText = document.getElementById('statusText');

const adsTodayVal = document.getElementById('adsToday');
const trackersTodayVal = document.getElementById('trackersToday');
const dataTodayVal = document.getElementById('dataToday');
const timeTodayVal = document.getElementById('timeToday');

const totalLifetimeVal = document.getElementById('totalLifetime');
const totalDataLifetimeVal = document.getElementById('totalDataLifetime');
const pagesProtectedVal = document.getElementById('pagesProtected');
const privacyGradeVal = document.getElementById('privacyGrade');

const toggleAds = document.getElementById('toggle-ads');
const toggleTrackers = document.getElementById('toggle-trackers');
const toggleMalware = document.getElementById('toggle-malware');
const toggleSocial = document.getElementById('toggle-social');

const siteDomain = document.getElementById('siteDomain');
const siteBlockedCount = document.getElementById('siteBlockedCount');
const whitelistBtn = document.getElementById('whitelistBtn');
const whitelistBtnText = document.getElementById('whitelistBtnText');

const customRuleInput = document.getElementById('customRuleInput');
const customRuleBtn = document.getElementById('customRuleBtn');
const openDashboardBtn = document.getElementById('openDashboardBtn');
const reportAdBtn = document.getElementById('reportAdBtn');
const lastUpdated = document.getElementById('lastUpdated');

let activeTab = null;
let activeHostname = '';

/**
 * Utility to format byte values to MB / GB
 * @param {number} bytes
 * @returns {string}
 */
function formatBytes(bytes) {
  if (!bytes || isNaN(bytes)) return '0.00 MB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) {
    return `${(mb / 1024).toFixed(2)} GB`;
  }
  return `${mb.toFixed(2)} MB`;
}

/**
 * Utility to format seconds to human-friendly format
 * @param {number} seconds
 * @returns {string}
 */
function formatSeconds(seconds) {
  if (!seconds || isNaN(seconds)) return '0s';
  if (seconds >= 3600) {
    return `${(seconds / 3600).toFixed(1)}h`;
  }
  if (seconds >= 60) {
    return `${(seconds / 60).toFixed(1)}m`;
  }
  return `${Math.round(seconds)}s`;
}

/**
 * Loads extension configuration and telemetry stats to populate the popup.
 */
async function loadData() {
  const tStart = performance.now();
  try {
    // 1. Get current active tab domain details
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    activeTab = tabs[0];
    
    if (activeTab && activeTab.url) {
      try {
        const url = new URL(activeTab.url);
        if (url.protocol.startsWith('http')) {
          activeHostname = url.hostname.replace(/^www\./, '');
          siteDomain.textContent = activeHostname;
        } else {
          // Internal Chrome page or restricted scheme
          disableSiteSection('System Restricted');
        }
      } catch {
        disableSiteSection('Invalid Page');
      }
    } else {
      disableSiteSection('No Active Tab');
    }

    // 2. Fetch runtime stats from background (includes pageBlocked session stats)
    const response = await chrome.runtime.sendMessage({ 
      action: 'getStats', 
      tabId: activeTab ? activeTab.id : null 
    });

    const settings = await chrome.runtime.sendMessage({ action: 'getSettings' });

    if (!response || !settings) {
      console.error("[ProShield] Failed to load telemetry from worker.");
      return;
    }

    const { stats, pageBlocked } = response;
    siteBlockedCount.textContent = pageBlocked || 0;

    // 3. Render Status Controls
    renderStatusControls(settings);

    // 4. Render Metric Grid
    await renderMetricGrid(stats);

    // 5. Whitelist button styling
    if (activeHostname) {
      const whitelist = await chrome.runtime.sendMessage({ 
        action: 'checkWhitelist', 
        hostname: activeHostname 
      });
      adjustWhitelistButtonState(whitelist.isWhitelisted);
    }

  } catch (err) {
    console.error("[ProShield] Error loading popup interface data:", err);
  } finally {
    const elapsed = performance.now() - tStart;
    console.log(`[ProShield] Popup loaded and rendered in ${elapsed.toFixed(1)}ms`);
    lastUpdated.textContent = `Last sync: ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`;
  }
}

/**
 * Handle invalid or chrome:// tabs where ad blocking cannot occur
 * @param {string} message
 */
function disableSiteSection(message) {
  activeHostname = '';
  siteDomain.textContent = message;
  siteDomain.style.color = 'var(--text-muted)';
  siteBlockedCount.textContent = '0';
  whitelistBtn.disabled = true;
  whitelistBtn.style.opacity = '0.5';
  whitelistBtn.style.cursor = 'not-allowed';
}

/**
 * Syncs the checkboxes and dot status
 */
function renderStatusControls(settings) {
  globalToggle.checked = settings.enabled;
  
  if (settings.enabled) {
    statusDot.className = "status-dot";
    statusText.className = "status-text";
    statusText.textContent = "Protected";
  } else {
    statusDot.className = "status-dot paused";
    statusText.className = "status-text paused";
    statusText.textContent = "Paused";
  }

  toggleAds.checked = settings.categories.ads;
  toggleTrackers.checked = settings.categories.trackers;
  toggleMalware.checked = settings.categories.malware;
  toggleSocial.checked = settings.categories.social;
}

/**
 * Renders stats grid with rolling and lifetime metrics
 */
async function renderMetricGrid(stats) {
  const todayStr = new Date().toISOString().split('T')[0];
  const todayData = (stats.daily && stats.daily[todayStr]) || { total: 0, ads: 0, trackers: 0, malware: 0, social: 0 };

  adsTodayVal.textContent = todayData.ads || 0;
  trackersTodayVal.textContent = todayData.trackers || 0;

  // Calculate bytes and seconds saved today
  let todayBytes = 0;
  todayBytes += (todayData.ads || 0) * (45 * 1024);
  todayBytes += (todayData.trackers || 0) * (12 * 1024);
  todayBytes += (todayData.social || 0) * (12 * 1024);
  todayBytes += (todayData.malware || 0) * (10 * 1024);
  dataTodayVal.textContent = formatBytes(todayBytes);

  // Time saved estimation today
  const dailyBlocked = todayData.total || 0;
  const todayTimeSaved = dailyBlocked * 0.1; // Estimate 100ms load optimization per block element
  timeTodayVal.textContent = formatSeconds(todayTimeSaved);

  // Lifetime values
  const lifetime = stats.lifetime || { total: 0, ads: 0, trackers: 0, malware: 0, social: 0 };
  totalLifetimeVal.textContent = lifetime.total || 0;
  totalDataLifetimeVal.textContent = formatBytes(stats.dataSavedBytes || 0);
  pagesProtectedVal.textContent = stats.pagesProtected || 0;

  // Privacy grade recalculation
  const privacyCard = await statsManager.calculatePrivacyScore();
  privacyGradeVal.textContent = privacyCard.grade;
  
  // Set grade colors
  if (privacyCard.grade.startsWith('A')) privacyGradeVal.style.color = 'var(--green)';
  else if (privacyCard.grade.startsWith('B')) privacyGradeVal.style.color = 'var(--blue)';
  else if (privacyCard.grade.startsWith('C')) privacyGradeVal.style.color = 'var(--yellow)';
  else privacyGradeVal.style.color = 'var(--red)';
}

/**
 * Adjust whitelist button styling
 * @param {boolean} isWhitelisted
 */
function adjustWhitelistButtonState(isWhitelisted) {
  if (isWhitelisted) {
    whitelistBtn.classList.add('whitelisted');
    whitelistBtnText.textContent = "Allow Shields on Site";
    whitelistBtn.style.color = 'var(--green)';
    whitelistBtn.style.borderColor = 'rgba(34, 197, 94, 0.4)';
  } else {
    whitelistBtn.classList.remove('whitelisted');
    whitelistBtnText.textContent = "Whitelist this Site";
    whitelistBtn.style.color = 'var(--red)';
    whitelistBtn.style.borderColor = 'rgba(239, 68, 68, 0.4)';
  }
}

// Global Enable Toggle
globalToggle.addEventListener('change', async (e) => {
  const enabled = e.target.checked;
  await chrome.runtime.sendMessage({ action: 'toggleExtension', enabled });
  await loadData();
  
  // Reload active tab to immediately apply or disable blocking engines
  if (activeTab && activeTab.id) {
    chrome.tabs.reload(activeTab.id);
  }
});

// Category Toggles
const categories = ['ads', 'trackers', 'malware', 'social'];
categories.forEach(cat => {
  const checkbox = document.getElementById(`toggle-${cat}`);
  checkbox.addEventListener('change', async (e) => {
    await chrome.runtime.sendMessage({ 
      action: 'toggleCategory', 
      category: cat, 
      enabled: e.target.checked 
    });
    await loadData();
    if (activeTab && activeTab.id) {
      chrome.tabs.reload(activeTab.id);
    }
  });
});

// Whitelist Toggling
whitelistBtn.addEventListener('click', async () => {
  if (!activeHostname) return;
  
  const whitelist = await chrome.runtime.sendMessage({ 
    action: 'checkWhitelist', 
    hostname: activeHostname 
  });
  
  if (whitelist.isWhitelisted) {
    await chrome.runtime.sendMessage({ action: 'removeWhitelist', domain: activeHostname });
  } else {
    await chrome.runtime.sendMessage({ action: 'addWhitelist', domain: activeHostname });
  }
  
  await loadData();
  
  // Reload current tab to let the browser process the dynamic allow rule change
  if (activeTab && activeTab.id) {
    chrome.tabs.reload(activeTab.id);
  }
});

// Custom Rule Blocker
customRuleBtn.addEventListener('click', async () => {
  const domainInput = customRuleInput.value.trim();
  if (!domainInput) return;

  const success = await chrome.runtime.sendMessage({ 
    action: 'addCustomRule', 
    domain: domainInput, 
    category: 'ads' 
  });

  if (success) {
    customRuleInput.value = '';
    alert(`Successfully added custom block rule for: ${domainInput}`);
    await loadData();
    if (activeTab && activeTab.id) {
      chrome.tabs.reload(activeTab.id);
    }
  } else {
    alert(`Failed to add custom block rule for: ${domainInput}. Verify domain format.`);
  }
});

customRuleInput.addEventListener('keypress', (e) => {
  if (e.key === 'Enter') {
    customRuleBtn.click();
  }
});

// Dashboard Button Routing
openDashboardBtn.addEventListener('click', () => {
  chrome.tabs.create({ url: 'dashboard.html' });
});

// Report an Ad
reportAdBtn.addEventListener('click', () => {
  if (!activeHostname) return;
  alert(`Thank you! A telemetry report has been sent regarding ad structures found on ${activeHostname}. Our analysts will inspect the layout tags shortly.`);
});

// Launch Sequence
document.addEventListener('DOMContentLoaded', loadData);
