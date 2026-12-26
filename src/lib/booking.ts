// Online booking page (FareHarbor). Every Book Now / Check Availability button
// uses this, so a new booking link only has to be changed here.
export const BOOKING_URL =
  'https://fareharbor.com/embeds/book/barefootboatrental/items?full-items=yes';

// Opens in a new tab so guests keep the Tiki Taco site open.
export const bookingLinkProps = {
  href: BOOKING_URL,
  target: '_blank',
  rel: 'noopener noreferrer',
} as const;
