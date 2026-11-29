import React from 'react';
import { useLocation } from 'react-router-dom';
import { analytics } from '../../utils/analytics';
import { consent, useConsent } from '../../utils/consent';
import { needsConsentPrompt } from '../../utils/region';

// Evaluated once per visit; the time zone does not change while the app is open.
const ASK = needsConsentPrompt();

/**
 * Asks once whether anonymous usage analytics may run. It stays off the game screen so it
 * never covers the controls, and it never renders where analytics cannot run (dev, ?debug).
 */
const ConsentBanner: React.FC = () => {
  const { pathname } = useLocation();
  const choice = useConsent();

  if (!analytics.enabled || !ASK || choice !== null || pathname === '/game') return null;

  return (
    <section
      aria-label="Analytics consent"
      className="pointer-events-auto mx-auto w-full max-w-xl panel p-4"
    >
      <p className="text-sm text-parchment-100 leading-relaxed">
        This game sends anonymous pings to Google Analytics to count visits and which difficulty and weather get
        played: no ads, no profile, and no cookies unless you accept. Accept to also allow analytics cookies. You can
        change this any time in Lore &amp; Credits.
      </p>
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <button type="button" className="btn btn-ghost px-3 py-2" onClick={() => consent.set('denied')}>
          Decline
        </button>
        <button type="button" className="btn btn-primary px-3 py-2" onClick={() => consent.set('granted')}>
          Accept
        </button>
      </div>
    </section>
  );
};

export default ConsentBanner;
