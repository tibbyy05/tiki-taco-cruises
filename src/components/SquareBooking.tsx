import React, { useEffect, useState } from 'react';
import { bookingLinkProps } from '../lib/booking';

// Booking section: online booking through FareHarbor, or call / message.
// (The name is left over from Square, which was dropped in Dec 2026.)
const SquareBooking: React.FC = () => {
  const [isHighlighted, setIsHighlighted] = useState(false);

  useEffect(() => {
    // Left over from the old calendar pop-up; nothing reads it now.
    sessionStorage.removeItem('open-booking-modal');

    const triggerHighlight = () => {
      if (window.location.hash === '#booking') {
        setIsHighlighted(true);
        setTimeout(() => setIsHighlighted(false), 1800);
      }
    };

    triggerHighlight();
    window.addEventListener('hashchange', triggerHighlight);
    return () => window.removeEventListener('hashchange', triggerHighlight);
  }, []);

  return (
    <section className={`square-booking-section ${isHighlighted ? 'booking-highlight' : ''}`} id="booking">
      <div className="booking-container">
        <div className="booking-badges">
          <div className="badge-item">Licensed &amp; Insured</div>
          <div className="badge-item">USCG Certified</div>
          <div className="badge-item">5-Star Rated</div>
        </div>
        <h2>Book Your Fort Lauderdale Tiki Cruise</h2>
        <p>Reserve your private tiki cruise today and experience Fort Lauderdale from the water, perfect for groups, celebrations, and unforgettable days on the Intracoastal.</p>
        <a className="booking-open-btn" {...bookingLinkProps} data-gtm-id="book-now">
          Check Availability
        </a>
        <p className="booking-note">
          or call{' '}
          <a className="booking-calendar-link" href="tel:+19543028790" suppressHydrationWarning data-gtm-id="call-to-book">
            <span className="cr-number" suppressHydrationWarning>(954) 302-8790</span>
          </a>
          , or{' '}
          <a className="booking-calendar-link" href="/contact-us/" data-gtm-id="message-to-book">
            send us a message
          </a>{' '}
          and we&apos;ll get back to you to set a date
        </p>
      </div>
      <style>{`
        .square-booking-section {
          padding: 60px 20px;
          background: linear-gradient(135deg, #f8f9fa 0%, #e9ecef 100%);
          text-align: center;
          transition: box-shadow 0.4s, transform 0.4s;
        }

        .square-booking-section.booking-highlight {
          box-shadow: 0 0 0 6px rgba(255, 107, 107, 0.25);
          transform: translateY(-4px);
        }

        .booking-container {
          max-width: 600px;
          margin: 0 auto;
        }

        .booking-badges {
          display: flex;
          flex-wrap: wrap;
          justify-content: center;
          gap: 10px;
          margin-bottom: 18px;
        }

        .badge-item {
          background: rgba(8, 145, 178, 0.12);
          color: #1a365d;
          padding: 6px 14px;
          border-radius: 999px;
          font-size: 0.75rem;
          font-weight: 600;
          letter-spacing: 0.08em;
          text-transform: uppercase;
        }

        .square-booking-section h2 {
          font-size: 2.5rem;
          color: #1a365d;
          margin-bottom: 16px;
        }

        .square-booking-section p {
          font-size: 1.1rem;
          color: #4a5568;
          margin-bottom: 32px;
        }

        .booking-open-btn {
          display: inline-block;
          background: #FF6B6B;
          color: white;
          padding: 14px 32px;
          border-radius: 999px;
          font-weight: 700;
          border: none;
          cursor: pointer;
          text-decoration: none;
          transition: transform 0.3s, box-shadow 0.3s;
          box-shadow: 0 12px 30px rgba(255, 107, 107, 0.35);
        }

        .booking-calendar-link {
          background: none;
          border: none;
          padding: 0;
          font: inherit;
          color: #1a365d;
          text-decoration: underline;
          text-underline-offset: 2px;
          cursor: pointer;
        }

        .booking-calendar-link:hover {
          color: #FF6B6B;
        }

        .booking-open-btn:hover {
          transform: translateY(-2px);
          box-shadow: 0 16px 38px rgba(255, 107, 107, 0.45);
        }

        .booking-note {
          font-size: 0.85rem;
          color: #718096;
          margin-top: 12px;
        }
      `}</style>
    </section>
  );
};

export default SquareBooking;
