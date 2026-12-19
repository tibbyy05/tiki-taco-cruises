import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useBlocker } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, ExternalLink, Loader2 } from 'lucide-react';
import SEO from '../components/SEO';
import AdminNav from '../components/AdminNav';
import ConfirmDialog from '../components/ConfirmDialog';
import { supabase, CLIENT_ID } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import {
  PACKAGE_ORDER,
  SITE_CONTENT,
  extraGuestRange,
  hoursLabel,
  minimumPrice,
  money,
  type PackageKey,
  type SiteContent,
} from '../lib/siteContent';

const NAME_MAX = 60;
const TAGLINE_MAX = 140;

const PRICE_FIELDS: Array<{ key: keyof SiteContent['pricing']; label: string; help: string; prefix?: string; suffix?: string }> = [
  { key: 'hourlyRate', label: 'Price per hour', help: 'What one hour on the boat costs.', prefix: '$' },
  { key: 'minHours', label: 'Minimum booking', help: 'Shortest cruise people can book (except morning & sunset).', suffix: 'hours' },
  { key: 'includedGuests', label: 'Guests included', help: 'How many people the hourly price covers.', suffix: 'guests' },
  { key: 'maxGuests', label: 'Most guests allowed', help: 'The boat’s maximum, including extra guests.', suffix: 'guests' },
  { key: 'extraGuestFee', label: 'Extra guest fee', help: 'Charged for each guest above the included number.', prefix: '$' },
];

function problemWith(c: SiteContent): string | null {
  const p = c.pricing;
  const whole = (n: number) => Number.isFinite(n) && Number.isInteger(n);
  if (!whole(p.hourlyRate) || p.hourlyRate < 1) return 'Price per hour needs to be a whole dollar amount above $0.';
  if (!whole(p.minHours) || p.minHours < 1 || p.minHours > 12) return 'Minimum booking needs to be between 1 and 12 hours.';
  if (!whole(p.includedGuests) || p.includedGuests < 1) return 'Guests included needs to be at least 1.';
  if (!whole(p.maxGuests) || p.maxGuests > 200) return 'Most guests allowed needs to be a whole number.';
  if (p.maxGuests <= p.includedGuests)
    return 'Most guests allowed needs to be higher than guests included. To stop offering extra guests, contact Ai-genda.';
  if (!whole(p.extraGuestFee) || p.extraGuestFee < 1)
    return 'Extra guest fee needs to be a whole dollar amount of at least $1. To stop charging for extra guests, contact Ai-genda.';
  for (const { key } of PACKAGE_ORDER) {
    if (!c.packages[key].name.trim()) return 'Every package needs a name.';
    if (!c.packages[key].tagline.trim()) return `Add a short description for “${c.packages[key].name.trim()}”.`;
  }
  return null;
}

export default function AdminPackages() {
  const { user } = useAuth();
  const [saved, setSaved] = useState<SiteContent>(SITE_CONTENT);
  const [draft, setDraft] = useState<SiteContent>(SITE_CONTENT);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [liveStatus, setLiveStatus] = useState<'idle' | 'updating' | 'live' | 'slow'>('idle');
  const pollRef = useRef<number | null>(null);

  // The live row may be newer than the copy baked into this build.
  useEffect(() => {
    supabase
      .from('tiki_site_content')
      .select('pricing, packages')
      .eq('client_id', CLIENT_ID)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) setErrorMessage('Couldn’t load the latest prices. Showing what’s on the website now.');
        if (data) {
          const live = { pricing: data.pricing, packages: { ...SITE_CONTENT.packages, ...data.packages } } as SiteContent;
          setSaved(live);
          setDraft(live);
        }
        setIsLoading(false);
      });
  }, []);

  const isDirty = useMemo(() => JSON.stringify(saved) !== JSON.stringify(draft), [saved, draft]);
  const priceChanges = useMemo(
    () =>
      PRICE_FIELDS.filter(({ key }) => saved.pricing[key] !== draft.pricing[key]).map(({ key, label, prefix, suffix }) => {
        const fmt = (n: number) => (prefix ? money(n) : `${n}${suffix ? ` ${suffix}` : ''}`);
        return `${label}: ${fmt(saved.pricing[key])} → ${fmt(draft.pricing[key])}`;
      }),
    [saved, draft]
  );

  // Warn before leaving with unsaved edits: closing the tab, and moving to
  // another admin page (the sidebar links are in-app navigation).
  useEffect(() => {
    if (!isDirty) return;
    const onLeave = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', onLeave);
    return () => window.removeEventListener('beforeunload', onLeave);
  }, [isDirty]);
  const blocker = useBlocker(
    useCallback(
      ({ currentLocation, nextLocation }: { currentLocation: { pathname: string }; nextLocation: { pathname: string } }) =>
        isDirty && currentLocation.pathname !== nextLocation.pathname,
      [isDirty]
    )
  );

  // After a save, check the published copy until the website shows it.
  const stopPolling = () => {
    if (pollRef.current) window.clearInterval(pollRef.current);
    pollRef.current = null;
  };
  useEffect(() => stopPolling, []);
  const watchForLive = (expected: SiteContent) => {
    stopPolling();
    setLiveStatus('updating');
    const wanted = JSON.stringify(expected);
    const started = Date.now();
    pollRef.current = window.setInterval(async () => {
      try {
        const res = await fetch(`/site-content.json?t=${Date.now()}`, { cache: 'no-store' });
        if (res.ok && JSON.stringify(await res.json()) === wanted) {
          stopPolling();
          setLiveStatus('live');
          return;
        }
      } catch {
        // keep trying
      }
      if (Date.now() - started > 10 * 60 * 1000) {
        stopPolling();
        setLiveStatus('slow');
      }
    }, 15000);
  };

  const setPrice = (key: keyof SiteContent['pricing'], value: string) =>
    setDraft((d) => ({ ...d, pricing: { ...d.pricing, [key]: value === '' ? NaN : Number(value) } }));

  const setPackage = (key: PackageKey, field: 'name' | 'tagline' | 'minHours', value: string) =>
    setDraft((d) => ({
      ...d,
      packages: {
        ...d.packages,
        [key]: { ...d.packages[key], [field]: field === 'minHours' ? (value === '' ? NaN : Number(value)) : value },
      },
    }));

  const requestSave = () => {
    setSuccessMessage('');
    setLiveStatus('idle');
    const problem = problemWith(draft);
    if (problem) {
      setErrorMessage(problem);
      return;
    }
    setErrorMessage('');
    setConfirmOpen(true);
  };

  const save = async () => {
    setIsSaving(true);
    // Every package except morning & sunset follows the standard minimum.
    const packages = Object.fromEntries(
      PACKAGE_ORDER.map(({ key }) => [
        key,
        {
          name: draft.packages[key].name.trim(),
          tagline: draft.packages[key].tagline.trim(),
          // Morning & sunset run at fixed times, so their length isn't editable here.
          minHours: key === 'sunset' ? saved.packages.sunset.minHours : draft.pricing.minHours,
        },
      ])
    ) as SiteContent['packages'];
    const pr = draft.pricing;
    const next: SiteContent = {
      pricing: {
        hourlyRate: pr.hourlyRate,
        minHours: pr.minHours,
        includedGuests: pr.includedGuests,
        maxGuests: pr.maxGuests,
        extraGuestFee: pr.extraGuestFee,
      },
      packages,
    };

    const { data, error } = await supabase
      .from('tiki_site_content')
      .update({ pricing: next.pricing, packages: next.packages, updated_at: new Date().toISOString(), updated_by: user?.email ?? null })
      .eq('client_id', CLIENT_ID)
      .select('client_id');

    setIsSaving(false);
    setConfirmOpen(false);

    if (error || !data?.length) {
      setErrorMessage('Your changes didn’t save. Please try again, or contact Ai-genda if it keeps happening.');
      return;
    }

    // Rebuild the site so every page picks up the new values.
    const hook = import.meta.env.VITE_NETLIFY_BUILD_HOOK;
    if (hook) fetch(hook, { method: 'POST', mode: 'no-cors' }).catch(() => {});

    setSaved(next);
    setDraft(next);
    setSuccessMessage('');
    watchForLive(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const p = draft.pricing;
  const previewOk = !problemWith(draft);

  return (
    <>
      <SEO title="Packages & Prices | Tiki Taco Cruises Admin" description="Edit prices and package names." noindex={true} />
      <div className="min-h-screen bg-sand px-4 py-6 sm:py-10 lg:pl-72 lg:pr-8">
        <div className="max-w-6xl mx-auto lg:mx-0 lg:max-w-[1400px]">
          <AdminNav
            title="Packages & Prices"
            actions={
              <button
                onClick={requestSave}
                disabled={!isDirty || isSaving || isLoading}
                className="bg-coral hover:bg-coral/90 text-white px-6 py-2.5 rounded-full font-semibold transition-all duration-300 hover:scale-105 disabled:opacity-50 disabled:hover:scale-100 disabled:cursor-not-allowed"
              >
                {isSaving ? 'Saving...' : isDirty ? 'Save Changes' : 'No changes'}
              </button>
            }
          />

          <p className="-mt-4 mb-6 text-gray-700 max-w-3xl">
            Change your prices and package names here. When you save, every page on the website updates
            to match — cruise pages, the FAQ, terms, and what Google shows.
          </p>

          {errorMessage && (
            <div className="mb-6 rounded-lg border border-coral/30 bg-coral/10 text-coral px-4 py-3">{errorMessage}</div>
          )}
          {successMessage && (
            <div className="mb-6 rounded-lg border border-teal/40 bg-teal/10 text-navy px-4 py-3">{successMessage}</div>
          )}
          {liveStatus === 'updating' && (
            <div className="mb-6 rounded-lg border border-navy/15 bg-white text-navy px-4 py-3 flex items-center gap-3" role="status">
              <Loader2 className="w-5 h-5 animate-spin text-teal flex-shrink-0" />
              <span>Saved. The website is updating now — this usually takes 2–4 minutes. You can leave this page.</span>
            </div>
          )}
          {liveStatus === 'live' && (
            <div className="mb-6 rounded-lg border border-teal/40 bg-teal/10 text-navy px-4 py-3 flex items-center gap-3" role="status">
              <CheckCircle2 className="w-5 h-5 text-teal flex-shrink-0" />
              <span><strong>Your changes are live</strong> on the website.</span>
            </div>
          )}
          {liveStatus === 'slow' && (
            <div className="mb-6 rounded-lg border border-coral/30 bg-coral/10 text-navy px-4 py-3" role="status">
              Your changes are saved, but the website is taking longer than usual to update. Check again in a few
              minutes — if they still aren’t showing, contact Ai-genda.
            </div>
          )}

          <div className="mb-6 rounded-2xl border-2 border-amber-300 bg-amber-50 px-5 py-4 flex gap-3 text-navy">
            <AlertTriangle className="w-6 h-6 text-amber-500 flex-shrink-0 mt-0.5" />
            <p className="text-sm sm:text-base">
              <span className="font-bold">Bookings are charged through Square.</span> Changing prices here updates the
              website only. Make the same change in Square so customers are charged the price they see.
            </p>
          </div>

          {isLoading ? (
            <div className="text-center text-navy py-16">Loading...</div>
          ) : (
            <div className="space-y-6">
              <section className="bg-white rounded-2xl shadow-lg border border-navy/10 p-5 sm:p-8">
                <h2 className="text-xl font-bold text-navy mb-1">Prices</h2>
                <p className="text-sm text-gray-600 mb-6">These apply to every cruise and the pontoon rental.</p>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {PRICE_FIELDS.map(({ key, label, help, prefix, suffix }) => (
                    <label key={key} className="block">
                      <span className="block text-sm font-semibold text-navy mb-1.5">{label}</span>
                      <div className="flex items-center rounded-lg border border-navy/20 focus-within:ring-2 focus-within:ring-teal bg-white">
                        {prefix && <span className="pl-4 text-navy/60 font-semibold">{prefix}</span>}
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          step={1}
                          value={Number.isNaN(p[key]) ? '' : p[key]}
                          onChange={(event) => setPrice(key, event.target.value)}
                          className={`w-full ${prefix ? 'pl-1' : 'pl-4'} pr-3 py-3 rounded-lg text-lg font-semibold text-navy focus:outline-none`}
                        />
                        {suffix && <span className="pr-4 text-navy/60 text-sm">{suffix}</span>}
                      </div>
                      <span className="block text-xs text-gray-500 mt-1">{help}</span>
                    </label>
                  ))}
                </div>

                <div className="mt-6 rounded-xl bg-sand/60 px-5 py-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-navy/60 mb-1">How the website will say it</p>
                  {previewOk ? (
                    <p className="text-navy">
                      {money(p.hourlyRate)} per hour with a {p.minHours}-hour minimum, so a {p.minHours}-hour cruise is{' '}
                      <strong>{money(minimumPrice(p.minHours, p))}</strong>. Covers {p.includedGuests} guests; the boat holds up
                      to {p.maxGuests}, and guests {extraGuestRange(p)} are {money(p.extraGuestFee)} each. Morning & sunset
                      cruises: {hoursLabel(draft.packages.sunset.minHours)} for{' '}
                      <strong>{money(minimumPrice(draft.packages.sunset.minHours, p))}</strong>.
                    </p>
                  ) : (
                    <p className="text-gray-600 text-sm">Check the numbers above to see the preview.</p>
                  )}
                </div>
              </section>

              <section className="bg-white rounded-2xl shadow-lg border border-navy/10 p-5 sm:p-8">
                <h2 className="text-xl font-bold text-navy mb-1">Packages</h2>
                <p className="text-sm text-gray-600 mb-6">
                  The name shows in the website menu and on the cruise cards. The short description shows under the name on the cards.
                </p>

                <div className="divide-y divide-navy/10">
                  {PACKAGE_ORDER.map(({ key, path }) => {
                    const pkg = draft.packages[key];
                    return (
                      <div key={key} className="py-5 first:pt-0 last:pb-0 grid grid-cols-1 lg:grid-cols-[1fr_1.5fr_auto] gap-4 lg:items-start">
                        <label className="block">
                          <span className="block text-sm font-semibold text-navy mb-1.5">Name</span>
                          <input
                            type="text"
                            value={pkg.name}
                            maxLength={NAME_MAX}
                            onChange={(event) => setPackage(key, 'name', event.target.value)}
                            className="w-full rounded-lg border border-navy/20 px-4 py-3 font-semibold text-navy focus:outline-none focus:ring-2 focus:ring-teal"
                          />
                        </label>
                        <label className="block">
                          <span className="flex justify-between text-sm font-semibold text-navy mb-1.5">
                            Short description
                            <span className="font-normal text-xs text-gray-500">{pkg.tagline.length}/{TAGLINE_MAX}</span>
                          </span>
                          <input
                            type="text"
                            value={pkg.tagline}
                            maxLength={TAGLINE_MAX}
                            onChange={(event) => setPackage(key, 'tagline', event.target.value)}
                            className="w-full rounded-lg border border-navy/20 px-4 py-3 text-gray-700 focus:outline-none focus:ring-2 focus:ring-teal"
                          />
                        </label>
                        <a
                          href={path}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="lg:mt-7 inline-flex items-center justify-center gap-1.5 px-4 py-3 rounded-lg border border-navy/10 text-navy text-sm font-semibold hover:border-coral hover:text-coral transition-colors"
                        >
                          <ExternalLink className="w-4 h-4" />
                          View page
                        </a>
                      </div>
                    );
                  })}
                </div>
              </section>

              <div className="flex justify-end">
                <button
                  onClick={requestSave}
                  disabled={!isDirty || isSaving}
                  className="bg-coral hover:bg-coral/90 text-white px-8 py-3 rounded-full font-semibold text-lg transition-all duration-300 hover:scale-105 disabled:opacity-50 disabled:hover:scale-100 disabled:cursor-not-allowed"
                >
                  {isSaving ? 'Saving...' : isDirty ? 'Save Changes' : 'No changes'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={blocker.state === 'blocked'}
        title="Leave without saving?"
        message="Your changes on this page haven’t been saved yet."
        confirmLabel="Leave without saving"
        danger
        onConfirm={() => blocker.proceed?.()}
        onCancel={() => blocker.reset?.()}
      />

      <ConfirmDialog
        open={confirmOpen}
        title="Update the website?"
        message={
          priceChanges.length
            ? `${priceChanges.join(' · ')}. Every page will show the new prices in about 3 minutes. Remember to change Square too.`
            : 'Your package changes will show on the website in about 3 minutes.'
        }
        confirmLabel="Yes, update the website"
        busy={isSaving}
        onConfirm={save}
        onCancel={() => setConfirmOpen(false)}
      />
    </>
  );
}
