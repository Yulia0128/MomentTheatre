import { LibraryStore } from './storage.js';
import { VERSION_STORES } from './storage-versions.js';
import { unseal, canonicalEqual, digest } from './storage-records.js';
import { completeTransaction, writeTransaction } from './storage-idb.js';

const changed = () => Error('本机旧资料或输入草稿已变化，请关闭其他页面，重新核对并备份。');

// If localStorage is full, keep only a per-account completion bit in a
// separate database. It never constitutes proof that a server library exists.
async function completionBit(key, write) {
  const name = 'shunxi-migration-130';
  try {
    const factory = globalThis.indexedDB;
    if (!factory || !write && factory.databases && !(await factory.databases()).some(db => db.name === name)) return false;
    return await new Promise(resolve => {
      const request = factory.open(name, 1);
      let abandoned = false;
      request.onblocked = request.onerror = () => { abandoned = true; resolve(false); };
      request.onupgradeneeded = () => {
        if (abandoned) request.transaction.abort();
        else request.result.createObjectStore('completed');
      };
      request.onsuccess = () => {
        const db = request.result;
        try {
          if (abandoned) return;
          const tx = db.transaction('completed', write ? 'readwrite' : 'readonly');
          const store = tx.objectStore('completed');
          const result = write ? store.put(true, key) : store.get(key);
          tx.oncomplete = () => resolve(write || result.result === true);
          tx.onerror = tx.onabort = () => resolve(false);
        } catch { resolve(false); }
        finally { db.close(); }
      };
    });
  } catch { return false; }
}
export function tavernPreference(scope, storage) {
  const key = 'shunxi:' + scope + ':tavern-test1';
  return {
    read() {
      try { return storage?.getItem(key); } catch { return null; }
    },
    async completed() {
      try { if (storage?.getItem(key + ':onboarding-130') === 'done') return true; } catch { /* Try IndexedDB. */ }
      return completionBit(key, false);
    },
    async complete() {
      try {
        storage?.setItem(key + ':onboarding-130', 'done');
        if (storage?.getItem(key + ':onboarding-130') === 'done') return true;
      } catch { /* Try IndexedDB. */ }
      return completionBit(key, true);
    },
    migrated(receipt) {
      try { storage?.setItem(key, 'migrated:' + receipt); } catch { /* Recompare if storage is full. */ }
    },
    remember(cleaned = false) {
      try {
        if (cleaned || !this.read()) storage?.setItem(key, cleaned ? 'cleaned' : 'active');
      } catch { /* A full or unavailable browser must not block the server library. */ }
    },
  };
}

export async function openLegacy(location, factory = globalThis.indexedDB) {
  if (!location.storage) throw Error('无法核对浏览器资料库入口，请检查本机存储权限。');
  const route = location.current();
  const source = new LibraryStore(route.scope, factory, location.storage, { databaseName: route.databaseName });
  try {
    const journal = location.storage.getItem(source.journalKey);
    const data = await source.open({ deferInputSave: true });
    if (!source.health.writable) throw Error('本机旧库需要恢复，已停止迁移和清理。');
    if (!source.versions.current) {
      if (journal !== null) throw changed();
      throw Object.assign(Error('当前浏览器没有可迁移或清理的已保存旧资料。'), { code: 'NO_LEGACY' });
    }
    if (journal !== null && !source.recoveredCheckpoint) throw changed();
    const token = source.versions.current.token;
    const checkLocal = () => {
      if (!source.health.writable || !canonicalEqual(location.current(), route) ||
          location.storage.getItem(source.journalKey) !== journal || source.versions.current.token !== token) throw changed();
    };
    const check = async () => { checkLocal(); await source.versions.assertConfirmed(); };
    await check();
    return {
      data, check, receipt: digest([route, token, journal]), close: () => source.close(),
      async clear(verifyServer) {
        const result = await source.writeLock(async () => {
          await check();
          await verifyServer();
          checkLocal();
          // A single transaction rechecks the committed head and deletes only
          // this workspace's keys. Other accounts share these object stores.
          const tx = writeTransaction(source.db, VERSION_STORES, source);
          const done = completeTransaction(tx);
          const accounts = tx.objectStore('accounts');
          const request = accounts.get(source.versions.headKey);
          let failure;
          request.onsuccess = () => {
            try {
              const head = unseal(request.result);
              checkLocal();
              if (head.pending || head.current !== token || head.revision !== source.revision) throw changed();
              const range = IDBKeyRange.bound([route.scope], [route.scope, []]);
              for (const name of VERSION_STORES) tx.objectStore(name).delete(range);
              accounts.delete(route.scope);
              accounts.delete(route.scope + ':sync-recovery');
            } catch (error) { failure = error; tx.abort(); }
          };
          try { await done; } catch (error) { throw failure || error; }
          if (journal !== null) {
            try {
              if (location.storage.getItem(source.journalKey) === journal) location.storage.removeItem(source.journalKey);
              else return false;
            } catch { return false; }
          }
          return true;
        }, { ifAvailable: true });
        if (!result.acquired) throw changed();
        return result.value;
      },
    };
  } catch (error) {
    await source.close();
    throw error;
  }
}
