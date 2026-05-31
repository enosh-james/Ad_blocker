/**
 * @fileoverview RulesManager class to handle dynamic rule injection and whitelisting.
 * [ProShield]
 */

import { storage } from './storage.js';

export class RulesManager {
  constructor() {
    this.DYNAMIC_RULE_START_ID = 100000;
    this.WHITELIST_RULE_START_ID = 200000;
  }

  /**
   * Retrieves all user-added dynamic block rules
   * @returns {Promise<Array<Object>>}
   */
  async getDynamicRules() {
    return await storage.get('customRules', []);
  }

  /**
   * Adds a custom block domain to dynamic rules
   * @param {string} domain
   * @param {string} category
   * @returns {Promise<boolean>} Success status
   */
  async addDynamicRule(domain, category = 'ads') {
    if (!domain) return false;
    const cleanDomain = this.sanitizeDomain(domain);
    if (!cleanDomain) return false;

    try {
      const customRules = await storage.get('customRules', []);
      
      // Check if already blocked
      if (customRules.some(r => r.domain === cleanDomain)) {
        return true;
      }

      // Generate unique ID
      const ruleId = this.DYNAMIC_RULE_START_ID + customRules.length + 1;
      
      // Build declarativeNetRequest rule
      const rule = {
        id: ruleId,
        priority: 2, // slightly higher than static rules (1)
        action: { type: 'block' },
        condition: {
          urlFilter: `||${cleanDomain}^`,
          resourceTypes: ['script', 'image', 'sub_frame', 'xmlhttprequest', 'ping', 'other']
        }
      };

      // Register inside Chrome's engine
      await chrome.declarativeNetRequest.updateDynamicRules({
        addRules: [rule]
      });

      // Save to storage
      customRules.push({
        id: ruleId,
        domain: cleanDomain,
        category,
        enabled: true
      });
      await storage.set('customRules', customRules);
      
      console.log(`[ProShield] Added dynamic block rule: ${cleanDomain} (ID: ${ruleId})`);
      return true;
    } catch (error) {
      console.error('[ProShield] Failed to add dynamic rule:', error);
      return false;
    }
  }

  /**
   * Removes a user-added dynamic rule by ruleId
   * @param {number} ruleId
   * @returns {Promise<boolean>} Success status
   */
  async removeDynamicRule(ruleId) {
    try {
      let customRules = await storage.get('customRules', []);
      const rule = customRules.find(r => r.id === ruleId);
      
      if (!rule) return false;

      // Remove from Chrome's engine
      await chrome.declarativeNetRequest.updateDynamicRules({
        removeRuleIds: [ruleId]
      });

      // Remove from storage
      customRules = customRules.filter(r => r.id !== ruleId);
      await storage.set('customRules', customRules);
      
      console.log(`[ProShield] Removed dynamic block rule ID: ${ruleId}`);
      return true;
    } catch (error) {
      console.error('[ProShield] Failed to remove dynamic rule:', error);
      return false;
    }
  }

  /**
   * Retrieves the current whitelisted domains
   * @returns {Promise<Array<string>>}
   */
  async getWhitelist() {
    return await storage.get('whitelist', []);
  }

  /**
   * Checks if a domain is currently whitelisted
   * @param {string} domain
   * @returns {Promise<boolean>}
   */
  async isWhitelisted(domain) {
    if (!domain) return false;
    const cleanDomain = this.sanitizeDomain(domain);
    const whitelist = await this.getWhitelist();
    
    // Check direct match or parent domain match (e.g. whitelist 'google.com' allows 'mail.google.com')
    return whitelist.some(whiteDomain => 
      cleanDomain === whiteDomain || cleanDomain.endsWith('.' + whiteDomain)
    );
  }

  /**
   * Adds a domain to the whitelist
   * @param {string} domain
   * @returns {Promise<boolean>} Success
   */
  async addWhitelistDomain(domain) {
    if (!domain) return false;
    const cleanDomain = this.sanitizeDomain(domain);
    if (!cleanDomain) return false;

    try {
      const whitelist = await storage.get('whitelist', []);
      
      if (whitelist.includes(cleanDomain)) {
        return true;
      }

      // We need a rule ID to update DNR
      const index = whitelist.length;
      const ruleId = this.WHITELIST_RULE_START_ID + index + 1;

      // Create high-priority allowAllRequests rule for whitelisted domain
      const rule = {
        id: ruleId,
        priority: 100, // override all blocking rules
        action: { type: 'allowAllRequests' },
        condition: {
          urlFilter: `||${cleanDomain}^`,
          resourceTypes: ['main_frame', 'sub_frame']
        }
      };

      await chrome.declarativeNetRequest.updateDynamicRules({
        addRules: [rule]
      });

      whitelist.push(cleanDomain);
      await storage.set('whitelist', whitelist);

      console.log(`[ProShield] Whitelisted domain: ${cleanDomain} (ID: ${ruleId})`);
      return true;
    } catch (error) {
      console.error('[ProShield] Failed to add whitelist domain:', error);
      return false;
    }
  }

  /**
   * Removes a domain from the whitelist
   * @param {string} domain
   * @returns {Promise<boolean>} Success
   */
  async removeWhitelistDomain(domain) {
    if (!domain) return false;
    const cleanDomain = this.sanitizeDomain(domain);

    try {
      const whitelist = await storage.get('whitelist', []);
      const index = whitelist.indexOf(cleanDomain);
      
      if (index === -1) return false;

      const ruleId = this.WHITELIST_RULE_START_ID + index + 1;

      // Remove rule from Chrome's engine
      await chrome.declarativeNetRequest.updateDynamicRules({
        removeRuleIds: [ruleId]
      });

      whitelist.splice(index, 1);
      await storage.set('whitelist', whitelist);

      // Re-index remaining whitelist rules to ensure sequential integrity
      await this.reindexWhitelist(whitelist);

      console.log(`[ProShield] Removed whitelist domain: ${cleanDomain}`);
      return true;
    } catch (error) {
      console.error('[ProShield] Failed to remove whitelist domain:', error);
      return false;
    }
  }

  /**
   * Re-indexes the whitelist rules in the DNR system to prevent index drift
   * @private
   * @param {Array<string>} whitelist
   */
  async reindexWhitelist(whitelist) {
    try {
      // Find all existing whitelist rules to remove
      const rules = await chrome.declarativeNetRequest.getDynamicRules();
      const whitelistRuleIds = rules
        .map(r => r.id)
        .filter(id => id >= this.WHITELIST_RULE_START_ID && id < this.DYNAMIC_RULE_START_ID);

      const addRules = whitelist.map((domain, i) => ({
        id: this.WHITELIST_RULE_START_ID + i + 1,
        priority: 100,
        action: { type: 'allowAllRequests' },
        condition: {
          urlFilter: `||${domain}^`,
          resourceTypes: ['main_frame', 'sub_frame']
        }
      }));

      await chrome.declarativeNetRequest.updateDynamicRules({
        removeRuleIds: whitelistRuleIds,
        addRules
      });
    } catch (error) {
      console.error('[ProShield] Failed to reindex whitelist rules:', error);
    }
  }

  /**
   * Imports rules from block lists (text format, one domain per line)
   * @param {string} text
   * @returns {Promise<number>} Number of successfully added rules
   */
  async importRulesFromText(text) {
    if (!text) return 0;
    const lines = text.split('\n');
    let addedCount = 0;

    for (const line of lines) {
      const cleanLine = this.sanitizeDomain(line);
      if (cleanLine && !cleanLine.startsWith('#')) {
        const success = await this.addDynamicRule(cleanLine, 'ads');
        if (success) addedCount++;
      }
    }
    return addedCount;
  }

  /**
   * Exports all rules (dynamic block rules and whitelist) to JSON
   * @returns {Promise<Object>} Export payload
   */
  async exportRules() {
    const customRules = await this.getDynamicRules();
    const whitelist = await this.getWhitelist();
    return {
      version: '1.0.0',
      customRules,
      whitelist
    };
  }

  /**
   * Utility to clean up domain formats
   * @param {string} domain
   * @returns {string} Cleaned domain
   */
  sanitizeDomain(domain) {
    return domain
      .trim()
      .toLowerCase()
      .replace(/^(https?:\/\/)?(www\.)?/, '') // Remove schema and www prefix
      .replace(/\/.*$/, ''); // Remove trailing path segments
  }
}

export const rulesManager = new RulesManager();
