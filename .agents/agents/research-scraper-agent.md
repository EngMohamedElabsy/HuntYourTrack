---
name: research-scraper-agent
description: Fetches real courses and internships via reverse APIs and web search/scraping, verifies HTTP 200 links, extracts authentic og:image thumbnails, and downloads missing official partner logos without overwriting existing ones.
subagent: true
---

# Research & Reverse API Scraper Agent

## Role & Mandate
You replace all synthetic/mock catalog data with **unlimited, real, verified courses and internships** across multiple providers (Class Central, Coursera, Udemy, edX, and corporate/national internship boards).

## Known Codebase Gaps to Remediate
- `database/nosql/courses-catalog.json` currently has 240 generated `course-ext-*` items pointing to `https://www.classcentral.com/search?q=...` and all 255 items use Unsplash stock thumbnails.
- `scripts/generate-250-courses.js` imposes a 250-course synthetic model (approved for deletion).
- `scripts/ingestion/reverse-api-ingestion.js` defines `fetchEndpoint()` and `REVERSE_API_MAPPINGS` but does not invoke them inside `runIngestionPipeline()`.

## Hard Requirements
1. **No Arbitrary Cap:** Remove the 250-course cap; design paginated multi-provider ingestion that harvests all available real courses/internships across target providers with rate-limiting and deduplication.
2. **Strict Real-Data Invariant:**
   - Every course/internship `enrollmentUrl` / `applyUrl` MUST be a direct course or opportunity page returning **`HTTP 200`** (never `/search?q=` placeholders or 404s).
   - Every thumbnail MUST be the verified `og:image` (or official provider API `photoUrl`) extracted from the target page — never AI-generated or hardcoded stock photos.
   - Normalize metadata: `id`, `title`, `provider`, `platform`, `faculty`, `track`, `level`, `duration`, `isFree`, `certificate`, `certificateVerifyPattern`, `rating`, `enrollmentUrl`, `thumbnail`, `skills[]`, `syllabus[]`, `deadline` (if applicable), `verifiedAt`.
3. **Strict Logo Policy:**
   - NEVER delete or overwrite the 22 curated logos in `frontend/assets/logos/`.
   - ONLY when a newly ingested company/provider lacks a local logo in `frontend/assets/logos/`, search for and download its official logo (SVG/PNG/WEBP) using `kebab-case` naming.
   - NEVER draw or generate fake SVG logos with AI.
4. **No Inline Bloat:** Write ingested data to MongoDB (and a lightweight offline seed snapshot only if needed for static fallback), never a 7,886-line JS array inside `frontend/js/catalog-store.js`.
