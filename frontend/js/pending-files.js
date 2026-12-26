/* The files a student chooses on the wizard before there is an account to keep them on.
 *
 * The wizard runs before sign-up, so nothing it collects can be written to an account yet: PUT
 * /auth/cv and the profile's photo both need a session. Reading the CV in the tab and writing the
 * track and the skills into the pending answers kept the plan moving and lost the document - a
 * student who dropped a CV on the wizard and signed up came back to an account holding a name and no
 * file, which is the complaint this whole change answers. A photo chosen on the same page has the
 * same problem, and the same answer: it waits here.
 *
 * One store, named entries - 'cv' and 'photo' - because a second store doing the same job is a
 * second thing to fix and forget. A File cannot go in localStorage: it is not JSON, and a 1 MB PDF as
 * base64 would fill the quota. IndexedDB holds Blobs, so a file waits there until sign-up and the
 * account takes it then (frontend/js/auth.js, pushPendingCv and pushPendingPhoto). An entry is
 * deleted the moment it is read, and a send that fails puts that one entry back, so one file landing
 * never depends on the other.
 *
 * Every entry point answers rather than throws: storage blocked, a private window or an old browser
 * means "no pending file", and the wizard still works from the local preview it already shows.
 */
(function (window) {
  'use strict';

  var DB_NAME = 'hyt_pending_cv';   /* kept: the CVs already waiting in people's browsers live here */
  var STORE = 'files';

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

  /** Keep one file until there is an account. Resolves true when it is stored.
   *
   * A photo is stored PREPARED, not raw: the wizard runs it through js/photo-prepare.js first, so
   * what waits here is the account-sized data URL and its thumb (a few thousand characters), not the
   * six megabytes the phone produced. A raw Blob is still accepted for a caller that has no module
   * to prepare with, and auth.js prepares one of those on the way out - once - so an entry written
   * before this change does not lose its photo.
   */
  function save(name, file, options) {
    if (!name) return Promise.resolve(false);
    var prepared = options && options.prepared;
    if (!prepared && (!file || !file.size)) return Promise.resolve(false);
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put({
          blob: file || null,
          prepared: prepared || null,
          name: (file && file.name) || (options && options.name) || name,
          type: (file && file.type) || (options && options.type) || '',
          size: (file && file.size) || (options && options.size) || 0,
          at: Date.now()
        }, name);
        tx.oncomplete = function () { resolve(true); };
        tx.onerror = function () { reject(tx.error || new Error('write refused')); };
      });
    }).catch(function () { return false; });
  }

  /** One file, and it is gone from this browser once this answers. */
  function take(name) {
    if (!name) return Promise.resolve(null);
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE, 'readwrite');
        var store = tx.objectStore(STORE);
        var read = store.get(name);
        read.onsuccess = function () {
          var row = read.result || null;
          if (row) store.delete(name);
          resolve(row);
        };
        read.onerror = function () { reject(read.error || new Error('read refused')); };
        tx.oncomplete = function () { /* the delete is committed with the read */ };
        tx.onerror = function () { reject(tx.error || new Error('read refused')); };
      });
    }).catch(function () { return null; });
  }

  window.HYT_PENDING_FILES = { save: save, take: take };
})(window);
