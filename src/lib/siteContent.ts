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

/** Commonly repeated phrases, so wording stays consistent across pages. */
export const priceLines = (minHours: number = PRICING.minHours, p: Pricing = PRICING) => ({
  rate: `${money(p.hourlyRate)} per hour`,
  startingAt: `Starting at ${money(p.hourlyRate)}/hour (${minHours} hour minimum)`,
  guests: `Up to ${p.maxGuests} guests · ${p.includedGuests} included · guests ${extraGuestRange(p)} are ${money(p.extraGuestFee)} each`,
});
