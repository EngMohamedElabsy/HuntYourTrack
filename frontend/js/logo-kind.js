/* One stored classification per logo file, read by every surface that draws a provider mark.

   A wordmark already spells the provider name, so the mark stands alone.
   A symbol (crest, monogram, glyph) carries no name of its own, so the name goes beside it.
   A file that is not classified yet keeps the name and drops the mark, so a name can never be
   printed twice while the rest of the catalogue is classified.

   The classification lives in data/provider-logos.json as kindByFile, measured once from each
   file's ink box, and is never guessed from how a mark happens to be drawn. */
(function () {
  var base = window.location.pathname.indexOf('/pages/') !== -1 ? '../' : '';
  window.HYT_LOGO_KIND = window.HYT_LOGO_KIND || { byFile: {}, ready: false };

  function fileName(fileOrSrc) {
    return String(fileOrSrc || '').split('?')[0].split('/').pop().toLowerCase();
  }

  window.hytLogoKind = function (fileOrSrc) {
    return window.HYT_LOGO_KIND.byFile[fileName(fileOrSrc)] || null;
  };

  window.hytLogoShowName = function (fileOrSrc) {
    var kind = window.hytLogoKind(fileOrSrc);
    return kind === 'symbol' || kind === 'ambiguous' || !kind;
  };

  window.hytLogoShowMark = function (fileOrSrc) {
    var kind = window.hytLogoKind(fileOrSrc);
    return kind === 'wordmark' || kind === 'symbol';
  };

  function apply(data) {
    if (!data || !data.kindByFile) return;
    window.HYT_LOGO_KIND.byFile = data.kindByFile;
    window.HYT_LOGO_KIND.ready = true;
    document.dispatchEvent(new CustomEvent('hyt:logo-kinds'));
  }

  if (window.HYT_LOGO_KIND.ready) return;
  (window.HYT_FETCH_RESP ? window.HYT_FETCH_RESP : fetch)(base + 'data/provider-logos.json')
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(apply)
    .catch(function () {});
})();
