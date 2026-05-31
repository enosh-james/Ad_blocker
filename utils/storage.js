/**
 * @fileoverview High-performance storage utility with caching and write-batching
 * to avoid hitting Chrome Storage API write limits.
 * [ProShield]
 */

export class StorageManager {
  /**
   * @constructor
   */
  constructor() {
    this.cache = {};
    this.pendingWrites = {};
    this.flushTimeout = null;
    this.opCount = 0;
    this.initialized = false;

    // Constants
    this.FLUSH_INTERVAL_MS = 2000;
    this.MAX_BATCH_OPS = 50;
  }

  /**
   * Initializes the cache by reading from chrome.storage.local
   * @returns {Promise<void>}
   */
  async initialize() {
    if (this.initialized) return;
    try {
      const data = await chrome.storage.local.get(null);
      this.cache = data || {};
      this.initialized = true;
      console.log("[ProShield] Storage cache initialized.");
    } catch (error) {
      console.error("[ProShield] Failed to initialize storage:", error);
      this.cache = {};
    }
  }

  /**
   * Ensures storage is ready before accessing cache
   * @private
   */
  async ensureInitialized() {
    if (!this.initialized) {
      await this.initialize();
    }
  }

  /**
   * Retrieves a value from the cache
   * @param {string} key
   * @param {*} defaultValue
   * @returns {Promise<*>}
   */
  async get(key, defaultValue = null) {
    await this.ensureInitialized();
    return this.cache[key] !== undefined ? this.cache[key] : defaultValue;
  }

  /**
   * Sets a value in cache and queues a write
   * @param {string} key
   * @param {*} value
   * @returns {Promise<void>}
   */
  async set(key, value) {
    await this.ensureInitialized();
    this.cache[key] = value;
    this.pendingWrites[key] = value;
    this.opCount++;

    this.scheduleFlush();
  }

  /**
   * Increments a numeric counter in cache
   * @param {string} key - Dot-separated path in cache (e.g. 'stats.lifetime.total')
   * @param {number} amount
   * @returns {Promise<number>} New value
   */
  async increment(key, amount = 1) {
    await this.ensureInitialized();
    const parts = key.split('.');
    let current = this.cache;
    
    for (let i = 0; i < parts.length - 1; i++) {
      if (current[parts[i]] === undefined) {
        current[parts[i]] = {};
      }
      current = current[parts[i]];
    }

    const lastPart = parts[parts.length - 1];
    const newValue = (Number(current[lastPart]) || 0) + amount;
    current[lastPart] = newValue;

    // Track dirty root key
    const rootKey = parts[0];
    this.pendingWrites[rootKey] = this.cache[rootKey];
    this.opCount++;

    this.scheduleFlush();
    return newValue;
  }

  /**
   * Batches multiple increments together
   * @param {Object} updates - Map of path string -> amount
   * @returns {Promise<void>}
   */
  async batchIncrement(updates) {
    await this.ensureInitialized();
    
    for (const [key, amount] of Object.entries(updates)) {
      const parts = key.split('.');
      let current = this.cache;
      
      for (let i = 0; i < parts.length - 1; i++) {
        if (current[parts[i]] === undefined) {
          current[parts[i]] = {};
        }
        current = current[parts[i]];
      }

      const lastPart = parts[parts.length - 1];
      current[lastPart] = (Number(current[lastPart]) || 0) + amount;

      const rootKey = parts[0];
      this.pendingWrites[rootKey] = this.cache[rootKey];
    }
    
    this.opCount += Object.keys(updates).length;
    this.scheduleFlush();
  }

  /**
   * Schedules a flush operation
   * @private
   */
  scheduleFlush() {
    if (this.opCount >= this.MAX_BATCH_OPS) {
      this.flush();
      return;
    }

    if (this.flushTimeout) {
      clearTimeout(this.flushTimeout);
    }

    this.flushTimeout = setTimeout(() => this.flush(), this.FLUSH_INTERVAL_MS);
  }

  /**
   * Flushes pending writes to chrome.storage.local
   * @returns {Promise<void>}
   */
  async flush() {
    if (this.flushTimeout) {
      clearTimeout(this.flushTimeout);
      this.flushTimeout = null;
    }

    if (Object.keys(this.pendingWrites).length === 0) {
      return;
    }

    const writes = { ...this.pendingWrites };
    this.pendingWrites = {};
    this.opCount = 0;

    try {
      await chrome.storage.local.set(writes);
      console.log("[ProShield] Storage flushed successfully.");
    } catch (error) {
      console.error("[ProShield] Failed to flush storage writes:", error);
      // Put back failed writes to retry later
      Object.assign(this.pendingWrites, writes);
    }
  }

  /**
   * Clears all storage keys and cache
   * @returns {Promise<void>}
   */
  async clear() {
    if (this.flushTimeout) {
      clearTimeout(this.flushTimeout);
      this.flushTimeout = null;
    }
    this.cache = {};
    this.pendingWrites = {};
    this.opCount = 0;
    try {
      await chrome.storage.local.clear();
      console.log("[ProShield] Storage cleared.");
    } catch (error) {
      console.error("[ProShield] Failed to clear storage:", error);
    }
  }

  /**
   * Exports all storage data
   * @returns {Promise<Object>}
   */
  async exportAll() {
    await this.ensureInitialized();
    return { ...this.cache };
  }

  /**
   * Session-specific storage wrappers (fast and independent)
   * Session keys are not batched because they are handled in-memory natively by Chrome
   */
  async getSession(key, defaultValue = null) {
    try {
      const data = await chrome.storage.session.get(key);
      return data[key] !== undefined ? data[key] : defaultValue;
    } catch {
      return defaultValue;
    }
  }

  async setSession(key, value) {
    try {
      await chrome.storage.session.set({ [key]: value });
    } catch (error) {
      console.error("[ProShield] Session storage write failed:", error);
    }
  }
}

export const storage = new StorageManager();
