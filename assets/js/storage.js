"use strict";

let databasePromise;

function openScanDatabase() {
  if (!databasePromise) {
    databasePromise = new Promise((resolve, reject) => {
      const name = `ecosort:${new URL("./", location.href).pathname}`;
      const request = indexedDB.open(name, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore("history", { keyPath: "id" });
        request.result.createObjectStore("latest");
      };
      request.onsuccess = () => {
        const database = request.result;
        database.onversionchange = () => {
          database.close();
          databasePromise = null;
        };
        resolve(database);
      };
      request.onerror = () => reject(request.error);
    }).catch(error => {
      databasePromise = null;
      throw error;
    });
  }
  return databasePromise;
}

async function scanTransaction(mode, operation) {
  const database = await openScanDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(["history", "latest"], mode);
    transaction.onabort = () => reject(transaction.error ?? new Error("Scan storage was interrupted"));
    const read = operation(transaction.objectStore("history"), transaction.objectStore("latest"));
    transaction.oncomplete = () => resolve(read?.());
  });
}

function loadScans() {
  return scanTransaction("readonly", (history, latest) => {
    const records = history.getAll();
    const current = latest.get("current");
    return () => ({
      records: records.result.sort((a, b) => b.createdAt - a.createdAt),
      result: current.result ?? records.result[0] ?? null,
    });
  });
}

function storeLatestScan(record, onlyIfCurrent = false) {
  return scanTransaction("readwrite", (_, latest) => {
    if (!onlyIfCurrent) {
      latest.put(record, "current");
      return;
    }
    const current = latest.get("current");
    current.onsuccess = () => {
      if (current.result?.id === record.id) latest.put(record, "current");
    };
  });
}

function storeSavedScan(record) {
  return scanTransaction("readwrite", (history, latest) => {
    history.put(record);
    const records = history.getAll();
    const current = latest.get("current");
    current.onsuccess = () => {
      if (!current.result || current.result.id === record.id) latest.put(record, "current");
    };
    return () => records.result.sort((a, b) => b.createdAt - a.createdAt);
  });
}

function clearSavedScans() {
  return scanTransaction("readwrite", (history, latest) => {
    const current = latest.get("current");
    current.onsuccess = () => {
      if (!current.result) {
        history.clear();
        return;
      }
      const saved = history.getKey(current.result.id);
      saved.onsuccess = () => {
        if (saved.result !== undefined) latest.delete("current");
        history.clear();
      };
    };
  });
}
