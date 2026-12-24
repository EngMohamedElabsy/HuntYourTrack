'use strict';
/**
 * The region an internship row names, read from the place it states.
 *
 * The harvest takes an internship's region from the provider record's own region field
 * (reverse-api-ingestion.js, regionForProvider) and nowhere else, on the rule that an inferred
 * field is a defect. That rule is right about course text and wrong about this: on 24 December 253
 * of the 307 internship rows printed "Region not recorded", the largest number on the page, while
 * 238 of them carried a location the posting itself states - "Bangkok, Thailand", "London",
 * "Costa Mesa, California, United States". The provider record for Amazon says "North America" for
 * every Amazon posting in the world, so the join cannot place an internship in Egypt; the row can.
 *
 * So the region is read from the row's own location, and only when the row names one:
 *   - a country name or code in the text wins ("Bangkok, Thailand" is Thailand, not the city);
 *   - a bare city is placed by the city ("London", "Bangkok based", "Delhi HQ");
 *   - a US state name or two-letter state code places the row in the United States;
 *   - a posting naming places in more than one country gets no region, because a card cannot state
 *     two, and a posting naming none keeps none. Nothing is guessed from a description.
 *
 * The country vocabulary is frontend/data/region-flags.json's own country keys, which is what the
 * site prints on a region chip, so a derived value is a value the page already knows how to draw.
 */
const fs = require('fs');
const path = require('path');

const FLAGS = path.join(__dirname, '..', '..', 'frontend', 'data', 'region-flags.json');

/* Country names the site already prints, longest first so "United Arab Emirates" is tried before
   any shorter name that sits inside it. */
let COUNTRY_NAMES = null;
function countryNames() {
    if (COUNTRY_NAMES) return COUNTRY_NAMES;
    const names = [];
    try {
        const doc = JSON.parse(fs.readFileSync(FLAGS, 'utf-8'));
        for (const [name, meta] of Object.entries(doc)) {
            if (meta && meta.kind === 'country') names.push(name);
        }
    } catch (err) {
        console.warn(`[region] country vocabulary unavailable (${err.message}); nothing derives`);
    }
    COUNTRY_NAMES = names.map((name) => name.toLowerCase()).sort((a, b) => b.length - a.length);
    return COUNTRY_NAMES;
}

/* Spellings that are the same country under another name. Kept as a table rather than folded into
   the country list, so the list stays the site's vocabulary and this stays the reading of it. */
const ALIASES = {
    'usa': 'United States',
    'u s a': 'United States',
    'us': 'United States',
    'united states of america': 'United States',
    'uk': 'United Kingdom',
    'england': 'United Kingdom',
    'scotland': 'United Kingdom',
    'wales': 'United Kingdom',
    'northern ireland': 'United Kingdom',
    'holland': 'Netherlands',
    'uae': 'United Arab Emirates',
    'korea': 'South Korea',
    'turkiye': 'Turkey'
};

/* The bare cities these rows actually name, and the country each one is in. A city that is in two
   countries is not listed: a posting in "Portland" states no country, and neither will the card. */
const CITIES = {
    'london': 'United Kingdom',
    'paris': 'France',
    'berlin': 'Germany',
    'munich': 'Germany',
    'stuttgart': 'Germany',
    'amsterdam': 'Netherlands',
    'hoofddorp': 'Netherlands',
    'helmond': 'Netherlands',
    'brussels': 'Belgium',
    'lausanne': 'Switzerland',
    'bangkok': 'Thailand',
    'singapore': 'Singapore',
    'seoul': 'South Korea',
    'shanghai': 'China',
    'tokyo': 'Japan',
    'mumbai': 'India',
    'delhi': 'India',
    'new york': 'United States',
    'san francisco': 'United States',
    'san jose': 'United States',
    'los angeles': 'United States',
    'palo alto': 'United States',
    'mountain view': 'United States',
    'seattle': 'United States',
    'chicago': 'United States',
    'raleigh': 'United States',
    'washington': 'United States',
    'honolulu': 'United States',
    'atlanta': 'United States',
    'boston': 'United States',
    'reston': 'United States',
    'irvine': 'United States',
    'quincy': 'United States',
    'santa ana': 'United States',
    'coral gables': 'United States',
    'alpharetta': 'United States',
    'costa mesa': 'United States',
    'ashville': 'United States',
    'broomfield': 'United States',
    'colorado springs': 'United States',
    'fort collins': 'United States',
    'cologne': 'Germany',
    'koln': 'Germany',
    'hamburg': 'Germany',
    'parsdorf': 'Germany',
    'bavaria': 'Germany',
    'villigen': 'Switzerland',
    'toronto': 'Canada',
    'zagreb': 'Croatia'
};

/* A two-letter token at the end of a place is a state code or a country code, and both place the
   row. The state codes are the fifty, so a row reading "New York, NY" needs no city table. */
const US_STATES = ['al', 'ak', 'az', 'ar', 'ca', 'co', 'ct', 'de', 'fl', 'hi', 'id', 'il', 'in', 'ia',
    'ks', 'ky', 'la', 'me', 'md', 'ma', 'mi', 'mn', 'ms', 'mo', 'mt', 'ne', 'nv', 'nh', 'nj', 'nm',
    'ny', 'nc', 'nd', 'oh', 'ok', 'or', 'pa', 'ri', 'sc', 'sd', 'tn', 'tx', 'ut', 'vt', 'va', 'wa',
    'wv', 'wi', 'wy', 'dc'];

/* Only the codes that cannot also be a US state code: a two-letter token is read as a state first,
   so `de` is Delaware and `in` is Indiana here, and Germany and India arrive by city or by name.
   A row that says only "Wilmington, DE" is therefore placed in the United States, and one that says
   only a code nobody can disambiguate keeps no region rather than the wrong one. */
const COUNTRY_CODES = {
    'nl': 'Netherlands',
    'be': 'Belgium',
    'fr': 'France',
    'uk': 'United Kingdom',
    'gb': 'United Kingdom',
    'us': 'United States',
    'ae': 'United Arab Emirates',
    'sa': 'Saudi Arabia',
    'eg': 'Egypt',
    'sg': 'Singapore',
    'jp': 'Japan',
    'cn': 'China',
    'kr': 'South Korea',
    'ch': 'Switzerland',
    'th': 'Thailand',
    'qa': 'Qatar',
    'lb': 'Lebanon',
    'hr': 'Croatia',
    'jm': 'Jamaica'
};

/* US state names that are not also the name of a country. Georgia is left out on purpose: it is
   both, and a row that says only "Georgia" states no country. */
const US_STATE_NAMES = ['alabama', 'alaska', 'arizona', 'arkansas', 'california', 'colorado',
    'connecticut', 'delaware', 'florida', 'hawaii', 'idaho', 'illinois', 'indiana', 'iowa', 'kansas',
    'kentucky', 'louisiana', 'maine', 'maryland', 'massachusetts', 'michigan', 'minnesota',
    'mississippi', 'missouri', 'montana', 'nebraska', 'nevada', 'new hampshire', 'new jersey',
    'new mexico', 'new york state', 'north carolina', 'north dakota', 'ohio', 'oklahoma', 'oregon',
    'pennsylvania', 'rhode island', 'south carolina', 'south dakota', 'tennessee', 'texas', 'utah',
    'vermont', 'virginia', 'washington state', 'west virginia', 'wisconsin', 'wyoming'];

const normalise = (value) => String(value === undefined || value === null ? '' : value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const inText = (text, needle) => (` ${text} `).indexOf(` ${needle} `) >= 0;

/** the country one place states, or '' when it states none this file can name */
function countryOfPlace(place) {
    const text = normalise(place);
    if (!text) return '';
    for (const [needle, country] of Object.entries(ALIASES)) if (inText(text, needle)) return country;
    for (const name of countryNames()) if (inText(text, name)) return name.replace(/\b\w/g, (c) => c.toUpperCase());
    const byLength = Object.keys(CITIES).sort((a, b) => b.length - a.length);
    for (const place of byLength) if (inText(text, place)) return CITIES[place];
    for (const state of US_STATE_NAMES) if (inText(text, state)) return 'United States';
    const tokens = text.split(' ');
    const last = tokens[tokens.length - 1];
    if (US_STATES.indexOf(last) >= 0) return 'United States';
    if (COUNTRY_CODES[last]) return COUNTRY_CODES[last];
    return '';
}

/**
 * The region a row's own location states, or '' when it states none.
 * A posting naming places in more than one country states no single region.
 */
function regionFromLocation(location) {
    const text = String(location === undefined || location === null ? '' : location).trim();
    if (!text) return '';
    const parts = text.split(/[;•]|\s\/\s|\//).map((part) => part.trim()).filter(Boolean);
    const found = new Set();
    for (const part of parts) {
        const country = countryOfPlace(part);
        if (country) found.add(country);
    }
    return found.size === 1 ? [...found][0] : '';
}

/**
 * Fill the region on every row that states a place and no region.
 * @param {object[]} rows
 * @returns {{rows: object[], changed: {id: string, region: string}[], underived: string[]}}
 */
function deriveRegions(rows) {
    const changed = [];
    const underived = [];
    const out = (Array.isArray(rows) ? rows : []).map((row) => {
        if (!row || typeof row !== 'object') return row;
        if (String(row.region || '').trim()) return row;
        const region = regionFromLocation(row.location || row.country);
        if (!region) {
            underived.push(String(row.id || ''));
            return row;
        }
        changed.push({ id: String(row.id || ''), region });
        return Object.assign({}, row, { region });
    });
    return { rows: out, changed, underived };
}

module.exports = { regionFromLocation, deriveRegions, countryOfPlace, normalise };
