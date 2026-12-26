// Prices and package names, editable by the owner in Admin → Packages & Prices.
//
// The source of truth is the tiki_site_content row in Supabase. At build time
// scripts/fetch-site-content.mjs writes it to src/data/siteContent.json (the
// committed copy is the fallback if the fetch fails), so every page — visible
// text, JSON-LD, and public/llms.txt — is prerendered with the current values.
// Saving in the admin triggers a Netlify rebuild.
import content from '../data/siteContent.json';

export type PackageKey = 'new-river' | 'north-bound' | 'las-olas' | 'corporate' | 'sunset' | 'pontoon';

export interface Pricing {
  hourlyRate: number;
  minHours: number;
  includedGuests: number;
  maxGuests: number;
  extraGuestFee: number;
}

export interface PackageInfo {
  name: string;
  tagline: string;
  minHours: number;
}

export interface SiteContent {
  pricing: Pricing;
  packages: Record<PackageKey, PackageInfo>;
}

export const SITE_CONTENT = content as SiteContent;
export const PRICING = SITE_CONTENT.pricing;
export const PACKAGES = SITE_CONTENT.packages;

// Admin form order and the page each package lives on.
export const PACKAGE_ORDER: Array<{ key: PackageKey; path: string }> = [
  { key: 'new-river', path: '/new-river-cruise/' },
  { key: 'north-bound', path: '/north-bound-scenic-cruise/' },
  { key: 'las-olas', path: '/las-olas-boat-tour/' },
  { key: 'corporate', path: '/intracoastal-waterway-corporate-cruise/' },
  { key: 'sunset', path: '/fort-lauderdale-sunset-cruise/' },
  { key: 'pontoon', path: '/pontoon-boat-rental-fort-lauderdale/' },
];

const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

/** 3 → "three" (falls back to digits above ten). */
export const numberWord = (n: number) => NUMBER_WORDS[n] ?? String(n);
/** 3 → "Three" */
export const NumberWord = (n: number) => {
  const w = numberWord(n);
  return w.charAt(0).toUpperCase() + w.slice(1);
};

/** 225 → "$225", 1350.5 → "$1,350.50" */
export const money = (n: number) =>
  `$${n.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;

/** 1 → "1 hour", 3 → "3 hours" */
export const hoursLabel = (n: number) => (n === 1 ? '1 hour' : `${n} hours`);

/** Price of the shortest allowed booking for a package. */
export const minimumPrice = (minHours: number, p: Pricing = PRICING) => p.hourlyRate * minHours;

/** First guest who pays the extra-guest fee, e.g. 15. */
export const firstExtraGuest = (p: Pricing = PRICING) => p.includedGuests + 1;

/** "15–18" — the guests who pay the extra fee. */
export const extraGuestRange = (p: Pricing = PRICING) => `${firstExtraGuest(p)}–${p.maxGuests}`;

/** False when one flat price covers the whole boat (included = maximum, as on FareHarbor). */
export const hasExtraGuestFee = (p: Pricing = PRICING) => p.maxGuests > p.includedGuests && p.extraGuestFee > 0;

/** Full sentence that follows a price: who it covers. */
export const guestPricing = (p: Pricing = PRICING) =>
  hasExtraGuestFee(p)
    ? `That covers ${p.includedGuests} guests. The boat holds up to ${p.maxGuests} — guests ${firstExtraGuest(p)} through ${p.maxGuests} are ${money(p.extraGuestFee)} each.`
    : `That is one flat price for your whole group, up to ${p.maxGuests} guests, with no extra-person charge.`;

/** Full sentence answering "how many people can we bring?". */
export const groupSize = (p: Pricing = PRICING) =>
  hasExtraGuestFee(p)
    ? `Your booking covers ${p.includedGuests} guests, and the boat comfortably holds up to ${p.maxGuests} — guests ${firstExtraGuest(p)} through ${p.maxGuests} are ${money(p.extraGuestFee)} each.`
    : `Your booking covers up to ${p.maxGuests} guests for one flat price, with no extra-person charge.`;

/** Structured-data value for the "Additional guest fee" property. */
export const extraGuestFeeValue = (p: Pricing = PRICING) =>
  hasExtraGuestFee(p) ? `USD ${p.extraGuestFee} per person` : 'None';

// ---- FareHarbor (what guests are actually charged; checked Dec 26 2026) ----
// These have no field in the admin, so change them here if FareHarbor changes.

/** Taxes & fees FareHarbor adds to private cruises at checkout. */
export const CHECKOUT_FEE_PERCENT = 13;
export const TAX_NOTE = 'Taxes & fees are added at checkout';

/** Private cruise lengths offered, and the lower hourly rate past five hours. */
export const PRIVATE_HOURS = [2, 3, 4, 5, 6, 7, 8];
const LONG_CRUISE_AFTER = 5;
const LONG_CRUISE_RATE = 200;
export const privatePrice = (hours: number, p: Pricing = PRICING) =>
  p.hourlyRate * Math.min(hours, LONG_CRUISE_AFTER) + LONG_CRUISE_RATE * Math.max(0, hours - LONG_CRUISE_AFTER);

/** Shared cruises, sold by the seat. */
export const OPEN_CRUISES = [
  { name: '2-Hour Tiki Cruise', detail: 'Intracoastal sightseeing', pricePerPerson: 60 },
  { name: '3-Hour Sandbar Tiki Adventure', detail: 'Straight to the sandbar', pricePerPerson: 70 },
];
export const OPEN_CRUISE_SENTENCE = `We also run open party cruises that you share with other guests: a 2-hour sightseeing cruise at ${money(OPEN_CRUISES[0].pricePerPerson)} per person and a 3-hour sandbar trip at ${money(OPEN_CRUISES[1].pricePerPerson)} per person.`;

/** Commonly repeated phrases, so wording stays consistent across pages. */
export const priceLines = (minHours: number = PRICING.minHours, p: Pricing = PRICING) => ({
  rate: `${money(p.hourlyRate)} per hour`,
  startingAt: `Starting at ${money(p.hourlyRate)}/hour (${minHours} hour minimum)`,
  guests: hasExtraGuestFee(p)
    ? `Up to ${p.maxGuests} guests · ${p.includedGuests} included · guests ${extraGuestRange(p)} are ${money(p.extraGuestFee)} each`
    : `Up to ${p.maxGuests} guests · one flat price`,
});
