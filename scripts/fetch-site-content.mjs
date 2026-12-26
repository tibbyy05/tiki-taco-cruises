// Runs before the site build. Pulls the owner-edited prices and package names
// (Admin → Packages & Prices) into src/data/siteContent.json so every page is
// prerendered with them, and refreshes the pricing lines in public/llms.txt.
//
// Never fails the build: if Supabase is unreachable or the row looks wrong,
// the committed siteContent.json (last known good) is used as-is.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const jsonPath = path.join(root, 'src/data/siteContent.json');
const llmsPath = path.join(root, 'public/llms.txt');
const publicJsonPath = path.join(root, 'public/site-content.json');

// Netlify provides these as env vars; locally they come from .env.
function env(name) {
  if (process.env[name]) return process.env[name];
  const file = path.join(root, '.env');
  if (!fs.existsSync(file)) return undefined;
  const line = fs.readFileSync(file, 'utf8').split(/\r?\n/).find((l) => l.startsWith(`${name}=`));
  return line?.slice(name.length + 1).trim();
}

const PACKAGE_KEYS = ['new-river', 'north-bound', 'las-olas', 'corporate', 'sunset', 'pontoon'];
const PRICE_KEYS = ['hourlyRate', 'minHours', 'includedGuests', 'maxGuests', 'extraGuestFee'];
const inRange = (n, min, max) => Number.isFinite(n) && n >= min && n <= max;

// Mirrors the admin form's rules (src/pages/AdminPackages.tsx), so anything
// the owner can save also builds.
function validate(row) {
  const p = row?.pricing;
  if (!p) return 'missing pricing';
  if (!inRange(p.hourlyRate, 1, 100000)) return 'bad hourlyRate';
  if (!inRange(p.minHours, 1, 24)) return 'bad minHours';
  if (!inRange(p.includedGuests, 1, 200)) return 'bad includedGuests';
  if (!inRange(p.maxGuests, p.includedGuests, 200)) return 'bad maxGuests';
  if (!inRange(p.extraGuestFee, 0, 100000)) return 'bad extraGuestFee';
  if (p.maxGuests > p.includedGuests && p.extraGuestFee === 0) return 'extra guests without a fee';
  for (const key of PACKAGE_KEYS) {
    const pkg = row.packages?.[key];
    if (!pkg?.name?.trim() || !pkg?.tagline?.trim() || !inRange(pkg.minHours, 1, 24)) return `bad package ${key}`;
  }
  return null;
}

// Fixed key order, so the admin can compare the live copy with what it saved.
const normalize = (row) => ({
  pricing: Object.fromEntries(PRICE_KEYS.map((k) => [k, row.pricing[k]])),
  packages: Object.fromEntries(
    PACKAGE_KEYS.map((k) => [k, { name: row.packages[k].name, tagline: row.packages[k].tagline, minHours: row.packages[k].minHours }])
  ),
});

const money = (n) => `$${n.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;

function updateLlms({ pricing: p, packages }) {
  if (!fs.existsSync(llmsPath)) return;
  const s = packages.sunset.minHours;
  const flat = p.maxGuests === p.includedGuests;
  const lines = {
    rate: `- Private cruises are ${money(p.hourlyRate)} per hour with a ${p.minHours}-hour minimum, so a ${p.minHours}-hour cruise is ${money(p.hourlyRate * p.minHours)}.`,
    incl: flat
      ? `- One flat price covers the whole group, up to ${p.maxGuests} guests, with no extra-person charge.`
      : `- ${p.includedGuests} guests are included in the base rate.`,
    max: `- The vessel holds a maximum of ${p.maxGuests} guests${flat ? '' : `; guests ${p.includedGuests + 1} through ${p.maxGuests} are ${money(p.extraGuestFee)} each`}.`,
    sunset: `- The ${s}-hour morning and sunset cruises are ${money(p.hourlyRate * s)} at the same hourly rate.`,
  };
  const text = fs.readFileSync(llmsPath, 'utf8')
    .replace(/^- (?:Private cruises|Cruises) are \$.*$/m, lines.rate)
    .replace(/^- (?:\d+ guests are included in the base rate|One flat price covers the whole group).*$/m, lines.incl)
    .replace(/^- The vessel holds a maximum of .*$/m, lines.max)
    .replace(/^- The \d+-hour morning and sunset cruises .*$/m, lines.sunset);
  fs.writeFileSync(llmsPath, text);
}

// Served at /site-content.json so the admin can tell when a save is live.
function publish(content) {
  fs.writeFileSync(jsonPath, `${JSON.stringify(content, null, 2)}\n`);
  fs.writeFileSync(publicJsonPath, JSON.stringify(content));
  updateLlms(content);
}

async function main() {
  const onNetlify = process.env.NETLIFY === 'true';
  const url = env('VITE_SUPABASE_URL');
  const key = env('VITE_SUPABASE_ANON_KEY');
  const clientId = env('VITE_CLIENT_ID');

  try {
    if (!url || !key || !clientId) throw new Error('Supabase env missing');
    const res = await fetch(`${url}/rest/v1/tiki_site_content?select=pricing,packages&client_id=eq.${clientId}`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const [row] = await res.json();
    const problem = validate(row);
    if (problem) throw new Error(problem);

    const content = normalize(row);
    publish(content);
    console.log(`[site-content] ${money(content.pricing.hourlyRate)}/hr, ${content.pricing.minHours}h min — written to siteContent.json and llms.txt`);
  } catch (error) {
    // On Netlify, fail the build: the last good deploy stays live, instead of
    // the committed fallback silently undoing the owner's latest prices.
    if (onNetlify) {
      console.error(`[site-content] Could not load prices (${error.message}) — failing the build so the live site keeps its current prices`);
      process.exit(1);
    }
    console.warn(`[site-content] Could not load prices (${error.message}) — using committed siteContent.json`);
    publish(normalize(JSON.parse(fs.readFileSync(jsonPath, 'utf8'))));
  }
}

main();
