/* The sign-in card as an overlay, over the page the visitor was already reading.
 *
 * One source of truth: the card is auth.html itself, in a frame. Nothing here copies the
 * form's markup, so the sign-in card cannot drift from the one the page still serves when
 * JavaScript is off or when someone opens auth.html directly.
 *
 * The backdrop really blurs the page behind it (backdrop-filter). Where the browser does
 * not support that, the same backdrop is drawn denser and flatter instead - see the
 * @supports block in auth-overlay's stylesheet below - and the overlay still works.
 */
(function (window, document) {
  'use strict';

  var OPEN_CLASS = 'hyt-auth-overlay-open';
  var trigger = null;
  var root = null;
  var frame = null;

  function baseFromPage() {
    try {
      return new URLSearchParams(window.location.search).get('api') || '';
    } catch (err) {
      return '';
    }
  }

  /* The sign-in card lives in pages/, so the destination it answers with is relative to pages/.
     This page is not always there: index.html and 404.html sit at the root. The prefix is added
     here, once, from the page the overlay was opened on. Without it a sign-in started from any
     page inside pages/ asked for pages/student.html and the browser resolved that against the
     current directory, landing on pages/pages/student.html and a 404. */
  function pagePrefix() {
    return /\/pages\/[^/]*$/.test(window.location.pathname) ? '' : 'pages/';
  }

  function authUrl(href) {
    var url;
    try {
      url = new URL(href, window.location.href);
    } catch (err) {
      return null;
    }
    var api = url.searchParams.get('api') || baseFromPage();
    if (api) url.searchParams.set('api', api);
    url.searchParams.set('embed', '1');
    return url.toString();
  }

  function styles() {
    if (document.getElementById('hyt-auth-overlay-style')) return;
    var style = document.createElement('style');
    style.id = 'hyt-auth-overlay-style';
    style.textContent = [
      'html.' + OPEN_CLASS + ', html.' + OPEN_CLASS + ' body{overflow:hidden;}',
      '#hyt-auth-overlay{position:fixed;inset:0;z-index:9600;display:flex;align-items:center;justify-content:center;padding:1.25rem;}',
      /* The dock is position:fixed with z-index 60, but it also carries a backdrop-filter and a
         drag transform, so the browser composites it as its own layer and paints it over this
         overlay on a phone even though 60 is far below 9600: at 390x844 the Home/Courses/
         Internships/Jobs/Roadmap bar sat across the bottom of the sign-in card. Raising this
         overlay's number does not win that fight, because the numbers are not what lost it.
         So while the overlay is open the bar is taken out of the page. display, not visibility:
         measured at 390x844, hiding it with visibility left its composited layer painting over
         the card, because the layer is not invalidated when only visibility changes. The rule
         exists only while the open class is on the root, so the bar comes back untouched when
         the overlay closes; the inline drag transform and the z-index survive the toggle. */
      'html.' + OPEN_CLASS + ' #hyt-dock,html.' + OPEN_CLASS + ' .mobile-bottom-nav{display:none !important;}',
      '#hyt-auth-overlay .hyt-auth-backdrop{position:absolute;inset:0;background:var(--scrim);',
      '-webkit-backdrop-filter:blur(18px) saturate(115%);backdrop-filter:blur(18px) saturate(115%);}',
      '@supports not ((backdrop-filter:blur(1px)) or (-webkit-backdrop-filter:blur(1px))){',
      '#hyt-auth-overlay .hyt-auth-backdrop{background:var(--scrim);}}',
      '#hyt-auth-overlay .hyt-auth-panel{position:relative;width:100%;max-width:1000px;height:100%;max-height:720px;',
      'display:flex;background:transparent;}',
      '#hyt-auth-overlay iframe{width:100%;height:100%;border:0;background:transparent;display:block;}',
      '#hyt-auth-overlay .hyt-auth-placeholder{position:absolute;inset:0;display:flex;flex-direction:column;',
      'align-items:center;justify-content:center;gap:.9rem;border-radius:18px;background:var(--scrim);}',
      '#hyt-auth-overlay .hyt-auth-spinner{width:34px;height:34px;border-radius:50%;border:3px solid var(--color-border);',
      'border-top-color:var(--brand-400);animation:hyt-auth-spin .8s linear infinite;}',
      '@keyframes hyt-auth-spin{to{transform:rotate(360deg);}}',
      '@media (prefers-reduced-motion:reduce){#hyt-auth-overlay .hyt-auth-spinner{animation:none;}}',
      '#hyt-auth-overlay .hyt-auth-placeholder-text{margin:0;font:inherit;font-size:.9rem;color:var(--color-foreground);}',
      '#hyt-auth-overlay .hyt-auth-close{position:absolute;top:0.6rem;right:0.6rem;z-index:2;width:36px;height:36px;border-radius:50%;',
      /* The glyph takes the page's own ink. It was var(--neutral-900), a fixed dark navy, on
         var(--color-card), which flips with the theme: in dark mode that is 15,23,42 on 19,19,21,
         a contrast of 1.04 - the button drew as an empty ring and the overlay had no visible way
         out. Measured: 1.04 before, and the ink token is 12.9 on the same surface after. */
      'border:1px solid var(--color-border);background:var(--color-card);color:var(--color-foreground);font-size:1.15rem;line-height:1;cursor:pointer;',
      'display:flex;align-items:center;justify-content:center;box-shadow:var(--shadow-sm);}',
      /* The hover fill was var(--neutral-0), a fixed white: on a dark card it flashed to a white disc.
         It is the same card surface nudged toward the ink, so it reads as a hover in both themes. */
      '#hyt-auth-overlay .hyt-auth-close:hover{background:color-mix(in srgb, var(--color-foreground) 8%, var(--color-card));}',
      '@media (max-width:850px){#hyt-auth-overlay{padding:0.5rem;}',
      /* At phone width the top of the card is the blue band that carries the greeting, and the close
         button used to sit on it: a 34px disc 0.35rem in from the panel's corner landed on the
         band's rounded corner at 375, measured with the card's top edge at y=30 and the button
         spanning y=14 to y=48. The panel now keeps a strip above the frame for the button to live
         in, so the card starts below the button and the button sits on the blurred page instead of
         on the card's own blue. The strip is padding on the panel rather than an offset on the
         button, because an offset would have put the button over the form's heading instead. */
      '#hyt-auth-overlay .hyt-auth-panel{max-height:100%;border-radius:18px;padding-top:2.9rem;}',
      '#hyt-auth-overlay .hyt-auth-close{top:0.35rem;right:0.35rem;width:34px;height:34px;}}'
    ].join('');
    (document.head || document.documentElement).appendChild(style);
  }

  function open(href, opener) {
    if (root) return;
    var src = authUrl(href || 'auth.html');
    if (!src) return;
    /* The card opens on top of the page the person was reading, so signing in here has to put
       them back on it. The frame is handed the address it is covering as the same redirect the
       standalone page takes, and the answer below navigates to the target the sign-in page
       validated, which is a course page rather than the dashboard. An href that already names
       its own redirect keeps it: for-you.js opens this card with a target of its own. */
    if (!/[?&]redirect=/.test(src)) {
      var here = window.location.pathname + window.location.search + window.location.hash;
      src += (src.indexOf('?') >= 0 ? '&' : '?') + 'redirect=' + encodeURIComponent(here);
    }
    styles();
    trigger = opener || document.activeElement;

    root = document.createElement('div');
    root.id = 'hyt-auth-overlay';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', 'Sign in or create an account');

    var backdrop = document.createElement('div');
    backdrop.className = 'hyt-auth-backdrop';

    var panel = document.createElement('div');
    panel.className = 'hyt-auth-panel';

    frame = document.createElement('iframe');
    frame.title = 'Sign in or create an account';
    frame.setAttribute('allow', 'clipboard-write');
    frame.src = src;

    /* The frame's document is a second page load, so on a slow connection the card is missing for
       over a second after the overlay opens. This sits under the frame and goes as soon as the
       frame has loaded, so nothing is covered once the real card is there. */
    var placeholder = document.createElement('div');
    placeholder.className = 'hyt-auth-placeholder';
    placeholder.setAttribute('aria-hidden', 'true');
    var spinner = document.createElement('div');
    spinner.className = 'hyt-auth-spinner';
    var loadingText = document.createElement('p');
    loadingText.className = 'hyt-auth-placeholder-text';
    loadingText.textContent = 'Loading sign in\u2026';
    placeholder.appendChild(spinner);
    placeholder.appendChild(loadingText);

    var close = document.createElement('button');
    close.type = 'button';
    close.className = 'hyt-auth-close';
    close.setAttribute('aria-label', 'Close');
    close.textContent = '\u00d7';

    panel.appendChild(placeholder);
    panel.appendChild(frame);
    panel.appendChild(close);
    root.appendChild(backdrop);
    root.appendChild(panel);
    document.body.appendChild(root);
    document.documentElement.classList.add(OPEN_CLASS);

    close.addEventListener('click', closeOverlay);
    backdrop.addEventListener('click', closeOverlay);
    document.addEventListener('keydown', onKeydown, true);

    frame.addEventListener('load', function () {
      if (placeholder.parentNode) placeholder.remove();
      try {
        var doc = frame.contentDocument;
        var first = doc && doc.querySelector('#login-email');
        if (first) first.focus();
      } catch (err) {
        /* cross-document focus is best effort */
      }
    });
  }

  function onKeydown(event) {
    if (event.key === 'Escape') {
      event.stopPropagation();
      closeOverlay();
    }
  }

  function closeOverlay() {
    if (!root) return;
    document.removeEventListener('keydown', onKeydown, true);
    root.remove();
    root = null;
    frame = null;
    document.documentElement.classList.remove(OPEN_CLASS);
    if (trigger && typeof trigger.focus === 'function') trigger.focus();
    trigger = null;
  }

  /* Clicks on any link to the sign-in page open the card instead of leaving the page.
     The link itself is untouched, so middle-click, "open in new tab" and a browser
     without this script still go to the page. */
  document.addEventListener('click', function (event) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    var link = event.target && event.target.closest ? event.target.closest('a[href]') : null;
    if (!link) return;
    if (link.target && link.target !== '_self') return;
    var href = link.getAttribute('href') || '';
    if (!/(^|\/)auth\.html(\?|$|#)/.test(href)) return;
    event.preventDefault();
    open(link.href, link);
  }, false);

  window.addEventListener('message', function (event) {
    if (event.origin !== window.location.origin) return;
    var data = event.data || {};
    if (data.type === 'hyt-auth-close') { closeOverlay(); return; }
    if (data.type === 'hyt-auth-done') {
      var role = String(data.role || 'student');
      var page = role === 'admin' ? 'admin.html' : (role === 'employer' ? 'employer.html' : 'student.html');
      /* The sign-in page answers with the redirect it was opened with, once it has checked that
         the page exists and that this role may open it. The role's own home is what is left when
         there is no such answer, or when the page the person came from cannot hold them. */
      var target = typeof data.target === 'string' && data.target ? data.target : page;
      /* That answer is relative to pages/ as well, because it is the redirect the card validated
         against its own location. The line above prefixes the fallback only, so a sign-in started
         on index.html or 404.html used the answer as it stood and navigated to /student.html,
         which the host answers 404. Prefix a relative answer the same way; an absolute path or a
         URL is already unambiguous and is left alone. */
      if (pagePrefix() && !/^(?:[a-z][a-z0-9+.-]*:|\/)/i.test(target)) target = pagePrefix() + target;
      closeOverlay();
      /* the navigation helper owns the API base, so hand it the plain target and let it
         add the query; the assignment below only runs on a page that has no helper */
      if (window.HYT_NAV && window.HYT_NAV.go) { window.HYT_NAV.go(target); return; }
      var api = baseFromPage();
      window.location.href = target + (api ? '?api=' + encodeURIComponent(api) : ''); /* only reached when there is no HYT_NAV on the page, so HYT_NAV.go(target) is not an option and there is no server base to preserve */
    }
  });

  window.HYT_AUTH_OVERLAY = { open: open, close: closeOverlay };
})(window, document);
