import { Link } from 'react-router-dom';
import LegalPage from '../../components/LegalPage';
import { PRICING, groupSize } from '../../lib/siteContent';

export default function CancellationPolicy() {
  return (
    <LegalPage
      title="Cancellation Policy"
      metaTitle="Cancellation Policy | Tiki Taco Cruises Fort Lauderdale"
      metaDescription="How to change or cancel your Fort Lauderdale pontoon cruise with Tiki Taco Cruises, and what happens when the weather turns."
      lastUpdated="August 2, 2026"
    >
      <p>
        We know plans change and Florida weather has a mind of its own. This page explains how to change or cancel
        a cruise with Tiki Taco Cruises.
      </p>

      <h2>Bad Weather</h2>
      <p>
        If weather conditions are unsafe and we have to cancel, you will receive a <strong>full refund or
        credit</strong>. We will contact you as early as we can, and can arrange a new date and time if you prefer.
      </p>
      <p>
        The captain has sole discretion to delay, shorten, redirect, or cancel a cruise where conditions, vessel
        safety, or passenger safety require it. That call is always made in the interest of your group&rsquo;s
        safety.
      </p>

      <h2>Changing or Cancelling Your Booking</h2>
      <p>
        To change or cancel a cruise, contact us as early as possible &mdash; the more notice you give, the more
        easily we can move you to another slot:
      </p>
      <p>
        Phone: <a href="tel:+19543028790">(954) 302-8790</a><br />
        Email: <a href="mailto:info@lauderdaleboatrent.com">info@lauderdaleboatrent.com</a>
      </p>
      <p>
        Cancel with at least <strong>24 hours&rsquo; notice</strong> and you will receive a full refund or credit.
        You will also receive a full refund or credit if we have to cancel because of weather or other unforeseen
        circumstances. <strong>No-shows are charged the full price.</strong> Please call us to cancel.
      </p>

      <h2>Late Arrivals</h2>
      <p>
        Cruises depart from 301 Seabreeze Blvd, Fort Lauderdale, FL 33316. Please arrive in good
        time &mdash; a late arrival may shorten your cruise, since the following booking&rsquo;s departure time
        cannot be moved.
      </p>

      <h2>Guest Numbers</h2>
      <p>
        {groupSize()} The vessel&rsquo;s maximum is {PRICING.maxGuests} guests. Let us know in advance if your numbers change so we can prepare the boat and confirm your
        total. Full booking terms are in our <Link to="/terms-of-service/">Terms of Service</Link>.
      </p>

      <h2>Questions</h2>
      <p>
        Tiki Taco Cruises<br />
        301 Seabreeze Blvd, Fort Lauderdale, FL 33316<br />
        Phone: <a href="tel:+19543028790">(954) 302-8790</a><br />
        Email: <a href="mailto:info@lauderdaleboatrent.com">info@lauderdaleboatrent.com</a>
      </p>
    </LegalPage>
  );
}
