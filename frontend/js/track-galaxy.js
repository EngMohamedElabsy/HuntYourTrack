/**
 * HuntYourTrack — Obsidian-Style Interactive Neural Track Galaxy
 * Zoomable & pannable HTML5 Canvas with Semantic Zoom (LOD):
 *   - Default zoom: Master Disciplines (16 faculties from tracks-hierarchy.json)
 *   - Zoomed in / Clicked node: Expands Sub-Tracks & Multi-Layer Progression (Layers 1..4)
 * Exposes window.hytHunter for full backward compatibility with landing controls & E2E audits.
 */
(function (window, document) {
    'use strict';

    const CORE_TRACK_NODES = [
        {
            id: 'cs-ai', label: 'AI & Deep Learning', faculty: 'computing', weeksEn: '12 Weeks',
            skills: ['Python', 'PyTorch', 'Transformers', 'FastAPI', 'Vector DBs'],
            milestonesEn: ['Layer 1: Python -> OOP -> Data Structures', 'Layer 2: Classical ML & Math', 'Layer 3: Deep Learning & NLP', 'Layer 4: LLMs & Production AI'],
            color: '#0ea5e9'
        },
        {
            id: 'cs-cloud', label: 'Full-Stack Cloud & DevOps', faculty: 'computing', weeksEn: '14 Weeks',
            skills: ['TypeScript', 'Node.js', 'Docker', 'Kubernetes', 'Terraform'],
            milestonesEn: ['Layer 1: HTML/CSS/JS & Git', 'Layer 2: React & Node.js APIs', 'Layer 3: Docker & CI/CD', 'Layer 4: Kubernetes & Cloud Architecture'],
            color: '#06b6d4'
        },
        {
            id: 'cs-sec', label: 'Cybersecurity & SOC', faculty: 'computing', weeksEn: '10 Weeks',
            skills: ['CCNA', 'Linux', 'SIEM', 'PenTesting', 'Zero Trust'],
            milestonesEn: ['Layer 1: Networking & Linux', 'Layer 2: CCNA & Firewalls', 'Layer 3: SOC & Threat Hunting', 'Layer 4: Red/Blue Team Ops'],
            color: '#10b981'
        },
        {
            id: 'eng-mecha', label: 'Mechatronics & Robotics', faculty: 'engineering', weeksEn: '16 Weeks',
            skills: ['Embedded C', 'ROS2', 'SolidWorks', 'Control', 'PLC'],
            milestonesEn: ['Layer 1: Circuits & CAD', 'Layer 2: Microcontrollers & C', 'Layer 3: Control Systems & ROS2', 'Layer 4: Autonomous Robotics'],
            color: '#f59e0b'
        },
        {
            id: 'bus-fintech', label: 'FinTech & Analytics', faculty: 'business', weeksEn: '10 Weeks',
            skills: ['Financial Modeling', 'Python', 'SQL', 'Power BI', 'Open Banking'],
            milestonesEn: ['Layer 1: Accounting & Excel', 'Layer 2: SQL & Power BI', 'Layer 3: Financial Modeling', 'Layer 4: FinTech APIs & Risk'],
            color: '#38bdf8'
        },
        {
            id: 'sci-bio', label: 'Bioinformatics & Biotech', faculty: 'science', weeksEn: '12 Weeks',
            skills: ['Python', 'Genomics', 'R', 'PCR', 'Biostatistics'],
            milestonesEn: ['Layer 1: Molecular Biology & Python', 'Layer 2: Biostatistics & R', 'Layer 3: Genomic Pipelines', 'Layer 4: Computational Drug Discovery'],
            color: '#14b8a6'
        },
        {
            id: 'law-cyber', label: 'Cyber Law & IP', faculty: 'law', weeksEn: '8 Weeks',
            skills: ['GDPR', 'IP Law', 'Arbitration', 'Tech Compliance', 'Smart Contracts'],
            milestonesEn: ['Layer 1: Commercial & Civil Law', 'Layer 2: IP & Data Privacy', 'Layer 3: Cyber Law & Compliance', 'Layer 4: International Arbitration'],
            color: '#6366f1'
        }
    ];

    const DEFAULT_DISCIPLINES = [
        { id: 'computer-science-it', name: 'Computer Science & IT', faculty: 'computing', color: '#0ea5e9', trackCount: 435, subTracks: [
            { id: 'ai-ml', name: 'Artificial Intelligence & ML', layers: ['Layer 1: Python -> OOP -> Data Structures -> Algorithms', 'Layer 2: Machine Learning -> Deep Learning', 'Layer 3: AI & LLMs -> RAG & Agents'] },
            { id: 'web-api', name: 'Web & API Engineering', layers: ['Layer 1: HTML/CSS/JS -> Git', 'Layer 2: React / Node.js -> REST & GraphQL', 'Layer 3: Full-Stack Cloud & Microservices'] },
            { id: 'cloud-net', name: 'Cloud, DevOps & CCNA', layers: ['Layer 1: Linux & Networking Basics', 'Layer 2: Cisco CCNA -> Docker', 'Layer 3: Kubernetes -> Terraform -> SRE'] },
            { id: 'cybersec', name: 'Cybersecurity & SOC', layers: ['Layer 1: Security+ & OS Internals', 'Layer 2: SOC Analysis -> SIEM', 'Layer 3: PenTesting & Zero Trust'] }
        ]},
        { id: 'engineering', name: 'Engineering', faculty: 'engineering', color: '#f59e0b', trackCount: 314, subTracks: [
            { id: 'civil', name: 'Civil & BIM (Revit/ETABS)', layers: ['Layer 1: AutoCAD & Mechanics', 'Layer 2: Structural Analysis (ETABS/SAP2000)', 'Layer 3: BIM Coordination & Project Controls'] },
            { id: 'mechanical', name: 'Mechanical & SolidWorks', layers: ['Layer 1: Thermodynamics & CAD', 'Layer 2: SolidWorks & FEA', 'Layer 3: CFD & Additive Manufacturing'] },
            { id: 'electrical', name: 'Electrical & Renewable Energy', layers: ['Layer 1: Circuit Analysis', 'Layer 2: Power Systems & PLC', 'Layer 3: Smart Grids & Solar PV'] }
        ]},
        { id: 'commerce-business-finance', name: 'Commerce, Business & Finance', faculty: 'business', color: '#38bdf8', trackCount: 292, subTracks: [
            { id: 'fintech', name: 'Finance, CFA & FinTech', layers: ['Layer 1: Financial Accounting', 'Layer 2: Financial Modeling & Valuation', 'Layer 3: FinTech & Quantitative Risk'] },
            { id: 'marketing', name: 'Digital Marketing & Growth', layers: ['Layer 1: SEO & Content Strategy', 'Layer 2: Performance Ads & Analytics', 'Layer 3: Marketing Automation'] }
        ]},
        { id: 'medicine-health-sciences', name: 'Medicine & Health Sciences', faculty: 'science', color: '#10b981', trackCount: 193, subTracks: [
            { id: 'clinical', name: 'Clinical & Health Informatics', layers: ['Layer 1: Anatomy & Evidence-Based Medicine', 'Layer 2: Biostatistics & EMR', 'Layer 3: Digital Health & AI Diagnostics'] }
        ]},
        { id: 'natural-sciences-mathematics', name: 'Natural Sciences & Math', faculty: 'science', color: '#14b8a6', trackCount: 104, subTracks: [
            { id: 'bioinfo', name: 'Bioinformatics & Data', layers: ['Layer 1: Python & Linear Algebra', 'Layer 2: Genomics & Statistics', 'Layer 3: Computational Biology'] }
        ]},
        { id: 'law-politics-social-sciences', name: 'Law, Politics & Social Sciences', faculty: 'law', color: '#1d4ed8', trackCount: 133, subTracks: [
            { id: 'cyberlaw', name: 'Corporate & Cyber Law', layers: ['Layer 1: Contract Drafting', 'Layer 2: IP & Data Protection Law', 'Layer 3: International Arbitration'] }
        ]},
        { id: 'agriculture-environment', name: 'Agriculture & Environment', faculty: 'science', color: '#22c55e', trackCount: 169, subTracks: [
            { id: 'agritech', name: 'Precision AgriTech & IoT', layers: ['Layer 1: Soil & Crop Science', 'Layer 2: Drone Mapping & GIS', 'Layer 3: Smart Farming & Sustainability'] }
        ]},
        { id: 'arts-design-media', name: 'Arts, Design & Media', faculty: 'business', color: '#0d9488', trackCount: 156, subTracks: [
            { id: 'uiux', name: 'UI/UX & Product Design', layers: ['Layer 1: Design Fundamentals & Figma', 'Layer 2: Design Systems & UX Research', 'Layer 3: Motion & Spatial Design'] }
        ]}
    ];

    class ObsidianTrackGalaxy {
        constructor(canvasId) {
            this.canvas = document.getElementById(canvasId);
            if (!this.canvas) return;
            this.ctx = this.canvas.getContext('2d');
            this.dpr = Math.min(window.devicePixelRatio || 1, 2);
            this.width = 0;
            this.height = 0;
            this.time = 0;
            this.zoom = 1;
            this.targetZoom = 1;
            this.panX = 0;
            this.panY = 0;
            this.targetPanX = 0;
            this.targetPanY = 0;
            this.isPanning = false;
            this.dragMoved = false;
            this.lastPointer = { x: 0, y: 0 };
            this.hoverId = null;
            this.expandedId = null;
            this.focusedSubTrackId = null;
            this.activeFaculty = 'all';
            this.searchQuery = '';
            this.nodes = CORE_TRACK_NODES;
            this.disciplines = DEFAULT_DISCIPLINES.map((d, i, arr) => {
                const angle = (i / arr.length) * Math.PI * 2 - Math.PI / 2;
                return {
                    ...d,
                    x: Math.cos(angle) * 255,
                    y: Math.sin(angle) * 155,
                    r: 18
                };
            });
            this.renderedNodes = [];

            this.syncTheme();
            this.resize();
            this.bindEvents();
            this.loadHierarchy();
            this.loop();
            this.initTypewriter();
            window.hytHunter = this;
        }

        syncTheme() {
            const t = document.documentElement.getAttribute('data-theme') || 'light';
            this.theme = t;
            this.isDark = !['light', 'daylight'].includes(t);
        }

        async loadHierarchy() {
            try {
                const prefix = window.location.pathname.includes('/pages/') ? '../' : '';
                const res = await fetch(`${prefix}data/tracks-hierarchy.json`);
                if (!res.ok) return;
                const data = await res.json();
                if (data && Array.isArray(data.disciplines) && data.disciplines.length > 0) {
                    const palette = ['#0ea5e9', '#f59e0b', '#38bdf8', '#10b981', '#14b8a6', '#1d4ed8', '#22c55e', '#0d9488'];
                    const top = data.disciplines.slice(0, 12);
                    this.disciplines = top.map((d, i) => {
                        const existing = DEFAULT_DISCIPLINES.find(x => x.id === d.id || x.name === d.name);
                        const angle = (i / top.length) * Math.PI * 2 - Math.PI / 2;
                        const rx = i % 2 === 0 ? 265 : 195;
                        const ry = i % 2 === 0 ? 160 : 110;
                        return {
                            id: d.id,
                            name: d.name,
                            faculty: existing ? existing.faculty : 'computing',
                            color: existing ? existing.color : palette[i % palette.length],
                            trackCount: d.trackCount || 50,
                            subTracks: existing ? existing.subTracks : (d.subTracks || []).slice(0, 4).map(st => ({
                                id: st.id,
                                name: st.name,
                                layers: (st.sampleTracks || []).slice(0, 3).map((t, idx) => `Layer ${idx + 1}: ${t.title}`)
                            })),
                            x: Math.cos(angle) * rx,
                            y: Math.sin(angle) * ry,
                            r: 18
                        };
                    });
                }
            } catch (e) {}
        }

        resize() {
            if (!this.canvas) return;
            const parent = this.canvas.parentElement;
            const cw = parent ? parent.clientWidth : this.canvas.getBoundingClientRect().width;
            const ch = parent ? parent.clientHeight : this.canvas.getBoundingClientRect().height;
            this.width = Math.max(280, cw || 800);
            this.height = Math.max(420, Math.min(540, ch || 480));
            this.canvas.width = this.width * this.dpr;
            this.canvas.height = this.height * this.dpr;
            this.canvas.style.width = '100%';
            this.canvas.style.height = `${this.height}px`;
            this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        }

        screenToWorld(sx, sy) {
            return {
                x: (sx - this.width / 2 - this.panX) / this.zoom,
                y: (sy - this.height / 2 - this.panY) / this.zoom
            };
        }

        bindEvents() {
            window.addEventListener('resize', () => this.resize());
            window.addEventListener('hyt:themeChanged', () => this.syncTheme());
            const observer = new MutationObserver(() => this.syncTheme());
            observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

            this.canvas.addEventListener('wheel', (e) => {
                e.preventDefault();
                const factor = e.deltaY < 0 ? 1.12 : 0.9;
                this.targetZoom = Math.max(0.65, Math.min(2.6, this.targetZoom * factor));
            }, { passive: false });

            this.canvas.addEventListener('pointerdown', (e) => {
                this.isPanning = true;
                this.dragMoved = false;
                this.lastPointer = { x: e.clientX, y: e.clientY };
            });

            window.addEventListener('pointermove', (e) => {
                const rect = this.canvas.getBoundingClientRect();
                const sx = e.clientX - rect.left;
                const sy = e.clientY - rect.top;
                if (this.isPanning) {
                    const dx = e.clientX - this.lastPointer.x;
                    const dy = e.clientY - this.lastPointer.y;
                    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) this.dragMoved = true;
                    this.panX += dx;
                    this.panY += dy;
                    this.targetPanX = this.panX;
                    this.targetPanY = this.panY;
                    this.lastPointer = { x: e.clientX, y: e.clientY };
                    return;
                }
                if (sx >= 0 && sy >= 0 && sx <= this.width && sy <= this.height) {
                    const w = this.screenToWorld(sx, sy);
                    let hit = null;
                    for (const node of this.renderedNodes) {
                        const dist = Math.hypot(w.x - node.x, w.y - node.y);
                        if (dist <= (node.r + 8)) { hit = node; break; }
                    }
                    this.hoverId = hit ? hit.id : null;
                    this.canvas.style.cursor = hit ? 'pointer' : 'grab';
                }
            });

            window.addEventListener('pointerup', (e) => {
                if (!this.isPanning) return;
                this.isPanning = false;
                if (!this.dragMoved) {
                    const rect = this.canvas.getBoundingClientRect();
                    const w = this.screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
                    const hit = this.renderedNodes.find(n => Math.hypot(w.x - n.x, w.y - n.y) <= n.r + 8);
                    if (hit) this.handleNodeClick(hit);
                }
            });
        }

        handleNodeClick(node) {
            this.selectedId = node.id;
            if (node.kind === 'discipline') {
                this.drillToDiscipline(node.id);
            } else if (node.kind === 'subtrack') {
                this.drillToSubTrack(node);
            }
        }

        drillToDiscipline(discId) {
            const disc = this.disciplines.find(d => d.id === discId);
            if (!disc) return;
            this.expandedId = disc.id;
            this.focusedSubTrackId = null;
            this.targetZoom = 1.42;
            // screen = centre + pan + world * zoom, so this puts the node under the middle
            this.targetPanX = -disc.x * this.targetZoom;
            this.targetPanY = -disc.y * this.targetZoom;
            this.renderBreadcrumb(disc, null);
            this.renderInspector(disc);
        }

        drillToSubTrack(subNode) {
            const disc = this.disciplines.find(d => d.id === subNode.parentId) || this.disciplines.find(d => d.id === this.expandedId);
            if (disc) this.expandedId = disc.id;
            this.focusedSubTrackId = subNode.id;
            this.targetZoom = 2.15;
            this.targetPanX = -subNode.x * this.targetZoom;
            this.targetPanY = -subNode.y * this.targetZoom;
            this.renderBreadcrumb(disc, subNode);
            this.renderSubTrackPanel(subNode);
        }

        renderBreadcrumb(disc, sub) {
            let bar = document.getElementById('galaxy-breadcrumb');
            if (!bar) {
                const host = this.canvas.closest('.hunter-wrapper') || this.canvas.parentElement;
                if (!host) return;
                bar = document.createElement('div');
                bar.id = 'galaxy-breadcrumb';
                bar.style.cssText = 'display:flex;align-items:center;flex-wrap:wrap;gap:0.4rem;padding:0.55rem 0.9rem;margin:0.5rem 0 0;border-radius:999px;background:var(--color-card);border:1px solid var(--color-border);font-size:0.82rem;font-weight:600;';
                host.insertBefore(bar, this.canvas.nextSibling);
            }
            if (!disc) {
                bar.style.display = 'none';
                bar.innerHTML = '';
                return;
            }
            bar.style.display = 'flex';
            bar.innerHTML = `
                <button type="button" class="btn btn-outline btn-sm" style="padding:0.2rem 0.55rem;font-size:0.78rem;" onclick="window.hytHunter && window.hytHunter.resetView()">All Disciplines</button>
                <span aria-hidden="true" style="opacity:0.5;">›</span>
                <button type="button" class="btn btn-outline btn-sm" style="padding:0.2rem 0.55rem;font-size:0.78rem;${!sub ? 'border-color:var(--color-primary);color:var(--color-primary);' : ''}" onclick="window.hytHunter && window.hytHunter.drillToDiscipline('${disc.id}')">${disc.name}</button>
                ${sub ? `<span aria-hidden="true" style="opacity:0.5;">›</span><span style="color:var(--color-primary);padding:0.2rem 0.45rem;">${sub.name}</span>` : ''}
            `;
        }

        renderInspector(disc) {
            const panel = document.getElementById('hooked-track-panel');
            if (!panel) return;
            panel.classList.add('active');
            const subs = (disc.subTracks || []).slice(0, 4);
            while (subs.length < 4) {
                subs.push({
                    id: `${disc.id}-layer-${subs.length + 1}`,
                    name: `Phase ${subs.length + 1} · Applied Mastery`,
                    layers: ['Layer 1: Core Foundations', 'Layer 2: Applied Tooling', 'Layer 3: Capstone & Production']
                });
            }
            const defaultTopics = ['Foundations & Syntax', 'Core Architecture', 'Tooling & Workflows', 'Capstone Deployment'];
            panel.innerHTML = `
                <div class="panel" style="padding:1.25rem;margin-top:1rem;border-radius:16px;">
                    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.75rem;margin-bottom:0.85rem;">
                        <div>
                            <span class="section-badge">${disc.trackCount} Tracks · Obsidian Neural Layer</span>
                            <h3 style="margin:0.35rem 0 0;font-size:1.2rem;">${disc.name}</h3>
                        </div>
                        <a href="pages/courses.html?q=${encodeURIComponent(disc.name.split('&')[0].trim())}" class="btn btn-primary btn-sm">Browse Courses →</a>
                    </div>
                    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:0.85rem;">
                        ${subs.map((st, idx) => {
                            const topics = (st.layers && st.layers.length >= 3) ? st.layers : defaultTopics.slice(0, 3);
                            return `
                                <div class="roadmap-phase-card" style="padding:0.9rem;border-radius:12px;border:1px solid var(--color-border);background:var(--color-background);">
                                    <div style="font-weight:700;font-size:0.95rem;margin-bottom:0.55rem;color:${disc.color};">Phase ${idx + 1}: ${st.name}</div>
                                    <div style="display:flex;flex-direction:column;gap:0.4rem;">
                                        ${topics.map(l => `
                                            <div class="roadmap-node-card" onclick="this.classList.toggle('completed')" style="padding:0.45rem 0.6rem;border-radius:8px;border:1px solid var(--color-border);font-size:0.8rem;cursor:pointer;">
                                                ${String(l).replace(/^Layer\s*\d+:\s*/i, '')}
                                            </div>
                                        `).join('')}
                                    </div>
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>
            `;
        }

        renderSubTrackPanel(sub) {
            const panel = document.getElementById('hooked-track-panel');
            if (!panel) return;
            panel.classList.add('active');
            panel.innerHTML = `
                <div class="panel" style="padding:1.25rem;margin-top:1rem;border-radius:16px;">
                    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.75rem;">
                        <div>
                            <span class="section-badge">Sub-Track Progression</span>
                            <h3 style="margin:0.35rem 0 0;">${sub.name}</h3>
                        </div>
                        <a href="pages/courses.html?q=${encodeURIComponent(sub.name.split('&')[0].trim())}" class="btn btn-primary btn-sm">Find Free Courses →</a>
                    </div>
                    <div style="display:flex;flex-direction:column;gap:0.4rem;margin-top:0.85rem;">
                        ${(sub.layers || []).map(l => `<div class="roadmap-node-card" onclick="this.classList.toggle('completed')" style="padding:0.55rem 0.8rem;border-radius:10px;border:1px solid var(--color-border);font-size:0.86rem;cursor:pointer;">${l}</div>`).join('')}
                    </div>
                </div>
            `;
        }

        zoomIn() { this.targetZoom = Math.min(2.6, this.targetZoom * 1.25); }
        zoomOut() { this.targetZoom = Math.max(0.65, this.targetZoom * 0.8); }
        resetView() {
            this.targetZoom = 1;
            this.panX = 0;
            this.panY = 0;
            this.targetPanX = 0;
            this.targetPanY = 0;
            this.expandedId = null;
            this.focusedSubTrackId = null;
            this.renderBreadcrumb(null, null);
        }

        filterFaculty(faculty) {
            this.activeFaculty = faculty || 'all';
            if (faculty !== 'all') {
                const match = this.disciplines.find(d => d.faculty === faculty);
                if (match) { this.expandedId = match.id; this.renderInspector(match); }
            } else {
                this.expandedId = null;
            }
        }

        searchTrack(query) {
            this.searchQuery = String(query || '').trim().toLowerCase();
            const matches = this.searchQuery
                ? this.nodes.filter(n =>
                    n.label.toLowerCase().includes(this.searchQuery) ||
                    n.faculty.toLowerCase().includes(this.searchQuery) ||
                    (n.skills || []).some(s => s.toLowerCase().includes(this.searchQuery))
                )
                : [];
            if (typeof window.updateHunterAutocomplete === 'function') {
                window.updateHunterAutocomplete(query, matches);
            }
            if (this.searchQuery) {
                const hit = this.disciplines.find(d => d.name.toLowerCase().includes(this.searchQuery));
                if (hit) { this.expandedId = hit.id; this.renderInspector(hit); }
            }
        }

        focusTrack(trackId) {
            const core = CORE_TRACK_NODES.find(n => n.id === trackId);
            const disc = this.disciplines.find(d => (core && d.faculty === core.faculty) || d.id === trackId) || this.disciplines[0];
            if (disc) {
                this.expandedId = disc.id;
                this.targetZoom = 1.45;
                this.renderInspector(disc);
            }
        }

        shuffleTrack() {
            const pick = this.disciplines[Math.floor(Math.random() * this.disciplines.length)];
            if (pick) {
                this.expandedId = pick.id;
                this.targetZoom = 1.4;
                this.renderInspector(pick);
            }
        }

        loop() {
            this.time += 0.016;
            this.zoom += (this.targetZoom - this.zoom) * 0.14;
            if (!this.isPanning) {
                this.panX += (this.targetPanX - this.panX) * 0.14;
                this.panY += (this.targetPanY - this.panY) * 0.14;
            }
            this.draw();
            requestAnimationFrame(() => this.loop());
        }

        drawNonOverlappingLabel(ctx, text, x, y, font, color, placedRects) {
            ctx.font = font;
            const metrics = ctx.measureText(text);
            const w = metrics.width + 10;
            const h = 15;
            let cy = y;
            for (let attempt = 0; attempt < 4; attempt++) {
                const rect = { x1: x - w / 2, y1: cy - h + 3, x2: x + w / 2, y2: cy + 3 };
                const collides = placedRects.some(r => !(rect.x2 < r.x1 || rect.x1 > r.x2 || rect.y2 < r.y1 || rect.y1 > r.y2));
                if (!collides) {
                    placedRects.push(rect);
                    ctx.fillStyle = color;
                    ctx.textAlign = 'center';
                    ctx.fillText(text, x, cy);
                    return true;
                }
                cy += 15;
            }
            return false;
        }

        draw() {
            const ctx = this.ctx;
            if (!ctx) return;
            ctx.clearRect(0, 0, this.width, this.height);

            // Subtle Obsidian dot-grid background
            ctx.fillStyle = this.isDark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.08)';
            const step = 28;
            for (let gx = (this.panX % step); gx < this.width; gx += step) {
                for (let gy = (this.panY % step); gy < this.height; gy += step) {
                    ctx.fillRect(gx, gy, 1.5, 1.5);
                }
            }

            ctx.save();
            ctx.translate(this.width / 2 + this.panX, this.height / 2 + this.panY);
            ctx.scale(this.zoom, this.zoom);

            const hasFocused = Boolean(this.expandedId);
            const showSubTracks = this.zoom >= 1.35 || hasFocused;
            const showSubSubTracks = this.zoom >= 2.05 || Boolean(this.focusedSubTrackId);
            const rendered = [];
            const placedLabels = [];

            // Draw clean outer neural ring edges ONLY when no single discipline is focused
            if (!hasFocused) {
                for (let i = 0; i < this.disciplines.length; i++) {
                    const a = this.disciplines[i];
                    const b = this.disciplines[(i + 1) % this.disciplines.length];
                    ctx.beginPath();
                    ctx.moveTo(a.x, a.y);
                    ctx.lineTo(b.x, b.y);
                    ctx.strokeStyle = this.isDark ? 'rgba(56, 189, 248, 0.18)' : 'rgba(14, 165, 233, 0.22)';
                    ctx.lineWidth = 1.0 / this.zoom;
                    ctx.stroke();
                }
            }

            // Draw Master Discipline nodes + radial Sub-Tracks + Sub-Sub-Tracks with collision avoidance
            for (const d of this.disciplines) {
                const isExpanded = this.expandedId === d.id || (!hasFocused && this.zoom >= 1.4 && (this.activeFaculty === 'all' || d.faculty === this.activeFaculty));
                const dimmed = (hasFocused && this.expandedId !== d.id) ||
                    (this.activeFaculty !== 'all' && d.faculty !== this.activeFaculty) ||
                    (this.searchQuery && !d.name.toLowerCase().includes(this.searchQuery));
                const alpha = dimmed ? (hasFocused ? 0.1 : 0.22) : 1;

                ctx.save();
                ctx.globalAlpha = alpha;

                if (showSubTracks && isExpanded && Array.isArray(d.subTracks)) {
                    const count = d.subTracks.length;
                    d.subTracks.forEach((st, idx) => {
                        const ang = (idx / Math.max(1, count)) * Math.PI * 2 - Math.PI / 2;
                        const orbitR = hasFocused ? 132 : 95;
                        const sx = d.x + Math.cos(ang) * orbitR;
                        const sy = d.y + Math.sin(ang) * (orbitR * 0.85);
                        const subDimmed = this.focusedSubTrackId && this.focusedSubTrackId !== st.id;

                        ctx.save();
                        ctx.globalAlpha = subDimmed ? 0.22 : 1;
                        ctx.beginPath();
                        ctx.moveTo(d.x, d.y);
                        ctx.lineTo(sx, sy);
                        ctx.strokeStyle = d.color;
                        ctx.lineWidth = 1.4 / this.zoom;
                        ctx.stroke();

                        // Level 3: Sub-Sub-Track skill nodes for focused subtrack or deep zoom
                        if (showSubSubTracks && (!this.focusedSubTrackId || this.focusedSubTrackId === st.id) && Array.isArray(st.layers)) {
                            st.layers.slice(0, 3).forEach((topic, tidx) => {
                                const tang = ang + (tidx - 1) * 0.58;
                                const tx = sx + Math.cos(tang) * 64;
                                const ty = sy + Math.sin(tang) * 56;
                                ctx.beginPath();
                                ctx.moveTo(sx, sy);
                                ctx.lineTo(tx, ty);
                                ctx.strokeStyle = this.isDark ? 'rgba(148,163,184,0.45)' : 'rgba(100,116,139,0.45)';
                                ctx.lineWidth = 0.9 / this.zoom;
                                ctx.stroke();

                                ctx.beginPath();
                                ctx.arc(tx, ty, 5, 0, Math.PI * 2);
                                ctx.fillStyle = d.color;
                                ctx.fill();

                                const shortTopic = String(topic).replace(/^Layer\s*\d+:\s*/i, '').split('->')[0].trim().slice(0, 20);
                                this.drawNonOverlappingLabel(
                                    ctx, shortTopic, tx, ty + 14,
                                    `500 ${Math.max(7.5, 8.5 / Math.sqrt(this.zoom))}px Inter, sans-serif`,
                                    this.isDark ? '#cbd5e1' : '#334155',
                                    placedLabels
                                );
                            });
                        }

                        // Medium Sub-Track circle (NO numbers inside)
                        ctx.beginPath();
                        ctx.arc(sx, sy, 9.5, 0, Math.PI * 2);
                        ctx.fillStyle = this.focusedSubTrackId === st.id ? d.color : (this.isDark ? '#0f172a' : '#ffffff');
                        ctx.fill();
                        ctx.strokeStyle = d.color;
                        ctx.lineWidth = 2 / this.zoom;
                        ctx.stroke();

                        this.drawNonOverlappingLabel(
                            ctx, st.name, sx, sy + 20,
                            `600 ${Math.max(8.5, 9.5 / Math.sqrt(this.zoom))}px Inter, sans-serif`,
                            this.isDark ? '#e2e8f0' : '#0f172a',
                            placedLabels
                        );

                        rendered.push({ ...st, parentId: d.id, kind: 'subtrack', x: sx, y: sy, r: 11, color: d.color });
                        ctx.restore();
                    });
                }

                // Large Master Discipline Node (Clean glowing circle — ZERO numbers inside)
                const isHover = this.hoverId === d.id;
                const nodeR = 16;
                ctx.beginPath();
                ctx.arc(d.x, d.y, isHover ? nodeR + 3 : nodeR, 0, Math.PI * 2);
                ctx.fillStyle = isExpanded ? d.color : (this.isDark ? '#131b2e' : '#ffffff');
                ctx.shadowColor = d.color;
                ctx.shadowBlur = isHover || isExpanded ? 16 : 8;
                ctx.fill();
                ctx.shadowBlur = 0;
                ctx.strokeStyle = d.color;
                ctx.lineWidth = (isHover ? 3 : 2) / this.zoom;
                ctx.stroke();

                ctx.beginPath();
                ctx.arc(d.x, d.y, 4.5, 0, Math.PI * 2);
                ctx.fillStyle = isExpanded ? '#ffffff' : d.color;
                ctx.fill();

                if (!dimmed || !hasFocused) {
                    this.drawNonOverlappingLabel(
                        ctx, d.name, d.x, d.y + nodeR + 15,
                        `700 10.5px Inter, sans-serif`,
                        this.isDark ? '#f8fafc' : '#0f172a',
                        placedLabels
                    );
                }

                rendered.push({ ...d, kind: 'discipline', r: nodeR });
                ctx.restore();
            }

            this.renderedNodes = rendered;
            ctx.restore();

            const lodEl = document.getElementById('hyt-galaxy-lod');
            if (lodEl) {
                lodEl.textContent = showSubSubTracks
                    ? `Zoom ${this.zoom.toFixed(1)}x · Skill & Sub-Sub-Track Nodes`
                    : (showSubTracks
                        ? `Zoom ${this.zoom.toFixed(1)}x · Sub-Tracks Expanded`
                        : `Zoom ${this.zoom.toFixed(1)}x · Master Disciplines`);
            }
        }

        initTypewriter() {
            const el = document.getElementById('hyt-typewriter');
            if (!el) return;
            const msgs = [
                'Obsidian Neural Track Galaxy: every field, sub-field and track in the catalogue...',
                'Zoom in or click any discipline to reveal Sub-Tracks & Learning Layers...',
                'Smart Damerau-Levenshtein Search & Cross-Domain Skill Roadmaps...'
            ];
            let i = 0, c = 0, del = false;
            const tick = () => {
                const full = msgs[i % msgs.length];
                c = del ? c - 1 : c + 1;
                el.textContent = full.slice(0, c);
                let delay = del ? 22 : 42;
                if (!del && c === full.length) { delay = 2200; del = true; }
                else if (del && c === 0) { del = false; i++; delay = 350; }
                setTimeout(tick, delay);
            };
            tick();
        }
    }

    document.addEventListener('DOMContentLoaded', () => {
        if (document.getElementById('hunter-radar-canvas')) {
            new ObsidianTrackGalaxy('hunter-radar-canvas');
        }
    });
})(window, document);
