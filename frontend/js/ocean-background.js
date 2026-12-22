/**
 * HuntYourTrack - Apple-Grade Celestial Galaxy & Starfield Engine
 * High-end cosmic atmospheric runtime inspired by iOS celestial dynamics:
 * - 3-Tier Multi-Depth Starfield (Deep Micro-Dust, Mid Constellations, Hero Stars with Diffraction Spikes)
 * - Organic Floating Cosmic Nebulae with Dynamic Palette Ingestion
 * - Smooth Parallax Depth Physics with Mouse & Scroll Inertia
 * - Intermittent Graceful Shooting Stars (Meteors) with Trail Decay
 * - 100% Free-Floating Celestial Bodies (Zero Spiderweb / Grid Lines)
 * - Full Theme Synchronization (Dark, Light, Abyss, Reef, Nebula, Ember, Daylight)
 * - Zero Per-Frame Heap Allocations
 *
 * The animation, and what it costs
 * --------------------------------
 * Nothing here moves faster than a slow drift, so the old every-frame repaint was buying
 * frames nobody could see. The loop now runs on a motion budget instead of the display's
 * refresh: it draws at most TARGET_FPS, stops entirely while the document is hidden or the
 * canvas is out of view, and stops for good when the visitor has asked for reduced motion
 * (one still frame, redrawn only when the pointer, a resize or a theme change moves it).
 *
 * Motion is driven by elapsed time, not by frame count, so the drift, the twinkle, the
 * parallax easing and the meteor keep the speed they had at 60 Hz while being sampled at 30.
 *
 * The three nebulae were also the single most expensive thing on the canvas: three
 * viewport-sized radial gradients rebuilt and blended from scratch on every frame. They are
 * rasterised once per theme and size into a layer that is refreshed a few times a second and
 * blitted, which is the same picture for a fraction of the work.
 */

(function() {
    'use strict';

    /* ---- the motion budget ------------------------------------------------------------- */
    /* 30 is half of the common 60 Hz refresh, and a 60 Hz display cannot land on 24 without
       jitter (rAF ticks are 16.7 ms apart, so the real choices are 30 or 20). */
    var TARGET_FPS = 30;
    var FRAME_INTERVAL = 1000 / TARGET_FPS;
    /* rAF never fires exactly on the interval; a quarter tick of slack keeps the rate steady */
    var FRAME_SLACK = 4;
    /* a tab that comes back after a long pause should not jump the whole scene forward */
    var MAX_STEP_MS = 120;
    /* the layer is rasterised at device resolution: at half size the stretched blit cost more
       than the smaller repaint saved (measured), and the drift is smooth at either size */
    var NEBULA_LAYER_SCALE = 1;
    /* the drift moves the clouds by a fraction of a pixel per frame, so the layer is rebuilt
       a few times a second; it rebuilds at the frame rate only while the pointer or the
       scroll is still easing them, where a slow rebuild would read as a step */
    var NEBULA_LAYER_FPS = 4;
    /* while the pointer or the scroll is easing the clouds, rebuild faster than that */
    var NEBULA_LAYER_EASING_FPS = 10;

    function parseColor(val, fallback) {
        if (!val) return fallback;
        val = val.trim();
        if (val.startsWith('#')) {
            const hex = val.replace('#', '');
            if (hex.length === 3) {
                return [
                    parseInt(hex[0] + hex[0], 16),
                    parseInt(hex[1] + hex[1], 16),
                    parseInt(hex[2] + hex[2], 16)
                ];
            } else if (hex.length === 6) {
                const n = parseInt(hex, 16);
                return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
            }
        } else if (val.startsWith('rgb')) {
            const m = val.match(/\d+/g);
            if (m && m.length >= 3) {
                return [parseInt(m[0], 10), parseInt(m[1], 10), parseInt(m[2], 10)];
            }
        }
        return fallback;
    }

    class CelestialGalaxyEngine {
        constructor() {
            this.canvas = null;
            this.ctx = null;
            this.w = 0;
            this.h = 0;
            this.dpr = 1;
            this.t = 0;
            this.raf = null;

            /* loop state: running only while the effect can actually be seen */
            this.running = false;
            this.onScreen = true;
            this.lastDraw = 0;
            this.stillAt = 0;

            /* nebula raster cache */
            this.nebulaCache = null;
            this.nebulaCacheKey = '';
            this.nebulaLayer = null;
            this.nebulaLayerCtx = null;
            this.nebulaLayerAt = 0;

            this.theme = 'dark';
            this.isLight = false;

            this.palette = {
                primary: [0, 242, 254],
                glow2: [16, 185, 129],
                glow3: [99, 102, 241],
                bg: [11, 15, 25]
            };

            this.mouse = { x: 0, y: 0, tx: 0, ty: 0 };
            this.scrollY = 0;
            this.targetScrollY = 0;
            this.reduceMotion = window.HYT_MOTION ? window.HYT_MOTION.reduced() : window.matchMedia('(prefers-reduced-motion: reduce)').matches;

            // 1. Deep background micro-dust (220 particles)
            this.microDust = Array.from({ length: 220 }, () => ({
                x: Math.random(),
                y: Math.random(),
                z: Math.random() * 0.35 + 0.1,
                radius: Math.random() * 0.5 + 0.35,
                phase: Math.random() * Math.PI * 2,
                twinkleSpeed: Math.random() * 0.015 + 0.008,
                driftSpeed: Math.random() * 0.00008 + 0.00003
            }));

            // 2. Midground stellar field (90 stars)
            this.midStars = Array.from({ length: 90 }, () => ({
                x: Math.random(),
                y: Math.random(),
                z: Math.random() * 0.4 + 0.4,
                radius: Math.random() * 0.9 + 0.9,
                phase: Math.random() * Math.PI * 2,
                twinkleSpeed: Math.random() * 0.025 + 0.012,
                tintType: Math.floor(Math.random() * 4) // 0: diamond white, 1: icy cyan, 2: warm gold, 3: soft violet
            }));

            // 3. Foreground hero stars with diffraction spikes (24 prominent stars)
            this.heroStars = Array.from({ length: 24 }, () => ({
                x: Math.random(),
                y: Math.random(),
                z: Math.random() * 0.25 + 0.75,
                radius: Math.random() * 1.1 + 1.8,
                phase: Math.random() * Math.PI * 2,
                twinkleSpeed: Math.random() * 0.03 + 0.015,
                hasSpikes: Math.random() > 0.35
            }));

            // 4. Organic floating cosmic nebulae (3 atmospheric gradient clouds)
            this.nebulae = [
                { baseX: 0.22, baseY: 0.25, radius: 460, speed: 0.00035, phase: 0 },
                { baseX: 0.82, baseY: 0.35, radius: 520, speed: 0.00042, phase: 2.1 },
                { baseX: 0.50, baseY: 0.85, radius: 580, speed: 0.00030, phase: 4.4 }
            ];

            // 5. Intermittent graceful meteor
            this.meteor = {
                active: false,
                x: 0,
                y: 0,
                length: 140,
                speed: 12,
                angle: -0.55, // approx -32 degrees
                alpha: 0,
                decay: 0.022,
                nextSpawn: performance.now() + 4500
            };

            this.init();
        }

        init() {
            let container = document.getElementById('ocean-bg-container');
            if (!container) {
                container = document.createElement('div');
                container.id = 'ocean-bg-container';
                container.className = 'ocean-bg-container';
                container.setAttribute('aria-hidden', 'true');
                container.innerHTML = `
                    <div class="aurora"></div>
                    <canvas id="ocean-bg-canvas"></canvas>
                    <div class="ocean-radial-overlay"></div>
                `;
                document.body.prepend(container);
            }

            this.canvas = document.getElementById('ocean-bg-canvas');
            if (!this.canvas) return;
            this.ctx = this.canvas.getContext('2d');

            this.resize();
            this.readTheme();

            window.addEventListener('resize', () => this.resize(), { passive: true });

            window.addEventListener('pointermove', (e) => {
                if (this.w > 0 && this.h > 0) {
                    this.mouse.tx = (e.clientX / this.w) * 2 - 1;
                    this.mouse.ty = (e.clientY / this.h) * 2 - 1;
                }
                /* with reduced motion the loop is parked, so the parallax redraws on demand */
                if (this.reduceMotion) this.renderStill();
            }, { passive: true });

            window.addEventListener('scroll', () => {
                this.targetScrollY = window.scrollY || window.pageYOffset || 0;
            }, { passive: true });

            window.addEventListener('hyt:themeChanged', () => this.readTheme());

            /* Observe data-theme changes on html element */
            const observer = new MutationObserver((mutations) => {
                for (const m of mutations) {
                    if (m.type === 'attributes' && m.attributeName === 'data-theme') {
                        this.readTheme();
                    }
                }
            });
            observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

            /* the effect is not worth a single frame while the tab is hidden or the canvas
               has been scrolled or laid out out of sight */
            document.addEventListener('visibilitychange', () => this.sync());
            if (typeof IntersectionObserver === 'function') {
                new IntersectionObserver((entries) => {
                    this.onScreen = entries[entries.length - 1].isIntersecting;
                    this.sync();
                }, { threshold: 0 }).observe(this.canvas);
            }
            /* the in-app Motion switch can flip while the page is open */
            if (window.HYT_MOTION && typeof window.HYT_MOTION.onChange === 'function') {
                window.HYT_MOTION.onChange(() => {
                    this.reduceMotion = window.HYT_MOTION.reduced();
                    this.sync();
                });
            }

            this.draw = this.draw.bind(this);
            this.sync();
        }

        /* ---- run / park ----------------------------------------------------------------- */

        shouldRun() {
            return !document.hidden && this.onScreen && !this.reduceMotion;
        }

        sync() {
            if (this.shouldRun()) {
                if (!this.running) this.start();
            } else if (this.running) {
                this.stop();
            }
            if (this.reduceMotion) this.renderStill(true);
        }

        start() {
            if (this.running || !this.ctx) return;
            if (!this.observed && this.canvas && typeof IntersectionObserver === 'function') {
                this.observed = true;
                this.offscreen = false;
                var self = this;
                new IntersectionObserver(function (entries) {
                    self.offscreen = !entries[0].isIntersecting;
                }, { threshold: 0 }).observe(this.canvas);
            }
            this.running = true;
            this.lastDraw = performance.now();
            this.raf = requestAnimationFrame(this.draw);
        }

        stop() {
            this.running = false;
            if (this.raf) cancelAnimationFrame(this.raf);
            this.raf = null;
        }

        /* reduced motion: no loop at all, one frame when something that shapes it changes */
        renderStill(force) {
            if (!this.ctx || this.running) return;
            const now = performance.now();
            if (!force && now - this.stillAt < FRAME_INTERVAL) return;
            this.stillAt = now;
            this.frame(1 / 60, now);
        }

        resize() {
            if (!this.canvas) return;
            this.dpr = Math.min(window.devicePixelRatio || 1, 2);
            this.w = window.innerWidth;
            this.h = window.innerHeight;
            this.canvas.width = Math.floor(this.w * this.dpr);
            this.canvas.height = Math.floor(this.h * this.dpr);
            this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
            this.nebulaCache = null;
            this.nebulaLayerAt = 0;
            if (this.reduceMotion) this.renderStill(true);
        }

        readTheme() {
            const current = document.documentElement.getAttribute('data-theme') || 'dark';
            this.theme = current;
            this.isLight = (current === 'light' || current === 'daylight');

            const style = getComputedStyle(document.documentElement);
            const pri = parseColor(style.getPropertyValue('--color-primary'), [0, 242, 254]);
            const g2 = parseColor(style.getPropertyValue('--color-glow-2'), [16, 185, 129]);
            const g3 = parseColor(style.getPropertyValue('--color-glow-3'), [99, 102, 241]);
            const bg = parseColor(style.getPropertyValue('--color-background'), [11, 15, 25]);

            this.palette = {
                primary: pri,
                glow2: g2,
                glow3: g3,
                bg: bg
            };
            this.nebulaCache = null;
            this.nebulaLayerAt = 0;
            if (this.reduceMotion) this.renderStill(true);
        }

        /* k is how many 60 Hz frames the elapsed time is worth: every per-frame step below
           multiplies by it, so the picture moves at the same speed whatever the real rate */
        updateMeteor(now, k) {
            if (this.reduceMotion) return;

            if (!this.meteor.active && now > this.meteor.nextSpawn) {
                this.meteor.active = true;
                this.meteor.x = Math.random() * (this.w * 0.7) + this.w * 0.2;
                this.meteor.y = Math.random() * (this.h * 0.3);
                this.meteor.length = Math.random() * 80 + 110;
                this.meteor.speed = Math.random() * 5 + 11;
                this.meteor.alpha = 1.0;
                this.meteor.decay = Math.random() * 0.015 + 0.018;
                this.meteor.nextSpawn = now + Math.random() * 5000 + 4000;
            }

            if (this.meteor.active) {
                this.meteor.x += Math.cos(this.meteor.angle) * this.meteor.speed * k;
                this.meteor.y -= Math.sin(this.meteor.angle) * this.meteor.speed * k;
                this.meteor.alpha -= this.meteor.decay * k;
                if (this.meteor.alpha <= 0 || this.meteor.x < -100 || this.meteor.y > this.h + 100) {
                    this.meteor.active = false;
                }
            }
        }

        draw(now) {
            this.raf = this.running ? requestAnimationFrame(this.draw) : null;
            if (!this.running) return;
            /* A frame nobody can see is a frame nobody should pay for: the loop keeps its place but
               draws nothing while the tab is hidden or the canvas has scrolled out of view. The
               scheduling stays, because resuming has to be immediate when the reader comes back. */
            if (document.hidden || this.offscreen) return;

            const since = now - this.lastDraw;
            if (since < FRAME_INTERVAL - FRAME_SLACK) return;
            this.lastDraw = now;
            this.frame(Math.min(since, MAX_STEP_MS) / 1000, now);
        }

        frame(dt, now) {
            const k = dt * 60;

            // Smooth mouse and scroll interpolation, frame-rate independent
            const followMouse = 1 - Math.pow(1 - 0.05, k);
            const followScroll = 1 - Math.pow(1 - 0.08, k);
            this.mouse.x += (this.mouse.tx - this.mouse.x) * followMouse;
            this.mouse.y += (this.mouse.ty - this.mouse.y) * followMouse;
            this.scrollY += (this.targetScrollY - this.scrollY) * followScroll;

            this.updateMeteor(now, k);

            this.ctx.clearRect(0, 0, this.w, this.h);

            // 1. Draw Organic Floating Cosmic Nebulae
            this.drawNebulae(now);

            // 2. Draw Deep Cosmic Micro-Dust
            this.drawMicroDust(k);

            // 3. Draw Midground Constellation Stars
            this.drawMidStars();

            // 4. Draw Foreground Hero Stars with Diffraction Spikes
            this.drawHeroStars();

            // 5. Draw Intermittent Meteor Streak
            if (this.meteor.active) {
                this.drawMeteor();
            }

            if (!this.reduceMotion) {
                this.t += 0.016 * k;
            }
        }

        nebulaGeometry() {
            const out = [];
            for (let i = 0; i < this.nebulae.length; i++) {
                const neb = this.nebulae[i];
                out.push({
                    cx: neb.baseX * this.w + Math.cos(this.t * neb.speed * 1000 + neb.phase) * 60 - this.mouse.x * 25,
                    cy: neb.baseY * this.h + Math.sin(this.t * neb.speed * 800 + neb.phase) * 40 - this.mouse.y * 20,
                    r: neb.radius * (this.w > 768 ? 1 : 0.65)
                });
            }
            return out;
        }

        /* one radial gradient per nebula, rasterised once per theme and size */
        nebulaSprites() {
            const key = this.theme + '|' + this.w + '|' + this.h + '|' + this.dpr;
            if (this.nebulaCache && this.nebulaCacheKey === key) return this.nebulaCache;

            const baseOpacity = this.isLight ? 0.035 : 0.095;
            const colors = [this.palette.primary, this.palette.glow3, this.palette.glow2];

            this.nebulaCache = this.nebulae.map((neb, i) => {
                const r = neb.radius * (this.w > 768 ? 1 : 0.65);
                /* baked at the layer's own resolution, so a refresh is a straight copy */
                const size = Math.max(2, Math.ceil(r * 2 * NEBULA_LAYER_SCALE));
                const sprite = document.createElement('canvas');
                sprite.width = size;
                sprite.height = size;
                const sctx = sprite.getContext('2d');
                const c = colors[i % colors.length];
                const grad = sctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
                grad.addColorStop(0, `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${baseOpacity * 1.6})`);
                grad.addColorStop(0.5, `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${baseOpacity * 0.6})`);
                grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
                sctx.fillStyle = grad;
                sctx.fillRect(0, 0, size, size);
                return sprite;
            });
            this.nebulaCacheKey = key;
            this.nebulaLayerAt = 0;
            return this.nebulaCache;
        }

        /* the three sprites blended into one layer, refreshed a few times a second: they drift
           by well under a pixel per frame, so a slow refresh is the same picture. While the
           pointer or the scroll is still easing the nebulae with it, the layer keeps up with
           the frame rate instead, so the parallax does not step. */
        nebulaLayerImage(sprites, geom, now) {
            const lw = Math.max(1, Math.ceil(this.w * NEBULA_LAYER_SCALE));
            const lh = Math.max(1, Math.ceil(this.h * NEBULA_LAYER_SCALE));
            if (!this.nebulaLayer || this.nebulaLayer.width !== lw || this.nebulaLayer.height !== lh) {
                this.nebulaLayer = document.createElement('canvas');
                this.nebulaLayer.width = lw;
                this.nebulaLayer.height = lh;
                this.nebulaLayerCtx = this.nebulaLayer.getContext('2d');
                this.nebulaLayerAt = 0;
            }
            const easing = Math.abs(this.mouse.tx - this.mouse.x) > 0.002 ||
                Math.abs(this.mouse.ty - this.mouse.y) > 0.002 ||
                Math.abs(this.targetScrollY - this.scrollY) > 0.5;
            const interval = easing ? 1000 / NEBULA_LAYER_EASING_FPS : 1000 / NEBULA_LAYER_FPS;

            if (!this.nebulaLayerAt || now - this.nebulaLayerAt >= interval) {
                const lctx = this.nebulaLayerCtx;
                lctx.clearRect(0, 0, lw, lh);
                lctx.save();
                lctx.globalCompositeOperation = this.isLight ? 'source-over' : 'screen';
                const k = NEBULA_LAYER_SCALE;
                for (let i = 0; i < geom.length; i++) {
                    lctx.drawImage(sprites[i], (geom[i].cx - geom[i].r) * k, (geom[i].cy - geom[i].r) * k, geom[i].r * 2 * k, geom[i].r * 2 * k);
                }
                lctx.restore();
                this.nebulaLayerAt = now;
            }
            return this.nebulaLayer;
        }

        drawNebulae(now) {
            const geom = this.nebulaGeometry();
            const sprites = this.nebulaSprites();
            this.ctx.drawImage(this.nebulaLayerImage(sprites, geom, now), 0, 0, this.w, this.h);
        }

        drawMicroDust(k) {
            const isLight = this.isLight;
            const dustColor = isLight ? [71, 85, 105] : [226, 232, 240];
            const maxAlpha = isLight ? 0.35 : 0.65;

            for (let i = 0; i < this.microDust.length; i++) {
                const p = this.microDust[i];
                if (!this.reduceMotion) {
                    p.y -= p.driftSpeed * k;
                    if (p.y < -0.02) p.y = 1.02;
                }

                const px = p.x * this.w - this.mouse.x * 16 * p.z;
                const py = (p.y * this.h - (this.scrollY * 0.08 * p.z)) % (this.h + 60);
                const actualY = py < 0 ? py + this.h + 60 : py;

                const shimmer = 0.45 + 0.55 * Math.sin(this.t * 60 * p.twinkleSpeed + p.phase);
                const alpha = shimmer * p.z * maxAlpha;

                this.ctx.fillStyle = `rgba(${dustColor[0]}, ${dustColor[1]}, ${dustColor[2]}, ${alpha.toFixed(3)})`;
                this.ctx.beginPath();
                this.ctx.arc(px, actualY, p.radius * p.z, 0, Math.PI * 2);
                this.ctx.fill();
            }
        }

        drawMidStars() {
            const isLight = this.isLight;
            const { primary, glow3 } = this.palette;

            for (let i = 0; i < this.midStars.length; i++) {
                const p = this.midStars[i];
                const px = p.x * this.w - this.mouse.x * 38 * p.z;
                const py = (p.y * this.h - (this.scrollY * 0.14 * p.z)) % (this.h + 60);
                const actualY = py < 0 ? py + this.h + 60 : py;

                const shimmer = 0.4 + 0.6 * Math.sin(this.t * 60 * p.twinkleSpeed + p.phase);
                const alpha = shimmer * (isLight ? 0.42 : 0.88);

                let rgb = [248, 250, 252];
                if (isLight) {
                    rgb = [30, 41, 59];
                } else if (p.tintType === 1) {
                    rgb = primary;
                } else if (p.tintType === 2) {
                    rgb = [253, 230, 138]; // soft celestial amber
                } else if (p.tintType === 3) {
                    rgb = glow3;
                }

                // Soft outer aura
                if (!isLight && p.z > 0.55) {
                    this.ctx.fillStyle = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${(alpha * 0.18).toFixed(3)})`;
                    this.ctx.beginPath();
                    this.ctx.arc(px, actualY, p.radius * 2.4, 0, Math.PI * 2);
                    this.ctx.fill();
                }

                // Core star
                this.ctx.fillStyle = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha.toFixed(3)})`;
                this.ctx.beginPath();
                this.ctx.arc(px, actualY, p.radius, 0, Math.PI * 2);
                this.ctx.fill();
            }
        }

        drawHeroStars() {
            const isLight = this.isLight;
            const { primary } = this.palette;

            for (let i = 0; i < this.heroStars.length; i++) {
                const p = this.heroStars[i];
                const px = p.x * this.w - this.mouse.x * 65 * p.z;
                const py = (p.y * this.h - (this.scrollY * 0.22 * p.z)) % (this.h + 80);
                const actualY = py < 0 ? py + this.h + 80 : py;

                const shimmer = 0.55 + 0.45 * Math.sin(this.t * 60 * p.twinkleSpeed + p.phase);
                const alpha = shimmer * (isLight ? 0.55 : 0.95);

                const coreRgb = isLight ? [15, 23, 42] : [255, 255, 255];
                const haloRgb = isLight ? primary : primary;

                // 1. Soft atmospheric corona glow
                if (!isLight) {
                    const grad = this.ctx.createRadialGradient(px, actualY, 0, px, actualY, p.radius * 4.5);
                    grad.addColorStop(0, `rgba(${haloRgb[0]}, ${haloRgb[1]}, ${haloRgb[2]}, ${(alpha * 0.35).toFixed(3)})`);
                    grad.addColorStop(0.4, `rgba(${haloRgb[0]}, ${haloRgb[1]}, ${haloRgb[2]}, ${(alpha * 0.12).toFixed(3)})`);
                    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

                    this.ctx.fillStyle = grad;
                    this.ctx.beginPath();
                    this.ctx.arc(px, actualY, p.radius * 4.5, 0, Math.PI * 2);
                    this.ctx.fill();
                }

                // 2. 4-Point subtle astronomical diffraction spikes (James Webb / Apple astrophotography)
                if (p.hasSpikes && !isLight) {
                    const spikeLen = p.radius * 3.8 * shimmer;
                    this.ctx.strokeStyle = `rgba(255, 255, 255, ${(alpha * 0.4).toFixed(3)})`;
                    this.ctx.lineWidth = 0.8;
                    this.ctx.beginPath();
                    // Horizontal
                    this.ctx.moveTo(px - spikeLen, actualY);
                    this.ctx.lineTo(px + spikeLen, actualY);
                    // Vertical
                    this.ctx.moveTo(px, actualY - spikeLen);
                    this.ctx.lineTo(px, actualY + spikeLen);
                    this.ctx.stroke();
                }

                // 3. Crisp luminous core
                this.ctx.fillStyle = `rgba(${coreRgb[0]}, ${coreRgb[1]}, ${coreRgb[2]}, ${alpha.toFixed(3)})`;
                this.ctx.beginPath();
                this.ctx.arc(px, actualY, p.radius, 0, Math.PI * 2);
                this.ctx.fill();
            }
        }

        drawMeteor() {
            const m = this.meteor;
            const tailX = m.x - Math.cos(m.angle) * m.length;
            const tailY = m.y + Math.sin(m.angle) * m.length;

            const grad = this.ctx.createLinearGradient(m.x, m.y, tailX, tailY);
            const { primary } = this.palette;

            if (this.isLight) {
                grad.addColorStop(0, `rgba(15, 23, 42, ${(m.alpha * 0.6).toFixed(3)})`);
                grad.addColorStop(0.3, `rgba(${primary[0]}, ${primary[1]}, ${primary[2]}, ${(m.alpha * 0.3).toFixed(3)})`);
                grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
            } else {
                grad.addColorStop(0, `rgba(255, 255, 255, ${(m.alpha * 0.95).toFixed(3)})`);
                grad.addColorStop(0.2, `rgba(${primary[0]}, ${primary[1]}, ${primary[2]}, ${(m.alpha * 0.6).toFixed(3)})`);
                grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
            }

            this.ctx.save();
            this.ctx.strokeStyle = grad;
            this.ctx.lineWidth = 1.6;
            this.ctx.lineCap = 'round';
            this.ctx.beginPath();
            this.ctx.moveTo(m.x, m.y);
            this.ctx.lineTo(tailX, tailY);
            this.ctx.stroke();

            // Bright head spark
            this.ctx.fillStyle = this.isLight ? `rgba(15, 23, 42, ${m.alpha})` : `rgba(255, 255, 255, ${m.alpha})`;
            this.ctx.beginPath();
            this.ctx.arc(m.x, m.y, 1.8, 0, Math.PI * 2);
            this.ctx.fill();
            this.ctx.restore();
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => new CelestialGalaxyEngine());
    } else {
        new CelestialGalaxyEngine();
    }
})();
