const DATABASE_NAME = "ledgerly-offline";
const DATABASE_VERSION = 1;
const CACHE_STORE = "ledger-cache";
const OUTBOX_STORE = "ledger-outbox";

let databasePromise;

export function isNetworkFailure(error) {
  const message = error?.message || "";
  return error instanceof TypeError
    || error?.name === "AbortError"
    || error?.status === 0
    || error?.status >= 500
    || /failed to fetch|network error|network request failed|connection lost|timed? ?out/i.test(message);
}

function openDatabase() {
  if (databasePromise) return databasePromise;
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("Offline storage is not available in this browser."));
  }

  databasePromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(CACHE_STORE)) {
        database.createObjectStore(CACHE_STORE, { keyPath: "userId" });
      }
      if (!database.objectStoreNames.contains(OUTBOX_STORE)) {
        const outbox = database.createObjectStore(OUTBOX_STORE, { keyPath: "id" });
        outbox.createIndex("userId", "userId");
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      databasePromise = null;
      reject(request.error || new Error("Could not open offline storage."));
    };
    request.onblocked = () => {
      databasePromise = null;
      reject(new Error("Offline storage is blocked by another open app window."));
    };
  });
  return databasePromise;
}

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Offline storage request failed."));
  });
}

function transactionComplete(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error || new Error("Offline storage transaction failed."));
    transaction.onabort = () => reject(transaction.error || new Error("Offline storage transaction was aborted."));
  });
}

function notifyOutboxChanged(userId, change) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("ledger-outbox-change", { detail: { userId, change } }));
  }
}

export async function saveLedgerSnapshot(userId, ledger) {
  const database = await openDatabase();
  const transaction = database.transaction(CACHE_STORE, "readwrite");
  const complete = transactionComplete(transaction);
  transaction.objectStore(CACHE_STORE).put({ userId, ledger, savedAt: Date.now() });
  await complete;
}

export async function getLedgerSnapshot(userId) {
  const database = await openDatabase();
  const transaction = database.transaction(CACHE_STORE, "readonly");
  const complete = transactionComplete(transaction);
  const record = await requestResult(transaction.objectStore(CACHE_STORE).get(userId));
  await complete;
  return record?.ledger ?? null;
}

export async function enqueueLedgerOperation(userId, kind, payload) {
  const database = await openDatabase();
  const transaction = database.transaction(OUTBOX_STORE, "readwrite");
  const complete = transactionComplete(transaction);
  const store = transaction.objectStore(OUTBOX_STORE);
  const existingRequest = store.index("userId").getAll(userId);
  existingRequest.onsuccess = () => {
    const lastCreatedAt = existingRequest.result.reduce(
      (latest, operation) => Math.max(latest, operation.createdAt),
      0,
    );
    store.add({
      id: crypto.randomUUID(),
      userId,
      kind,
      payload,
      createdAt: Math.max(Date.now(), lastCreatedAt + 1),
    });
  };
  existingRequest.onerror = () => {
    transaction.abort();
  };
  await complete;
  notifyOutboxChanged(userId, "added");
}

export async function getPendingLedgerOperations(userId) {
  const database = await openDatabase();
  const transaction = database.transaction(OUTBOX_STORE, "readonly");
  const complete = transactionComplete(transaction);
  const operations = await requestResult(transaction.objectStore(OUTBOX_STORE).index("userId").getAll(userId));
  await complete;
  return operations.sort((left, right) => left.createdAt - right.createdAt || left.id.localeCompare(right.id));
}

export async function getPendingLedgerOperationCount(userId) {
  const database = await openDatabase();
  const transaction = database.transaction(OUTBOX_STORE, "readonly");
  const complete = transactionComplete(transaction);
  const count = await requestResult(transaction.objectStore(OUTBOX_STORE).index("userId").count(userId));
  await complete;
  return count;
}

export async function removePendingLedgerOperation(userId, operationId) {
  const database = await openDatabase();
  const transaction = database.transaction(OUTBOX_STORE, "readwrite");
  const complete = transactionComplete(transaction);
  transaction.objectStore(OUTBOX_STORE).delete(operationId);
  await complete;
  notifyOutboxChanged(userId, "removed");
}
