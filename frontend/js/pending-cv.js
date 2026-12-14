/* The CV a student drops on the wizard before there is an account to keep it on.
 *
 * The wizard runs before sign-up, so the CV door has nowhere to store a file: PUT /auth/cv needs a
 * session. Reading the file in the tab and writing the track and the skills into the pending
 * answers kept the plan moving and lost the document - a student who dropped a CV on the wizard and
 * signed up came back to an account holding a name and no file, which is the complaint this whole
 * change answers.
 *
 * A File cannot go in localStorage: it is not JSON, and a 1 MB PDF as base64 would fill the quota.
 * IndexedDB holds Blobs, so the file waits there until sign-up and the account takes it then
 * (frontend/js/auth.js, pushPendingCv). It is deleted the moment it is read, so a file is uploaded
 * once and a browser does not keep a CV it no longer needs.
 *
 * Every entry point answers rather than throws: storage blocked, a private window or an old browser
 * means "no pending CV", and the wizard still works from the local preview it already shows.
 */
(function (window) {
  'use strict';

  var DB_NAME = 'hyt_pending_cv';
  var STORE = 'files';
  var KEY = 'pending';

  function openDb() {
    return new Promise(function (resolve, reject) {
      if (!window.indexedDB) { reject(new Error('no indexedDB')); return; }
      var request;
      try { request = window.indexedDB.open(DB_NAME, 1); } catch (err) { reject(err); return; }
      request.onupgradeneeded = function () {
        if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
      };
      request.onsuccess = function () { resolve(request.result); };
      request.onerror = function () { reject(request.error || new Error('indexedDB refused')); };
    });
  }

  /** Keep the file until there is an account. Resolves true when it is stored. */
  function save(file) {
    if (!file || !file.size) return Promise.resolve(false);
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put({ blob: file, name: file.name || 'cv', type: file.type || '', size: file.size, at: Date.now() }, KEY);
        tx.oncomplete = function () { resolve(true); };
        tx.onerror = function () { reject(tx.error || new Error('write refused')); };
      });
    }).catch(function () { return false; });
  }

  /** The file, and it is gone from this browser once this answers. */
  function take() {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE, 'readwrite');
        var store = tx.objectStore(STORE);
        var read = store.get(KEY);
        read.onsuccess = function () {
          var row = read.result || null;
          if (row) store.delete(KEY);
          resolve(row);
        };
        read.onerror = function () { reject(read.error || new Error('read refused')); };
        tx.oncomplete = function () { /* the delete is committed with the read */ };
        tx.onerror = function () { reject(tx.error || new Error('read refused')); };
      });
    }).catch(function () { return null; });
  }

  window.HYT_PENDING_CV = { save: save, take: take };
})(window);
