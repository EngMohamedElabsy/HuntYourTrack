'use strict';
/*
 * The landing globe's provider pins, counted from the provider directory.
 *
 * The file this writes used to be authored: its counts were a snapshot taken when the directory
 * held 5,227 providers, and they were never counted again. The globe's country chip reads them, so
 * hovering Egypt said "128 providers based there" while the providers page said 158 - one country,
 * two answers, and the one on the map was a number nobody had measured since.
 *
 * The count now comes from frontend/data/providers.json, the same file the providers page counts,
 * so the two cannot disagree. Coordinates are the ones the pins already carried (mledoze/countries
 * centroids); a country the pins do not have gets the centroid of its largest Natural Earth ring,
 * the same way hero-galaxy.js places a country it has no point for.
 *
 *   node scripts/build/earth-pins.js            # write frontend/data/earth-pins.json
 *   node scripts/build/earth-pins.js --check    # exit 1 if the shipped file is not what this builds
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const OUT = path.join(ROOT, 'frontend', 'data', 'earth-pins.json');
const PROVIDERS = path.join(ROOT, 'frontend', 'data', 'providers.json');
const WORLD = path.join(ROOT, 'frontend', 'data', 'world-countries-110m.json');

const NON_COUNTRY = new Set(['', 'global', 'other', 'not recorded', 'other / not recorded']);

function norm(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/* Natural Earth names against the names the catalog uses: the same pairs hero-galaxy.js holds,
   because the pins and the shapes have to land on the same country. */
const ALIAS = {
  'united states of america': 'united states', 'russian federation': 'russia',
  'republic of the congo': 'congo', 'democratic republic of the congo': 'democratic republic of the congo',
  'czech republic': 'czechia', 'ivory coast': 'cote d ivoire', 'turkey': 'turkiye',
  'south korea': 'korea', 'north korea': 'democratic people s republic of korea',
  'united kingdom': 'england', 'vietnam': 'viet nam', 'laos': 'lao pdr', 'syria': 'syrian arab republic',
  'brunei': 'brunei darussalam', 'cape verde': 'cabo verde', 'swaziland': 'eswatini',
  'macedonia': 'north macedonia', 'burma': 'myanmar', 'east timor': 'timor leste',
};

function centroid(country) {
  const rings = country.r || [];
  let best = null;
  for (const ring of rings) if (!best || ring.length > best.length) best = ring;
  if (!best || !best.length) return null;
  let x = 0;
  let y = 0;
  for (const point of best) { x += point[0]; y += point[1]; }
  return { lon: Math.round(x / best.length), lat: Math.round(y / best.length) };
}

function build() {
  const providers = JSON.parse(fs.readFileSync(PROVIDERS, 'utf-8'));
  const previous = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf-8')) : { pins: [] };
  /* The pins this file already carried, keyed by both the name they print and the directory name
     they came from: "DR Congo" is printed, "Democratic Republic of the Congo" is what the directory
     says, and the coordinates belong to that pair. */
  const known = new Map();
  for (const pin of previous.pins || []) {
    if (!pin || !Number.isFinite(Number(pin.lat)) || !Number.isFinite(Number(pin.lon))) continue;
    const value = { country: pin.country, lat: Number(pin.lat), lon: Number(pin.lon) };
    if (pin.country) known.set(norm(pin.country), value);
    if (pin.raw) known.set(norm(pin.raw), value);
  }

  const world = JSON.parse(fs.readFileSync(WORLD, 'utf-8'));
  const shapes = new Map();
  for (const country of (world.countries || [])) {
    const key = norm(country.n);
    if (!shapes.has(key)) shapes.set(key, country);
  }

  const counts = new Map();
  let withCountry = 0;
  for (const provider of providers) {
    const raw = String((provider && provider.country) || '').trim();
    if (NON_COUNTRY.has(raw.toLowerCase())) continue;
    withCountry += 1;
    counts.set(raw, (counts.get(raw) || 0) + 1);
  }

  const pins = [];
  const unmatched = [];
  for (const [country, count] of counts) {
    const key = norm(country);
    const carried = known.get(key) || null;
    let point = carried ? { lat: carried.lat, lon: carried.lon } : null;
    if (!point) {
      const shape = shapes.get(key) || shapes.get(ALIAS[key] || '\u0000');
      point = shape ? centroid(shape) : null;
    }
    if (!point) { unmatched.push({ raw: country, count }); continue; }
    pins.push({ country: carried ? carried.country : country, count, lat: point.lat, lon: point.lon, raw: country });
  }
  pins.sort((a, b) => b.count - a.count || a.country.localeCompare(b.country));

  return {
    pins,
    distinctCountries: counts.size,
    providersWithCountry: withCountry,
    providersTotal: providers.length,
    matchedCountries: pins.length,
    unmatched,
    source: 'frontend/data/providers.json country field, counted by scripts/build/earth-pins.js; coordinates from the pins this file already carried (mledoze/countries centroids) and, for a country it did not have, the centroid of its largest Natural Earth ring',
  };
}

function main(argv) {
  const built = build();
  // the file ships compact: a landing page fetches it before anything else is drawn
  const text = JSON.stringify(built);
  if (argv.includes('--check')) {
    const shipped = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf-8') : '';
    if (shipped !== text) {
      console.error('EARTH-PINS frontend/data/earth-pins.json is not what the directory counts: run node scripts/build/earth-pins.js');
      process.exit(1);
    }
    console.log('ok earth pins: ' + built.pins.length + ' countries, ' + built.providersWithCountry + ' providers with a country');
    return;
  }
  fs.writeFileSync(OUT, text);
  console.log('wrote ' + OUT + ': ' + built.pins.length + ' countries, ' + built.providersWithCountry + ' providers with a country, ' + built.unmatched.length + ' unmatched');
}

if (require.main === module) main(process.argv.slice(2));

module.exports = { build, norm, centroid };
