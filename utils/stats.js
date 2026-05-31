/**
 * @fileoverview StatsManager for computing metrics, scores, grades, and savings.
 * [ProShield]
 */

import { storage } from './storage.js';

export class StatsManager {
  constructor() {
    // Average asset sizes in bytes (according to project specification)
    this.ASSET_SIZES = {
      script: 45 * 1024,      // 45KB
      tracker: 12 * 1024,     // 12KB
      image: 8 * 1024,        // 8KB
      iframe: 22 * 1024,      // 22KB
      fallback: 10 * 1024     // 10KB
    };

    // Score deduction weights per category
    this.DEDUCTIONS = {
      ads: 0.1,
      trackers: 0.5,
      social: 0.2,
      malware: 2.0
    };
  }

  /**
   * Returns lifetime blocking and savings stats
   * @returns {Promise<Object>}
   */
  async getLifetimeStats() {
    const stats = await storage.get('stats');
    if (!stats) return {};
    return stats.lifetime || {};
  }

  /**
   * Returns stats for a specific date (YYYY-MM-DD)
   * @param {string} dateStr
   * @returns {Promise<Object>}
   */
  async getDailyStats(dateStr) {
    const stats = await storage.get('stats');
    if (!stats || !stats.daily) return {};
    return stats.daily[dateStr] || { total: 0, ads: 0, trackers: 0, malware: 0, social: 0 };
  }

  /**
   * Returns blocked stats for a specific site
   * @param {string} hostname
   * @returns {Promise<Object>}
   */
  async getSiteStats(hostname) {
    const stats = await storage.get('stats');
    if (!stats || !stats.sites) return {};
    return stats.sites[hostname] || { blocked: 0, ads: 0, trackers: 0, malware: 0, social: 0, dataSaved: 0 };
  }

  /**
   * Calculates carbon footprint savings (data_saved_gb * 0.6 kg)
   * @param {number} bytesSaved
   * @returns {number} kilograms of CO2 saved
   */
  calculateCO2Saved(bytesSaved) {
    const gb = bytesSaved / (1024 * 1024 * 1024);
    return Math.max(0, parseFloat((gb * 0.6).toFixed(4)));
  }

  /**
   * Estimates data saved in bytes based on resource types
   * @param {string} resourceType
   * @param {string} category
   * @returns {number} bytes
   */
  estimateDataSaved(resourceType, category) {
    if (category === 'trackers') {
      return this.ASSET_SIZES.tracker;
    }
    
    switch (resourceType) {
      case 'script':
        return this.ASSET_SIZES.script;
      case 'image':
        return this.ASSET_SIZES.image;
      case 'sub_frame':
        return this.ASSET_SIZES.iframe;
      default:
        return this.ASSET_SIZES.fallback;
    }
  }

  /**
   * Calculates privacy score (A+ to F scale) and component sub-scores
   * @returns {Promise<Object>} Score card
   */
  async calculatePrivacyScore() {
    const stats = await storage.get('stats');
    const lifetime = (stats && stats.lifetime) || { ads: 0, trackers: 0, malware: 0, social: 0 };
    
    // Deduct points based on volume encountered
    let score = 100;
    score -= (lifetime.ads || 0) * this.DEDUCTIONS.ads;
    score -= (lifetime.trackers || 0) * this.DEDUCTIONS.trackers;
    score -= (lifetime.social || 0) * this.DEDUCTIONS.social;
    score -= (lifetime.malware || 0) * this.DEDUCTIONS.malware;
    
    // Privacy score floor of 30
    score = Math.max(30, Math.round(score));

    // Map numerical score to letter grades
    let grade = 'F';
    if (score >= 95) grade = 'A+';
    else if (score >= 90) grade = 'A';
    else if (score >= 80) grade = 'B';
    else if (score >= 70) grade = 'C';
    else if (score >= 60) grade = 'D';

    // Sub-scores (0-100 representation of protection efficacy)
    const trackingProt = Math.max(30, Math.round(100 - (lifetime.trackers || 0) * 0.8));
    const malwareProt = Math.max(30, Math.round(100 - (lifetime.malware || 0) * 4.0));
    const socialProt = Math.max(30, Math.round(100 - (lifetime.social || 0) * 1.5));
    const dataPrivacy = Math.max(30, Math.round(100 - ((lifetime.trackers || 0) * 0.4 + (lifetime.ads || 0) * 0.05)));

    return {
      score,
      grade,
      subScores: {
        trackingProtection: trackingProt,
        malwareProtection: malwareProt,
        socialTracking: socialProt,
        dataPrivacy: dataPrivacy
      }
    };
  }

  /**
   * Fetches trend history for the last 7 days
   * @param {number} numDays
   * @returns {Promise<Array<Object>>}
   */
  async getDailyTrend(numDays = 7) {
    const stats = await storage.get('stats');
    const daily = (stats && stats.daily) || {};
    const result = [];

    for (let i = numDays - 1; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dateStr = d.toISOString().split('T')[0];
      const dayData = daily[dateStr] || { total: 0, ads: 0, trackers: 0, malware: 0, social: 0 };
      
      result.push({
        date: dateStr.substring(5), // MM-DD format
        ads: dayData.ads || 0,
        trackers: dayData.trackers || 0,
        total: dayData.total || 0
      });
    }

    return result;
  }

  /**
   * Returns top blocked sites sorted descending
   * @param {number} limit
   * @returns {Promise<Array<Object>>}
   */
  async getTopBlockedSites(limit = 10) {
    const stats = await storage.get('stats');
    const sites = (stats && stats.sites) || {};
    
    return Object.entries(sites)
      .map(([domain, data]) => {
        // Calculate risk levels based on blocked items
        let riskLevel = 'Low';
        let riskColor = '#22c55e'; // Green
        
        if (data.malware > 0) {
          riskLevel = 'High';
          riskColor = '#ef4444'; // Red
        } else if (data.trackers > 15 || data.social > 10) {
          riskLevel = 'Medium';
          riskColor = '#eab308'; // Yellow
        }

        return {
          domain,
          blocked: data.blocked || 0,
          ads: data.ads || 0,
          trackers: data.trackers || 0,
          malware: data.malware || 0,
          social: data.social || 0,
          dataSavedMB: parseFloat(((data.dataSaved || 0) / (1024 * 1024)).toFixed(2)),
          riskLevel,
          riskColor
        };
      })
      .sort((a, b) => b.blocked - a.blocked)
      .slice(0, limit);
  }
}

export const statsManager = new StatsManager();
