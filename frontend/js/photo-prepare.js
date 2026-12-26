/* A photo, made small enough to keep on an account.
 *
 * One place, because there were becoming three: the profile shrinks a chosen photo to fit the
 * account's budget, the workspace dock shrinks an avatar for its own bar, and the wizard - which
 * asks a new student for a photo before there is an account to keep it on - would have made a third.
 * Two of them are here now; the dock's copy is its own file and is noted as a follow-up rather than
 * moved tonight.
 *
 * The rule the steps encode is the account's, not this file's: a data URL that fits 60,000
 * characters, stepped down through 160, 128, 96 and 64 pixels until it does. A photo that cannot be
 * made to fit at 64 is refused with a sentence rather than saved at a size the account would reject.
 *
 * Every entry point answers a rejected promise rather than throwing: a browser with no canvas, a
 * file that is not an image, a file that cannot be read. The caller decides what to say.
 */
(function (window) {
  'use strict';

  var PHOTO_MAX = 60000;   /* the account's budget for the stored data URL */
  var THUMB_MAX = 96;      /* the copy a share link can carry */

  /* An image, decoded. `cors` asks for the anonymous cross-origin mode, which is what makes a canvas
     that has drawn it readable again: without it a photo hosted somewhere else taints the canvas
     and toDataURL throws, so an account whose photo is a link could never be thumbnailed. */
  function loadImage(src, cors) {
    return new Promise(function (resolve, reject) {
      var img = new window.Image();
      if (cors && /^https:\/\//i.test(String(src || ''))) img.crossOrigin = 'anonymous';
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error('That image could not be read.')); };
      img.src = src;
    });
  }

  function encodeImage(img, maxDim, quality) {
    var scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    var w = Math.max(1, Math.round(img.width * scale));
    var h = Math.max(1, Math.round(img.height * scale));
    var canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    var ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', quality);
  }

  /* One decode, two sizes: the account keeps a copy inside its budget, and a share link takes the
     thumbnail. Both come back from the same decode so the file is read once. */
  function prepare(file) {
    if (!file || !/^image\//.test(file.type)) return Promise.reject(new Error('Choose an image file (PNG, JPG or WebP).'));
    return new Promise(function (resolve, reject) {
      var reader = new window.FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = function () { reject(new Error('That file could not be read.')); };
      reader.readAsDataURL(file);
    }).then(function (dataUrl) { return loadImage(dataUrl); }).then(function (img) {
      var steps = [[160, 0.82], [160, 0.7], [128, 0.72], [128, 0.6], [96, 0.6], [64, 0.55]];
      var account = '';
      for (var i = 0; i < steps.length; i++) {
        account = encodeImage(img, steps[i][0], steps[i][1]);
        if (account.length <= PHOTO_MAX) break;
      }
      if (account.length > PHOTO_MAX) {
        throw new Error('That photo could not be made small enough to save. Try a simpler picture, or paste a link to one instead.');
      }
      return { account: account, thumb: encodeImage(img, THUMB_MAX, 0.7) };
    });
  }

  window.HYT_PHOTO = { prepare: prepare, loadImage: loadImage, encodeImage: encodeImage, PHOTO_MAX: PHOTO_MAX, THUMB_MAX: THUMB_MAX };
})(window);
