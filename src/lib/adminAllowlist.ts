// The Supabase project is shared with other sites (MooreItems et al.), so its
// auth user pool contains non-Tiki accounts — including bot signups from when
// registration was open. Admin access is therefore restricted to this list
// rather than "any authenticated user".
//
// Keep in sync with ADMIN_EMAILS in netlify/functions/analytics.js.
export const ADMIN_EMAILS = [
  'jeffrobert78@gmail.com', // Jeff (owner since Dec 2026)
  'contact.aigenda@gmail.com', // Ai-genda
];

export const isAdminEmail = (email: string | undefined | null): boolean =>
  !!email && ADMIN_EMAILS.includes(email.toLowerCase());

// First names for the admin Home greeting. Admins not listed get a plain greeting.
const ADMIN_FIRST_NAMES: Record<string, string> = {
  'jeffrobert78@gmail.com': 'Jeff',
};

export const adminFirstName = (email: string | undefined | null): string | undefined =>
  email ? ADMIN_FIRST_NAMES[email.toLowerCase()] : undefined;
