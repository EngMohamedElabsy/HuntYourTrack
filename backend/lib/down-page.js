'use strict';
/**
 * The page a reader gets when the server cannot reach its database.
 *
 * A page request is not an API call. A signed-in reader who reloaded a page while MySQL was down
 * used to get the JSON envelope as raw text on the screen - the same wall a program parses - while
 * the same page without a session answered with a page. It names the failure exactly as the JSON
 * does: the catalogue's code, sentence and fix, with a button that tries again. No stack, no query,
 * no filesystem path.
 */

/**
 * The page a reader gets when the database is down: what happened, what it is, and the way out.
 *
 * It names the failure the same way the JSON does - the code, the sentence and the fix from the
 * catalogue - because a person reading a page and a program reading a body should be told the same
 * thing in the same words. No stack, no query, no filesystem path: none of those help a reader and
 * all of them are somebody else's business.
 */
function downPage(entry, path, options = {}) {
    /* Two audiences, two paragraphs. A reader needs to know what happened, that nothing was lost,
       and the code to quote to support. The operator needs the fix - DB_HOST, MONGO_URI, which
       command to run - and that is developer-speak on a student's phone. So the fix is shown only
       where the person reading is the person running it: a local run, never the published site. */
    const showFix = options.showFix === true;
    const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
    return [
        '<!doctype html>',
        '<html lang="en"><head><meta charset="utf-8">',
        '<meta name="viewport" content="width=device-width, initial-scale=1">',
        '<title>' + esc(entry.status) + ' ' + esc(entry.code) + ' - HuntYourTrack</title>',
        '<style>*{box-sizing:border-box}',
        'body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#0b1020;color:#e8ecf6;',
        'margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:2rem}',
        'main{width:100%;max-width:38rem;background:#141b33;border:1px solid #26304d;border-radius:1rem;padding:2rem}',
        /* a phone is not a narrow desktop: the padding that frames the card on a laptop is the
           padding that pushes it off the edge of a 375 screen */
        '@media (max-width:480px){body{padding:.75rem}main{padding:1.25rem}h1{font-size:1.1rem}}',
        'h1{font-size:1.25rem;margin:0 0 .75rem}p{line-height:1.55;margin:.5rem 0}',
        'code{background:#0b1020;padding:.15rem .4rem;border-radius:.3rem;font-size:.9em}',
        '.fix{border-left:3px solid #4f7cff;padding-left:.9rem;margin:1rem 0}',
        'a.btn{display:inline-block;margin-top:1rem;background:#4f7cff;color:#fff;text-decoration:none;',
        'padding:.6rem 1rem;border-radius:.5rem;font-weight:600}</style></head><body><main>',
        '<h1>The site cannot reach its database</h1>',
        /* The catalogue's sentence is written for whoever reads the JSON, and it says "this server"
           and "the request". A reader gets the same fact in the words a reader uses. */
        '<p>' + esc(showFix ? entry.message : 'The site could not load its data, because the database it reads from is not answering right now.') + '</p>',
        '<p><code>' + esc(entry.code) + '</code> &middot; ' + esc(entry.status) + ' &middot; ' + esc(path || '/') + '</p>',
        showFix ? '<p class="fix">' + esc(entry.fix) + '</p>' : '',
        '<p>Nothing you did caused this and nothing was lost. This page is a message, not the site: ',
        'it comes back when the database does. Try again in a few minutes.</p>',
        '<p>If it keeps happening, tell support and quote the code above.</p>',
        '<a class="btn" href="' + esc(path || '/') + '">Try again</a>',
        '</main></body></html>'
    ].join('');
}


module.exports = { downPage };
