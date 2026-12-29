/* One stored classification per logo file, read by every surface that draws a provider mark.

   A wordmark already spells the provider name, so the mark stands alone.
   A symbol (crest, monogram, glyph) carries no name of its own, so the name goes beside it.
   A file that is not classified yet keeps the name and drops the mark, so a name can never be
   printed twice while the rest of the catalog is classified.

   The classification lives in data/provider-logos.json as kindByFile, measured once from each
   file's ink box, and is never guessed from how a mark happens to be drawn. */
(function () {
  var base = window.location.pathname.indexOf('/pages/') !== -1 ? '../' : '';
  window.HYT_LOGO_KIND = window.HYT_LOGO_KIND || { byFile: {}, ready: false };

  function fileName(fileOrSrc) {
    return String(fileOrSrc || '').split('?')[0].split('/').pop().toLowerCase();
  }

  /* The classification is measured from each file's ink box, and a measurement can be wrong in one
     direction: a wide box of letters - an organisation that draws its whole name rather than a cut
     mark - measures as a symbol when it is a wordmark. The exceptions are recorded here, one line
     each with the reason beside it, rather than by quietly editing the generated data: the
     measurement stays the default, and every file that disagrees with it says so in one place that
     whoever reads the data will find. A file named here is classified as written, whatever the
     measurement said. */
  var OVERRIDES = {
    /* Draws "JOHNS HOPKINS UNIVERSITY" in a 78x26 box: a wordmark whose wide ink box measured as a
       symbol, which put the provider's name on the card twice - once in the mark, once in the pill. */
    'johns-hopkins-university.png': 'wordmark'
  };

  /**
   * The stored classification of one logo file.
   * @param {string | null | undefined} fileOrSrc the file name or a full URL
   * @returns {'wordmark' | 'symbol' | 'ambiguous' | null} null when the file is not classified yet
   */
  window.hytLogoKind = function (fileOrSrc) {
    var name = fileName(fileOrSrc);
    if (OVERRIDES[name]) return OVERRIDES[name];
    return window.HYT_LOGO_KIND.byFile[name] || null;
  };
  window.hytLogoKindOverrides = OVERRIDES;

  /**
   * Whether the provider's name has to be printed beside the mark.
   * @param {string | null | undefined} fileOrSrc the same value hytLogoKind takes
   * @returns {boolean} true for a symbol, an ambiguous mark, or a file not classified yet
   */
  window.hytLogoShowName = function (fileOrSrc) {
    var kind = window.hytLogoKind(fileOrSrc);
    return kind === 'symbol' || kind === 'ambiguous' || !kind;
  };

  /**
   * Whether the mark itself is drawn.
   * @param {string | null | undefined} fileOrSrc the same value hytLogoKind takes
   * @returns {boolean} true for a wordmark or a symbol
   */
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
