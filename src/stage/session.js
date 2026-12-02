const DB_NAME = 'forge';
const STORE = 'session';

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function finish(db, mode, run) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const result = run(tx.objectStore(STORE));
    tx.oncomplete = () => {
      db.close();
      resolve(result);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function loadSession() {
  const db = await openDb();
  let value = null;
  await finish(db, 'readonly', (store) => {
    const request = store.get('stage');
    request.onsuccess = () => {
      value = request.result || null;
    };
  });
  return value;
}

export async function saveSession(project) {
  const db = await openDb();
  await finish(db, 'readwrite', (store) => {
    store.put(project, 'stage');
  });
}

export async function clearSession() {
  const db = await openDb();
  await finish(db, 'readwrite', (store) => {
    store.delete('stage');
  });
}
