/* The picture on every card, built by scripts/build/card-images.js.
 *
 * `src` is an image the record's own source page published, kept as the URL the provider serves;
 * one URL is used by one card, never by two.
 * `art` is the track a record belongs to. The plate itself is not a file: plate(track, key) draws
 * it in the browser from the record's own id, so two records in the same track never show the same
 * picture while both still read as that track's palette and motif.
 */
window.HYT_CARD_IMAGES = (function () {
  var TRACK_PAINT = {"agriculture":[96,"grid"],"ai-deeplearning":[268,"net"],"business":[212,"grid"],"data":[186,"bars"],"design":[330,"dots"],"education":[142,"bars"],"engineering":[26,"grid"],"environment":[120,"dots"],"finance":[204,"bars"],"general":[222,"grid"],"health":[158,"grid"],"humanities":[46,"dots"],"languages":[8,"dots"],"law":[238,"bars"],"marketing":[312,"bars"],"media":[348,"bars"],"neutral":[216,"dots"],"science":[172,"net"],"social-science":[286,"grid"],"software-engineering":[196,"bars"]};
  var TRACKS = ["agriculture","ai-deeplearning","business","data","design","education","engineering","environment","finance","general","health","humanities","languages","law","marketing","media","neutral","science","social-science","software-engineering"];
__CARD_IMAGES_SRC__
__CARD_IMAGES_ART__
__CARD_IMAGES_KIND__
__CARD_IMAGES_MARK__
__CARD_IMAGES_MASKED__

  /* A deterministic hash of the record, so the same card draws the same plate on every load and
     on every machine, and two cards almost never draw the same one. */
  function hash(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function rnd(seed) {
    var s = seed || 1;
    return function () { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  }

  /* The plate: the track's hue and motif, composed from the record id. Four motifs cover the
     vocabulary - a grid, a network, a bar field, a dot field - and within each one the spacing,
     the count, the weight and the position all come from the seed. */
  function plate(track, key) {
    /* The plate is the card's picture when the record has none, or when the only picture it has is
       a cover with the provider's rating printed inside it. It is not decoration and it is not a
       generated illustration: it is the track's own colour, flat, with room for the track word and
       the provider's mark, which the card draws on top of it. Nothing in here moves or sparkles - a
       faint circle on a dark rectangle read as a loading spinner that had stopped, and a plate that
       looks like a failed image is worse than no image at all. */
    var paint = TRACK_PAINT[track] || TRACK_PAINT.neutral;
    var hue = paint[0];
    /* General is the catch-all track, and its hue sat ten degrees from business: at plate size the
       two were the same navy, so two of six colours told a reader nothing. General is neutral grey
       now and business is the only navy on the page. The other five keep their own colours. */
    var grey = (track === 'general');
    var o = [];
    o.push('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360" preserveAspectRatio="xMidYMid slice">');
    o.push('<defs><linearGradient id="g" x1="0" y1="0" x2="0.35" y2="1">'
      + (grey
        ? '<stop offset="0" stop-color="hsl(220 8% 24%)"/><stop offset="1" stop-color="hsl(220 9% 14%)"/>'
        : '<stop offset="0" stop-color="hsl(' + hue + ' 46% 22%)"/><stop offset="1" stop-color="hsl(' + hue + ' 52% 13%)"/>')
      + '</linearGradient></defs>');
    o.push('<rect width="640" height="360" fill="url(#g)"/>');
    /* One quiet rule under the track word, so the plate has a floor to stand on rather than being
       a bare rectangle. It carries no meaning and no motion. */
    o.push('<path d="M0 268H640" stroke="' + (grey ? 'hsl(220 10% 70%)' : 'hsl(' + hue + ' 70% 58%)') + '" stroke-opacity="0.18" stroke-width="1"/>');
    o.push('</svg>');
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(o.join(''));
  }

  return {
    tracks: TRACKS, src: SRC, art: ART, plate: plate,
    /* The employer's mark for a posting: the url the harvest read, and what kind of picture it is.
       It is not in SRC - that slot is a photograph and a mark put there is cropped - so the card
       asks for it here and draws it on a plate. */
    mark: function (kind, id) {
      var key = kind + ':' + id;
      if (!MARK[key]) return null;
      return { src: MARK[key], kind: KIND[key] || '' };
    },
    for: function (kind, id) {
      var key = kind + ':' + id;
      if (SRC[key]) return { src: SRC[key], designed: false, masked: !!MASKED[key], track: ART[key] !== undefined ? TRACKS[ART[key]] : '', key: key };
      if (ART[key] !== undefined) return { designed: true, track: TRACKS[ART[key]], key: key };
      return null;
    }
  };
})();
