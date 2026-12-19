/* =========================================================
   ميقات — Offline IndexedDB Storage for Music & Backgrounds
   ========================================================= */

(() => {
  'use strict';

  const DB_NAME = 'miqat_media_db';
  const DB_VERSION = 1;
  const TRACKS_STORE = 'tracks';
  const BACKGROUNDS_STORE = 'backgrounds';

  let dbPromise = null;

  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) {
        reject(new Error('IndexedDB not supported'));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(TRACKS_STORE)) {
          db.createObjectStore(TRACKS_STORE, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(BACKGROUNDS_STORE)) {
          db.createObjectStore(BACKGROUNDS_STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }

  async function withStore(storeName, mode, callback) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      const result = callback(store);
      tx.oncomplete = () => resolve(result && result.result !== undefined ? result.result : result);
      tx.onerror = () => reject(tx.error);
    });
  }

  window.MiqatDB = {
    async saveTrack(track) {
      return withStore(TRACKS_STORE, 'readwrite', (store) => store.put(track));
    },
    async getAllTracks() {
      const db = await openDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(TRACKS_STORE, 'readonly');
        const req = tx.objectStore(TRACKS_STORE).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
      });
    },
    async deleteTrack(id) {
      return withStore(TRACKS_STORE, 'readwrite', (store) => store.delete(id));
    },
    async clearTracks() {
      return withStore(TRACKS_STORE, 'readwrite', (store) => store.clear());
    },

    async saveBackground(bg) {
      return withStore(BACKGROUNDS_STORE, 'readwrite', (store) => store.put(bg));
    },
    async getBackground(id) {
      const db = await openDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(BACKGROUNDS_STORE, 'readonly');
        const req = tx.objectStore(BACKGROUNDS_STORE).get(id);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
    },
    async getAllBackgrounds() {
      const db = await openDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(BACKGROUNDS_STORE, 'readonly');
        const req = tx.objectStore(BACKGROUNDS_STORE).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
      });
    },
    async deleteBackground(id) {
      return withStore(BACKGROUNDS_STORE, 'readwrite', (store) => store.delete(id));
    },
  };
})();
