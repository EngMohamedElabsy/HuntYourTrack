/**
 * HuntYourTrack — Storytelling Motion Controller & Brand Hover Helper
 * Drives the 4-scene Lost Student -> Arrow -> Bullseye -> Career Ready animation at 60fps.
 */
(function (window) {
    'use strict';

    const SCENE_CAPTIONS = {
        1: '1. Study & Plan: Learning the rules and mapping your career track at your desk.',
        2: '2. Aim & Try: Drawing the bow with both hands and adjusting to the moving target.',
        3: '3. Bullseye Hit: Locking onto the target with confidence and celebration!',
        4: '4. Career Ready: Stepping through the JOBS door as a prepared professional.'
    };

    const THOUGHT_TEXT = {
        1: 'Learn the rules',
        2: 'Aim & adjust...',
        3: 'Bullseye! Hit!',
        4: 'Career ready!'
    };

    let currentScene = 1;
    let loopTimer = null;
    let isPaused = false;
    let soundEnabled = false;
    let audioCtx = null;
    let sceneTimeouts = [];

    function clearSceneTimeouts() {
        sceneTimeouts.forEach(t => clearTimeout(t));
        sceneTimeouts = [];
    }

    function syncArrowHits(sceneNum) {
        clearSceneTimeouts();
        const stuck1 = document.getElementById('story-target-stuck-1');
        const stuck2 = document.getElementById('story-target-stuck-2');
        const bullseye = document.getElementById('story-target-bullseye-arrow');
        const guideArrow = document.getElementById('story-guide-arrow');

        if (!stuck1 || !stuck2 || !bullseye) return;

        if (sceneNum === 1) {
            // Scene 1: Completely clean target with ZERO stuck arrows
            stuck1.style.opacity = '0';
            stuck2.style.opacity = '0';
            bullseye.style.opacity = '0';
            if (guideArrow) guideArrow.style.opacity = '0';
        } else if (sceneNum === 2) {
            // Scene 2: Starts with zero arrows on target; arrows only appear upon flight impact
            stuck1.style.opacity = '0';
            stuck2.style.opacity = '0';
            bullseye.style.opacity = '0';
            if (guideArrow) guideArrow.style.opacity = '1';

            // Shot 1 flies and embeds on outer ring at ~780ms
            sceneTimeouts.push(setTimeout(() => {
                stuck1.style.opacity = '1';
                playTone(330, 0.08, 'triangle');
            }, 780));

            // Shot 2 flies and embeds on lower ring at ~1900ms
            sceneTimeouts.push(setTimeout(() => {
                stuck2.style.opacity = '1';
                playTone(280, 0.08, 'triangle');
            }, 1900));
        } else if (sceneNum === 3) {
            // Scene 3: Previous attempts remain; bullseye arrow is HIDDEN until flying arrow embeds!
            stuck1.style.opacity = '1';
            stuck2.style.opacity = '1';
            bullseye.style.opacity = '0';
            if (guideArrow) guideArrow.style.opacity = '1';

            // Arrow flies from bow and embeds in dead-center bullseye at 480ms
            sceneTimeouts.push(setTimeout(() => {
                bullseye.style.opacity = '1';
                if (guideArrow) guideArrow.style.opacity = '0';
                playTone(587.33, 0.15, 'sine');
                setTimeout(() => playTone(880, 0.25, 'sine'), 130);
            }, 480));
        } else if (sceneNum === 4) {
            // Scene 4: All arrows stay embedded, JOBS door opens
            stuck1.style.opacity = '1';
            stuck2.style.opacity = '1';
            bullseye.style.opacity = '1';
            if (guideArrow) guideArrow.style.opacity = '0';
        }
    }

    function playTone(freq, duration, type) {
        if (!soundEnabled) return;
        try {
            const Ctx = window.AudioContext || window.webkitAudioContext;
            if (!Ctx) return;
            if (!audioCtx) audioCtx = new Ctx();
            const osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();
            osc.type = type || 'sine';
            osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
            gain.gain.setValueAtTime(0.06, audioCtx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
            osc.connect(gain);
            gain.connect(audioCtx.destination);
            osc.start();
            osc.stop(audioCtx.currentTime + duration);
        } catch (e) {}
    }

    function toggleStorySound() {
        soundEnabled = !soundEnabled;
        const btn = document.getElementById('story-sound-toggle');
        if (btn) btn.textContent = soundEnabled ? 'Sound: On' : 'Sound: Off';
        if (soundEnabled) playTone(523.25, 0.14, 'triangle');
    }
    window.toggleStorySound = toggleStorySound;

    function setStoryScene(sceneNum, manual) {
        const stage = document.getElementById('story-stage');
        if (!stage) return;

        currentScene = sceneNum;
        stage.setAttribute('data-scene', String(sceneNum));
        syncArrowHits(sceneNum);

        document.querySelectorAll('.story-scene-pill').forEach(btn => {
            btn.classList.toggle('active', Number(btn.dataset.scene) === sceneNum);
        });

        const caption = document.getElementById('story-caption-text');
        if (caption && SCENE_CAPTIONS[sceneNum]) {
            caption.textContent = SCENE_CAPTIONS[sceneNum];
        }

        const thought = document.getElementById('story-thought-text');
        if (thought && THOUGHT_TEXT[sceneNum]) {
            thought.textContent = THOUGHT_TEXT[sceneNum];
        }

        if (sceneNum === 2) playTone(220, 0.12, 'triangle');
        if (sceneNum === 3) {
            playTone(587.33, 0.15, 'sine');
            setTimeout(() => playTone(880, 0.25, 'sine'), 140);
        }

        if (manual) {
            isPaused = true;
            if (loopTimer) clearInterval(loopTimer);
            const toggleBtn = document.getElementById('story-play-toggle');
            if (toggleBtn) toggleBtn.textContent = 'Play Loop';
        }
    }
    window.setStoryScene = setStoryScene;

    function toggleStoryLoop() {
        const toggleBtn = document.getElementById('story-play-toggle');
        if (isPaused) {
            isPaused = false;
            if (toggleBtn) toggleBtn.textContent = 'Pause';
            startLoop();
        } else {
            isPaused = true;
            if (loopTimer) clearInterval(loopTimer);
            if (toggleBtn) toggleBtn.textContent = 'Play Loop';
        }
    }
    window.toggleStoryLoop = toggleStoryLoop;

    function startLoop() {
        if (loopTimer) clearInterval(loopTimer);
        loopTimer = setInterval(() => {
            if (isPaused) return;
            const next = currentScene >= 4 ? 1 : currentScene + 1;
            setStoryScene(next, false);
        }, 2500);
    }

    document.addEventListener('DOMContentLoaded', () => {
        if (document.getElementById('story-stage')) {
            setStoryScene(1, false);
            startLoop();
        }

        // A touch on the logo reveals the brand name first and navigates second. The first tap
        // opens the wordmark and cancels the navigation the tap would otherwise start, the second
        // tap goes home. A pointer that can hover already sees the name on hover, so a mouse click
        // is left alone and navigates straight away. The reveal is transient: it closes itself
        // after a couple of seconds, and a tap anywhere else closes it too.
        document.querySelectorAll('.brand-wrapper').forEach(brand => {
            brand.addEventListener('pointerdown', (e) => {
                brand._lastPointer = e.pointerType || '';
            }, { passive: true });
            brand.addEventListener('click', (e) => {
                const pt = brand._lastPointer || '';
                const touch = pt === 'touch'
                    || (pt === '' && window.matchMedia && window.matchMedia('(hover: none)').matches);
                if (!touch) return;                       // mouse: the logo is a plain link
                if (brand.classList.contains('is-expanded')) return; // second tap: go home
                e.preventDefault();                       // first tap: open, do not navigate
                e.stopPropagation();
                brand.classList.add('is-expanded');
                clearTimeout(brand._expandTimer);
                brand._expandTimer = setTimeout(() => brand.classList.remove('is-expanded'), 2600);
            });
        });
        document.addEventListener('click', (e) => {
            document.querySelectorAll('.brand-wrapper.is-expanded').forEach(brand => {
                if (!brand.contains(e.target)) {
                    brand.classList.remove('is-expanded');
                    clearTimeout(brand._expandTimer);
                }
            });
        }, true);
    });
})(window);
