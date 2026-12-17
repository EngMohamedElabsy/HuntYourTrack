/* The shape of a home row lives here and nowhere else.
 *
 * A row shows `length` cards. At `ceiling` the row stops growing and the button under it
 * hands over to the catalog page instead of appending another card. The page that slices
 * the list and the renderer that draws each card both read those numbers from here, so a row
 * cannot disagree with itself about how long it is.
 *
 * `arrange()` puts the reviewed cards first, in the order they were reviewed. `home-covers.json`
 * supplies their ids and local photos; `home-covers.js` gets the synchronously built cover map from
 * `scripts/build/card-images.js`, so the renderer can use it before either home or inner cards paint.
 */
window.HYT_HOME_ROWS = (function () {
    // nine is the reviewed row. A phone at 390 with nine cards doubled the frame cost of the
    // row (p50 50ms to 83ms, frames over 50ms 18 to 60 on the same scroll), and six holds the
    // cost the row already had, so a phone shows six and swipes the track for the rest.
    var LENGTH = 9;
    var LENGTH_PHONE = 6;
    var CEILING = 9;
    var PHONE = '(max-width: 700px)';
    var covers = {};
    var order = { course: [], internship: [] };
    var loading = null;

    function load() {
        if (loading) return loading;
        loading = fetch('data/home-covers.json', { cache: 'no-cache' })
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(function (data) {
                if (!data) return covers;
                ['course', 'internship'].forEach(function (kind) {
                    (data[kind] || []).forEach(function (entry) {
                        if (entry && entry.id && entry.src) {
                            covers[entry.id] = entry;
                            order[kind].push(entry.id);
                        }
                    });
                });
                return covers;
            })
            .catch(function () { return covers; });
        return loading;
    }

    function coverFor(id) {
        return covers[id] || null;
    }

    /* reviewed cards first, in review order; everything else keeps catalog order behind them */
    function arrange(list, kind) {
        var ids = order[kind] || [];
        if (!ids.length || !list || !list.length) return list;
        var byId = {};
        list.forEach(function (item) { if (item && item.id) byId[item.id] = item; });
        var head = [];
        var seen = {};
        ids.forEach(function (id) {
            if (byId[id]) { head.push(byId[id]); seen[id] = true; }
        });
        return head.concat(list.filter(function (item) { return item && !seen[item.id]; }));
    }

    function lengthFor() {
        return (window.matchMedia && window.matchMedia(PHONE).matches) ? LENGTH_PHONE : LENGTH;
    }

    function watchLength(onChange) {
        if (!window.matchMedia || typeof onChange !== 'function') return;
        var mq = window.matchMedia(PHONE);
        var handler = function () { onChange(lengthFor()); };
        if (mq.addEventListener) mq.addEventListener('change', handler);
        else if (mq.addListener) mq.addListener(handler);
    }

    return { lengthFor: lengthFor, ceiling: CEILING, load: load, coverFor: coverFor, arrange: arrange, watchLength: watchLength, covers: covers };
})();
