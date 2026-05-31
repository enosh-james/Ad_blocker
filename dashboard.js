/**
 * @fileoverview ProShield Management Dashboard Controller.
 * Manages administrative sub-views, renders pure SVG trend/donut charts,
 * operates list managers, and synchronizes settings with background processes.
 * [ProShield]
 */

import { statsManager } from './utils/stats.js';

// DOM Cache
const menuItems = document.querySelectorAll('.menu-item');
const views = document.querySelectorAll('.view');

// Metrics DOM elements
const valLifetimeAds = document.getElementById('val-lifetime-ads');
const valLifetimeTrackers = document.getElementById('val-lifetime-trackers');
const valDataSaved = document.getElementById('val-data-saved');
const valTimeSaved = document.getElementById('val-time-saved');
const valCo2Saved = document.getElementById('val-co2-saved');
const valPrivacyGrade = document.getElementById('val-privacy-grade');

const perfLoadImprovement = document.getElementById('perf-load-improvement');
const perfAvgBlocked = document.getElementById('perf-avg-blocked');

// Subscores progress elements
const scoreTracking = document.getElementById('score-tracking');
const barTracking = document.getElementById('bar-tracking');
const scoreMalware = document.getElementById('score-malware');
const barMalware = document.getElementById('bar-malware');
const scoreSocial = document.getElementById('score-social');
const barSocial = document.getElementById('bar-social');
const valBlockedRatio = document.getElementById('val-blocked-ratio');
const barBlockedRatio = document.getElementById('bar-blocked-ratio');

// Tables and Charts wrappers
const topSitesTableBody = document.querySelector('#topSitesTable tbody');
const trendChartWrapper = document.getElementById('trendChartWrapper');
const donutChartWrapper = document.getElementById('donutChartWrapper');

// Rules and Whitelists elements
const whitelistList = document.getElementById('whitelistList');
const whitelistDomainInput = document.getElementById('whitelistDomainInput');
const addWhitelistBtn = document.getElementById('addWhitelistBtn');

const customRulesList = document.getElementById('customRulesList');
const customBlockInput = document.getElementById('customBlockInput');
const addCustomBlockBtn = document.getElementById('addCustomBlockBtn');

const importRulesFileInput = document.getElementById('importRulesFileInput');
const importRulesBtn = document.getElementById('importRulesBtn');
const exportRulesBtn = document.getElementById('exportRulesBtn');

// Settings items
const setStartup = document.getElementById('set-startup');
const setBadge = document.getElementById('set-badge');
const setNotifications = document.getElementById('set-notifications');
const setBypass = document.getElementById('set-bypass');
const setCosmetic = document.getElementById('set-cosmetic');

const bulkBlockArea = document.getElementById('bulkBlockArea');
const bulkBlockSaveBtn = document.getElementById('bulkBlockSaveBtn');

const exportJsonBtn = document.getElementById('exportJsonBtn');
const exportCsvBtn = document.getElementById('exportCsvBtn');
const resetAllStatsBtn = document.getElementById('resetAllStatsBtn');
const refreshStatsBtn = document.getElementById('refreshStatsBtn');

// Active view state
let currentView = 'overview';

/**
 * Utility to format byte values to MB / GB
 * @param {number} bytes
 * @returns {string}
 */
function formatBytes(bytes) {
  if (!bytes || isNaN(bytes)) return '0.00 GB';
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1.0) {
    return `${gb.toFixed(2)} GB`;
  }
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(1)} MB`;
}

/**
 * Navigation handler between admin views
 */
function initNavigation() {
  menuItems.forEach(item => {
    item.addEventListener('click', () => {
      const viewId = item.getAttribute('data-view');
      if (viewId === currentView) return;

      // Swap active states
      menuItems.forEach(el => el.classList.remove('active'));
      views.forEach(el => el.classList.remove('active'));

      item.classList.add('active');
      const targetView = document.getElementById(`view-${viewId}`);
      if (targetView) targetView.classList.add('active');

      currentView = viewId;
      onViewChanged(viewId);
    });
  });
}

/**
 * Refresh controller on tab switching
 * @param {string} viewId
 */
function onViewChanged(viewId) {
  if (viewId === 'overview') {
    renderOverviewTab();
  } else if (viewId === 'rules') {
    renderRulesTab();
  } else if (viewId === 'settings') {
    renderSettingsTab();
  }
}

/**
 * Loads entire configuration profile & renders charts/tables in real-time
 */
async function renderOverviewTab() {
  try {
    const response = await chrome.runtime.sendMessage({ action: 'getStats' });
    const settings = await chrome.runtime.sendMessage({ action: 'getSettings' });
    if (!response) return;

    const { stats } = response;
    const lifetime = stats.lifetime || { total: 0, ads: 0, trackers: 0, malware: 0, social: 0 };

    // 1. Render Card Values
    valLifetimeAds.textContent = (lifetime.ads || 0).toLocaleString();
    valLifetimeTrackers.textContent = (lifetime.trackers || 0).toLocaleString();
    valDataSaved.textContent = formatBytes(stats.dataSavedBytes || 0);

    const hrsSaved = (stats.timeSavedSeconds || 0) / 3600;
    valTimeSaved.textContent = `${hrsSaved.toFixed(1)}h`;

    const co2Kg = statsManager.calculateCO2Saved(stats.dataSavedBytes || 0);
    valCo2Saved.textContent = `${co2Kg.toFixed(2)} kg`;

    const scoresCard = await statsManager.calculatePrivacyScore();
    valPrivacyGrade.textContent = scoresCard.grade;

    // Apply color modifications to privacy cards
    if (scoresCard.grade.startsWith('A')) valPrivacyGrade.style.color = 'var(--green)';
    else if (scoresCard.grade.startsWith('B')) valPrivacyGrade.style.color = 'var(--blue)';
    else if (scoresCard.grade.startsWith('C')) valPrivacyGrade.style.color = 'var(--yellow)';
    else valPrivacyGrade.style.color = 'var(--red)';

    // 2. Render subscore meters
    scoreTracking.textContent = `${scoresCard.subScores.trackingProtection}/100`;
    barTracking.style.width = `${scoresCard.subScores.trackingProtection}%`;
    
    scoreMalware.textContent = `${scoresCard.subScores.malwareProtection}/100`;
    barMalware.style.width = `${scoresCard.subScores.malwareProtection}%`;

    scoreSocial.textContent = `${scoresCard.subScores.socialTracking}/100`;
    barSocial.style.width = `${scoresCard.subScores.socialTracking}%`;

    // Calculate request stats: assume average of 60 requests loaded per page visited
    const totalSimulatedRequests = (stats.pagesProtected || 0) * 60;
    const blockCount = stats.lifetime.total || 0;
    const totalRequests = totalSimulatedRequests + blockCount;
    const blockRatioPercent = totalRequests > 0 ? Math.round((blockCount / totalRequests) * 100) : 0;

    valBlockedRatio.textContent = `${blockRatioPercent}%`;
    barBlockedRatio.style.width = `${blockRatioPercent}%`;

    // Average blocks per page load
    const avgBlockedPage = stats.pagesProtected > 0 ? Math.round(blockCount / stats.pagesProtected) : 0;
    perfAvgBlocked.textContent = avgBlockedPage;

    // Load Improvement
    const avgLoadTime = stats.totalLoadTime || 0;
    perfLoadImprovement.textContent = avgLoadTime > 0 ? `${avgLoadTime.toFixed(2)}s` : '1.5s';

    // 3. Render Top 10 blocked tables
    const topSites = await statsManager.getTopBlockedSites(10);
    topSitesTableBody.innerHTML = '';
    
    if (topSites.length === 0) {
      topSitesTableBody.innerHTML = `<tr><td colspan="5" style="text-align: center; color: var(--text-muted);">No metrics collected yet. Browse a few sites to verify rules.</td></tr>`;
    } else {
      topSites.forEach(site => {
        const row = document.createElement('tr');
        row.innerHTML = `
          <td class="domain-cell">${site.domain}</td>
          <td>${site.ads.toLocaleString()}</td>
          <td>${site.trackers.toLocaleString()}</td>
          <td>${site.dataSavedMB.toFixed(1)} MB</td>
          <td><span class="risk-badge" style="background-color: rgba(${site.riskLevel === 'High' ? '239, 68, 68' : site.riskLevel === 'Medium' ? '234, 179, 8' : '34, 197, 148'}, 0.15); color: ${site.riskColor};">${site.riskLevel}</span></td>
        `;
        topSitesTableBody.appendChild(row);
      });
    }

    // 4. Render pure SVG Trend chart
    await drawTrendChart();

    // 5. Render pure SVG Donut chart
    await drawDonutChart(lifetime);

  } catch (err) {
    console.error("[ProShield] Failed to load overview statistics:", err);
  }
}

/**
 * Computes coordinates and draws 7-day Line Chart SVG
 */
async function drawTrendChart() {
  const trendData = await statsManager.getDailyTrend(7);
  trendChartWrapper.innerHTML = '';

  const width = 620;
  const height = 240;
  const padding = 35;

  // Find max value in dataset to establish dynamic scaling constraints
  let maxVal = 10;
  trendData.forEach(d => {
    if (d.ads > maxVal) maxVal = d.ads;
    if (d.trackers > maxVal) maxVal = d.trackers;
  });
  maxVal = Math.ceil(maxVal * 1.15); // Add 15% breathing room at top

  const innerWidth = width - padding * 2;
  const innerHeight = height - padding * 2;

  // Build SVG wrapper element
  let svg = `<svg width="100%" height="100%" viewBox="0 0 ${width} ${height}">`;

  // Draw Grid background lines
  for (let i = 0; i <= 4; i++) {
    const yVal = padding + (innerHeight / 4) * i;
    const labelVal = Math.round(maxVal - (maxVal / 4) * i);
    // Grid line
    svg += `<line x1="${padding}" y1="${yVal}" x2="${width - padding}" y2="${yVal}" stroke="rgba(255,255,255,0.05)" stroke-width="1" />`;
    // Left labels
    svg += `<text x="${padding - 8}" y="${yVal + 4}" fill="var(--text-muted)" font-size="10" font-weight="600" text-anchor="end">${labelVal}</text>`;
  }

  // Map coordinate nodes
  const pointsAds = [];
  const pointsTrackers = [];
  const stepX = innerWidth / (trendData.length - 1);

  trendData.forEach((d, index) => {
    const x = padding + index * stepX;
    
    // Map counts to flipped SVG Y space (0 = top, height = bottom)
    const yAds = padding + innerHeight - (d.ads / maxVal) * innerHeight;
    const yTrackers = padding + innerHeight - (d.trackers / maxVal) * innerHeight;

    pointsAds.push(`${x},${yAds}`);
    pointsTrackers.push(`${x},${yTrackers}`);
  });

  // Render polyline paths
  svg += `<polyline fill="none" stroke="var(--blue)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" points="${pointsAds.join(' ')}" />`;
  svg += `<polyline fill="none" stroke="var(--purple)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" points="${pointsTrackers.join(' ')}" />`;

  // Render interactive nodes and X axis labels
  trendData.forEach((d, index) => {
    const x = padding + index * stepX;
    const yAds = padding + innerHeight - (d.ads / maxVal) * innerHeight;
    const yTrackers = padding + innerHeight - (d.trackers / maxVal) * innerHeight;

    // Bottom Date label
    svg += `<text x="${x}" y="${height - 10}" fill="var(--text-muted)" font-size="10" font-weight="600" text-anchor="middle">${d.date}</text>`;

    // Dots for data joins
    svg += `<circle cx="${x}" cy="${yAds}" r="5" fill="#0f172a" stroke="var(--blue)" stroke-width="2.5" />`;
    svg += `<circle cx="${x}" cy="${yTrackers}" r="5" fill="#0f172a" stroke="var(--purple)" stroke-width="2.5" />`;
  });

  svg += '</svg>';
  trendChartWrapper.innerHTML = svg;
}

/**
 * Computes angles and draws a beautiful segmented Donut Chart SVG
 * @param {Object} lifetime
 */
async function drawDonutChart(lifetime) {
  donutChartWrapper.innerHTML = '';
  
  const total = (lifetime.ads || 0) + (lifetime.trackers || 0) + (lifetime.malware || 0) + (lifetime.social || 0);
  const width = 280;
  const height = 240;
  const cx = width / 2;
  const cy = height / 2 - 10;
  const outerRadius = 80;
  const innerRadius = 52;

  if (total === 0) {
    // Empty state fallback grey donut
    const svg = `
      <svg width="100%" height="100%" viewBox="0 0 ${width} ${height}">
        <circle cx="${cx}" cy="${cy}" r="${(outerRadius + innerRadius)/2}" fill="none" stroke="#334155" stroke-width="${outerRadius - innerRadius}" />
        <text x="${cx}" y="${cy + 5}" fill="var(--text-muted)" font-size="12" font-weight="600" text-anchor="middle">No Telemetry</text>
      </svg>
    `;
    donutChartWrapper.innerHTML = svg;
    return;
  }

  const categories = [
    { name: 'Ads', count: lifetime.ads || 0, color: '#3b82f6' },
    { name: 'Trackers', count: lifetime.trackers || 0, color: '#8b5cf6' },
    { name: 'Malware', count: lifetime.malware || 0, color: '#ef4444' },
    { name: 'Social', count: lifetime.social || 0, color: '#22c55e' }
  ].filter(c => c.count > 0);

  let currentAngle = -Math.PI / 2; // Start from top 12 o'clock (-90 degrees)
  let pathElements = '';

  // Trigonometric polar coordinate conversion helper
  const getCoordinates = (radius, angle) => [
    cx + radius * Math.cos(angle),
    cy + radius * Math.sin(angle)
  ];

  categories.forEach(cat => {
    const percent = cat.count / total;
    const sliceAngle = percent * 2 * Math.PI;
    const endAngle = currentAngle + sliceAngle;

    // Corner node arrays
    const [x1_out, y1_out] = getCoordinates(outerRadius, currentAngle);
    const [x2_out, y2_out] = getCoordinates(outerRadius, endAngle);
    const [x1_in, y1_in] = getCoordinates(innerRadius, currentAngle);
    const [x2_in, y2_in] = getCoordinates(innerRadius, endAngle);

    // SVG arc format flag determines if arc spans more than 180 degrees
    const largeArcFlag = sliceAngle > Math.PI ? 1 : 0;

    // Complete donut path: Move to (x1_out, y1_out), sweep arc to (x2_out, y2_out), 
    // line to inner (x2_in, y2_in), sweep arc back to (x1_in, y1_in), close.
    const pathD = [
      `M ${x1_out} ${y1_out}`,
      `A ${outerRadius} ${outerRadius} 0 ${largeArcFlag} 1 ${x2_out} ${y2_out}`,
      `L ${x2_in} ${y2_in}`,
      `A ${innerRadius} ${innerRadius} 0 ${largeArcFlag} 0 ${x1_in} ${y1_in}`,
      'Z'
    ].join(' ');

    pathElements += `<path d="${pathD}" fill="${cat.color}" stroke="var(--surface)" stroke-width="2" />`;
    currentAngle = endAngle;
  });

  // Build legend elements below
  let legendSvg = `<g transform="translate(10, ${height - 35})">`;
  const spacing = (width - 20) / categories.length;
  categories.forEach((cat, idx) => {
    const percent = ((cat.count / total) * 100).toFixed(0);
    const xPos = idx * spacing + 10;
    legendSvg += `
      <rect x="${xPos}" y="0" width="8" height="8" rx="2" fill="${cat.color}" />
      <text x="${xPos + 12}" y="8" fill="var(--text)" font-size="10" font-weight="700">${cat.name}</text>
      <text x="${xPos + 12}" y="20" fill="var(--text-muted)" font-size="10">${percent}%</text>
    `;
  });
  legendSvg += '</g>';

  // Outer SVG compilation
  const svg = `
    <svg width="100%" height="100%" viewBox="0 0 ${width} ${height}">
      ${pathElements}
      <circle cx="${cx}" cy="${cy}" r="${innerRadius - 2}" fill="var(--surface)" />
      <text x="${cx}" y="${cy - 3}" fill="#fff" font-size="18" font-family="'Outfit'" font-weight="800" text-anchor="middle">${total.toLocaleString()}</text>
      <text x="${cx}" y="${cy + 13}" fill="var(--text-muted)" font-size="10" font-weight="600" text-transform="uppercase" letter-spacing="1px" text-anchor="middle">Blocked</text>
      ${legendSvg}
    </svg>
  `;
  donutChartWrapper.innerHTML = svg;
}

/**
 * Rules tab binding populates lists for whitelist and custom blockers
 */
async function renderRulesTab() {
  try {
    // 1. Load whitelisted domains
    const whitelist = await chrome.runtime.sendMessage({ action: 'checkWhitelist', hostname: '' }); // Fetch full whitelist from rules.js wrapper
    const whitelistArray = await chrome.runtime.sendMessage({ action: 'getStats' }).then(r => r.stats.whitelist || []);
    
    whitelistList.innerHTML = '';
    if (whitelistArray.length === 0) {
      whitelistList.innerHTML = `<li class="rules-item" style="color: var(--text-muted); font-size:12px;">Zero domains whitelisted.</li>`;
    } else {
      whitelistArray.forEach(domain => {
        const li = document.createElement('li');
        li.className = "rules-item";
        li.innerHTML = `
          <span>${domain}</span>
          <button class="rule-delete-btn" data-domain="${domain}">Remove</button>
        `;
        whitelistList.appendChild(li);
      });
    }

    // Bind remove buttons
    document.querySelectorAll('#whitelistList .rule-delete-btn').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        const domain = e.target.getAttribute('data-domain');
        await chrome.runtime.sendMessage({ action: 'removeWhitelist', domain });
        renderRulesTab();
      });
    });

    // 2. Load custom blocker rules
    const customRules = await chrome.runtime.sendMessage({ action: 'getStats' }).then(r => r.stats.customRules || []);
    customRulesList.innerHTML = '';
    if (customRules.length === 0) {
      customRulesList.innerHTML = `<li class="rules-item" style="color: var(--text-muted); font-size:12px;">Zero custom block rules.</li>`;
    } else {
      customRules.forEach(rule => {
        const li = document.createElement('li');
        li.className = "rules-item";
        li.innerHTML = `
          <span>${rule.domain}</span>
          <button class="rule-delete-btn" data-id="${rule.id}">Remove</button>
        `;
        customRulesList.appendChild(li);
      });
    }

    // Bind custom remove buttons
    document.querySelectorAll('#customRulesList .rule-delete-btn').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        const ruleId = parseInt(e.target.getAttribute('data-id'));
        await chrome.runtime.sendMessage({ action: 'removeCustomRule', ruleId });
        renderRulesTab();
      });
    });

  } catch (err) {
    console.error("[ProShield] Failed to load rules configurations:", err);
  }
}

/**
 * Settings tab binds sync states with settings objects
 */
async function renderSettingsTab() {
  try {
    const settings = await chrome.runtime.sendMessage({ action: 'getSettings' });
    if (!settings) return;

    setStartup.checked = settings.enabledStartup !== false;
    setBadge.checked = settings.badgeCount;
    setNotifications.checked = settings.malwareNotifications;
    setBypass.checked = settings.antiAdblockBypass;
    setCosmetic.checked = settings.cosmeticFiltering;

    // Load custom rule block text box with active blocks
    const customRules = await chrome.runtime.sendMessage({ action: 'getStats' }).then(r => r.stats.customRules || []);
    bulkBlockArea.value = customRules.map(r => r.domain).join('\n');

  } catch (err) {
    console.error("[ProShield] Failed to load settings screen:", err);
  }
}

/**
 * Core settings toggle save bindings
 */
async function saveToggleSetting(key, checked) {
  try {
    const settings = await chrome.runtime.sendMessage({ action: 'getSettings' });
    settings[key] = checked;

    // Update specific behavior bindings
    if (key === 'badgeCount' && !checked) {
      // Clear badge count
      const tabs = await chrome.tabs.query({});
      tabs.forEach(t => chrome.action.setBadgeText({ text: '', tabId: t.id }));
    }

    // Write back profile details
    await chrome.storage.local.set({ settings });
    console.log(`[ProShield] Setting synced: ${key} = ${checked}`);
  } catch (err) {
    console.error("[ProShield] Failed to save setting:", err);
  }
}

// Checkbox binding event loop
[
  { el: setStartup, key: 'enabledStartup' },
  { el: setBadge, key: 'badgeCount' },
  { el: setNotifications, key: 'malwareNotifications' },
  { el: setBypass, key: 'antiAdblockBypass' },
  { el: setCosmetic, key: 'cosmeticFiltering' }
].forEach(item => {
  item.el.addEventListener('change', (e) => {
    saveToggleSetting(item.key, e.target.checked);
  });
});

// Whitelist custom domain button
addWhitelistBtn.addEventListener('click', async () => {
  const val = whitelistDomainInput.value.trim();
  if (!val) return;

  const success = await chrome.runtime.sendMessage({ action: 'addWhitelist', domain: val });
  if (success) {
    whitelistDomainInput.value = '';
    renderRulesTab();
  } else {
    alert("Invalid domain string.");
  }
});

whitelistDomainInput.addEventListener('keypress', (e) => {
  if (e.key === 'Enter') addWhitelistBtn.click();
});

// Custom block domain button
addCustomBlockBtn.addEventListener('click', async () => {
  const val = customBlockInput.value.trim();
  if (!val) return;

  const success = await chrome.runtime.sendMessage({ 
    action: 'addCustomRule', 
    domain: val, 
    category: 'ads' 
  });
  
  if (success) {
    customBlockInput.value = '';
    renderRulesTab();
  } else {
    alert("Invalid domain string.");
  }
});

customBlockInput.addEventListener('keypress', (e) => {
  if (e.key === 'Enter') addCustomBlockBtn.click();
});

// Apply bulk rules button
bulkBlockSaveBtn.addEventListener('click', async () => {
  const val = bulkBlockArea.value.trim();
  
  // Clear existing dynamic rules in the DNR system
  const response = await chrome.runtime.sendMessage({ action: 'getStats' });
  const customRules = response.stats.customRules || [];
  
  for (const r of customRules) {
    await chrome.runtime.sendMessage({ action: 'removeCustomRule', ruleId: r.id });
  }

  // Import lines
  const lines = val.split('\n');
  let count = 0;
  
  for (const line of lines) {
    const clean = line.trim();
    if (clean && !clean.startsWith('#')) {
      const success = await chrome.runtime.sendMessage({ 
        action: 'addCustomRule', 
        domain: clean, 
        category: 'ads' 
      });
      if (success) count++;
    }
  }

  alert(`Bulk complete! Successfully synchronized ${count} custom block rules.`);
  renderSettingsTab();
});

// Import Rules File trigger
importRulesBtn.addEventListener('click', () => {
  importRulesFileInput.click();
});

importRulesFileInput.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = async (evt) => {
    try {
      const text = evt.target.result;
      
      // Attempt JSON parser first
      try {
        const json = JSON.parse(text);
        if (json.whitelist && Array.isArray(json.whitelist)) {
          for (const d of json.whitelist) {
            await chrome.runtime.sendMessage({ action: 'addWhitelist', domain: d });
          }
        }
        if (json.customRules && Array.isArray(json.customRules)) {
          for (const r of json.customRules) {
            await chrome.runtime.sendMessage({ action: 'addCustomRule', domain: r.domain, category: r.category || 'ads' });
          }
        }
        alert("JSON settings profile imported successfully.");
      } catch {
        // Fallback to text file format (one domain per line)
        const lines = text.split('\n');
        let imported = 0;
        for (const line of lines) {
          const clean = line.trim();
          if (clean && !clean.startsWith('#')) {
            const success = await chrome.runtime.sendMessage({ action: 'addCustomRule', domain: clean, category: 'ads' });
            if (success) imported++;
          }
        }
        alert(`Successfully imported ${imported} block domains from blacklist text file.`);
      }
      
      onViewChanged(currentView);
    } catch {
      alert("Failed to parse file layout. Verify ruleset compliance.");
    }
  };
  reader.readAsText(file);
});

// Export rules to JSON
exportRulesBtn.addEventListener('click', async () => {
  const customRules = await chrome.runtime.sendMessage({ action: 'getStats' }).then(r => r.stats.customRules || []);
  const whitelist = await chrome.runtime.sendMessage({ action: 'getStats' }).then(r => r.stats.whitelist || []);
  
  const payload = {
    version: "1.0.0",
    customRules,
    whitelist
  };

  downloadFile(JSON.stringify(payload, null, 2), "proshield_rules_backup.json", "application/json");
});

// Export stats to JSON
exportJsonBtn.addEventListener('click', async () => {
  const data = await chrome.runtime.sendMessage({ action: 'exportStats' });
  downloadFile(JSON.stringify(data, null, 2), "proshield_telemetry_dump.json", "application/json");
});

// Export stats to CSV
exportCsvBtn.addEventListener('click', async () => {
  const data = await chrome.runtime.sendMessage({ action: 'exportStats' });
  const sites = data.stats ? data.stats.sites : {};
  
  let csv = "Domain,Total Blocked,Ads,Trackers,Malware,Social,Est Bytes Saved\r\n";
  Object.entries(sites).forEach(([domain, metrics]) => {
    csv += `"${domain}",${metrics.blocked || 0},${metrics.ads || 0},${metrics.trackers || 0},${metrics.malware || 0},${metrics.social || 0},${metrics.dataSaved || 0}\r\n`;
  });

  downloadFile(csv, "proshield_sites_report.csv", "text/csv");
});

/**
 * Creates HTML5 Blob dynamic download trigger
 */
function downloadFile(content, fileName, contentType) {
  const blob = new Blob([content], { type: contentType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.setAttribute("href", url);
  link.setAttribute("download", fileName);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

// Reset stats trigger
resetAllStatsBtn.addEventListener('click', async () => {
  if (confirm("Are you absolutely sure you want to reset all telemetry counters to 0? This action is irreversible.")) {
    await chrome.runtime.sendMessage({ action: 'clearStats' });
    alert("Statistics cleared.");
    onViewChanged(currentView);
  }
});

// Refresh button on Overview
refreshStatsBtn.addEventListener('click', () => {
  renderOverviewTab();
});

// Start sequence
document.addEventListener('DOMContentLoaded', () => {
  initNavigation();
  onViewChanged(currentView);
});
