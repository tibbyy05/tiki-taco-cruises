import { useCallback, useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Users, Target, Eye, Timer, Monitor, Smartphone, Tablet, Phone, Trophy, AlertTriangle, MapPin, CalendarCheck, Search, Maximize2, X } from 'lucide-react';
import SEO from '../components/SEO';
import AdminNav from '../components/AdminNav';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';

interface Totals {
  users: number;
  sessions: number;
  pageViews: number;
  avgSessionSeconds: number;
}

interface AnalyticsData {
  range: string;
  granularity?: 'hour' | 'day' | 'month';
  totals: Totals;
  prevTotals?: Totals | null;
  trend: Array<{ date: string; users: number; pageViews: number }>;
  sources: Array<{ source: string; sessions: number; users: number; calls?: number }>;
  pages: Array<{ path: string; pageViews: number; users: number; calls?: number }>;
  devices: Array<{ device: string; users: number }>;
  hours?: Array<{ hour: number; users: number }>;
  locations?: Array<{ country: string; region: string; city: string; users: number }>;
  visitorDetail?: Array<{ country: string; region: string; city: string; source: string; users: number }>;
}

// Shape returned by the search-rankings Netlify function (Google Search Console).
interface RankingQueryRow {
  query: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
  prevPosition: number | null;
}

interface RankingPageRow {
  page: string;
  clicks: number;
  impressions: number;
  position: number;
}

interface RankingsData {
  days: number;
  startDate: string;
  endDate: string;
  queries: RankingQueryRow[];
  pages: RankingPageRow[];
}

// One row per visit session from the tiki_recent_sessions RPC.
interface SessionRow {
  session_id: string;
  started_at: string;
  entry_path: string | null;
  source: string;
  device: string;
  views: number;
  calls: number;
  books?: number;
}

// Paid traffic = ad clicks (cpc/ppc/paid mediums); everything else is
// organic search, direct, referrals, and GBP posts.
const isPaidSource = (source: string) => /cpc|ppc|paid|ads/i.test(source);

// Built-in tracking stores only utm_source: ad URLs arrive tagged as plain
// "google" while organic Google clicks arrive as the referrer "google.com"
// (cross-checked against GA's google/cpc counts). Handles both vocabularies.
const isPaidVisit = (source: string) => {
  const s = source.toLowerCase().trim();
  return s === 'google' || isPaidSource(s);
};

// Owner-friendly names for the visitor-detail total, per active filter.
const FILTER_TOTAL_LABELS = {
  all: 'All Visitors',
  paid: 'Paid Visitors (Ads)',
  other: 'Organic & Direct Visitors',
  hilton: 'Hilton Referral Visitors',
} as const;

const LOC_TOTAL_LABELS = {
  all: '',
  fl: ' · Florida',
  nonfl: ' · Outside Florida',
} as const;

// Translate raw analytics jargon ("google / cpc", "(direct) / (none)") into
// owner-friendly labels. Unknown sources get title-cased with their medium.
const SOURCE_LABELS: Record<string, string> = {
  // Built-in tracking vocabulary (utm_source or referrer domain).
  'google': 'Google Ads',
  'google.com': 'Google Search',
  'bing.com': 'Bing Search',
  'yahoo.com': 'Yahoo Search',
  'duckduckgo.com': 'DuckDuckGo Search',
  'facebook.com': 'Facebook',
  'm.facebook.com': 'Facebook',
  'instagram.com': 'Instagram',
  'l.instagram.com': 'Instagram',
  // Google Analytics vocabulary (source / medium).
  'google / cpc': 'Google Ads',
  'google / organic': 'Google Search',
  'bing / organic': 'Bing Search',
  'yahoo / organic': 'Yahoo Search',
  'duckduckgo / organic': 'DuckDuckGo Search',
  '(direct) / (none)': 'Direct Visit',
  'direct': 'Direct Visit',
  'gbp / post': 'Google Business Profile',
  'google / gbp': 'Google Business Profile',
  'tagassistant.google.com': 'Google Tag Assistant',
  'tagassistant.google.com / referral': 'Google Tag Assistant',
  'chatgpt.com / ai-assistant': 'ChatGPT',
  'chatgpt.com / referral': 'ChatGPT',
  'chatgpt.com': 'ChatGPT',
  'perplexity.ai / referral': 'Perplexity AI',
  '(not set)': 'Unknown',
};

// Domains keep their dots lowercase ("Hilton.com"); plain words title-case.
const titleCase = (s: string) =>
  s.includes('.')
    ? s.charAt(0).toUpperCase() + s.slice(1)
    : s.replace(/\b[a-z]/g, (c) => c.toUpperCase());

const prettySource = (raw: string) => {
  const key = raw.toLowerCase().trim();
  if (SOURCE_LABELS[key]) return SOURCE_LABELS[key];
  if (key.includes('not available') || key.includes('not set')) return 'Unknown';
  const parts = key.split('/').map((p) => p.trim());
  if (parts.length === 2) {
    const [src, medium] = parts;
    // Bare "google" means ad-tagged only in built-in tracking — inside a
    // GA "source / medium" pair it's just the search engine.
    const srcLabel = src === 'google' ? 'Google' : SOURCE_LABELS[src] ?? titleCase(src);
    const mediumLabel = medium === 'referral' ? 'Referral' : medium === 'organic' ? 'Search' : medium === '(none)' ? '' : titleCase(medium);
    return `${srcLabel}${mediumLabel ? ' ' + mediumLabel : ''}`;
  }
  return titleCase(key);
};

// "Fort Lauderdale, Florida" for US visitors; country elsewhere.
const formatLocation = (l: { country: string; region: string; city: string }) => {
  const city = l.city && l.city !== '(not set)' ? l.city : '';
  const region = l.region && l.region !== '(not set)' ? l.region : '';
  if (l.country === 'United States') {
    if (city && region) return `${city}, ${region}`;
    return region || city || 'United States (unknown city)';
  }
  return city ? `${city}, ${l.country}` : l.country || 'Unknown';
};

// Shape returned by the tiki_analytics_summary RPC (self-hosted tracking).
interface SelfHostedSummary {
  totals: { pageViews: number; visitors: number; callClicks: number; bookClicks: number };
  trend: Array<{ date: string; views: number; visitors: number }>;
  pages: Array<{ path: string; views: number; visitors: number; calls: number; books?: number }>;
  sources: Array<{ source: string; views: number; visitors: number; calls: number; books?: number }>;
  devices: Array<{ device: string; visitors: number }>;
  hours?: Array<{ hour: number; visitors: number }>;
}

const fromSelfHosted = (raw: SelfHostedSummary, range: string): AnalyticsData => ({
  range,
  granularity: 'day',
  totals: {
    users: raw.totals.visitors,
    sessions: raw.totals.visitors,
    pageViews: raw.totals.pageViews,
    avgSessionSeconds: 0,
  },
  trend: raw.trend.map((t) => ({ date: t.date, users: t.visitors, pageViews: t.views })),
  sources: raw.sources.map((s) => ({ source: s.source, sessions: s.views, users: s.visitors, calls: s.calls })),
  pages: raw.pages.map((p) => ({ path: p.path, pageViews: p.views, users: p.visitors, calls: p.calls })),
  devices: raw.devices.map((d) => ({ device: d.device, users: d.visitors })),
  hours: raw.hours?.map((h) => ({ hour: h.hour, users: h.visitors })),
});

type LoadState = 'loading' | 'ready' | 'not-configured' | 'error';

const RANGE_OPTIONS = [
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: '7', label: 'Last 7 Days' },
  { key: '30', label: 'Last 30 Days' },
  { key: '90', label: 'Last 90 Days' },
  { key: 'all', label: 'All Time' },
];

// Expanded-chart modal windows (capped at 30 days).
const EXPAND_RANGE_OPTIONS = RANGE_OPTIONS.filter((o) => ['today', 'yesterday', '7', '30'].includes(o.key));

const CHART_MODES = [
  { key: 'bar', label: 'Bars' },
  { key: 'line', label: 'Line' },
  { key: 'both', label: 'Both' },
] as const;

// Days window used for the self-hosted call tracking RPC per range.
const RANGE_TO_RPC_DAYS: Record<string, number> = {
  today: 1,
  yesterday: 2,
  '7': 7,
  '30': 30,
  '90': 90,
  all: 3650,
};

const formatDuration = (seconds: number) => {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
};

const prettyPath = (path: string) => (path === '/' ? 'Home Page' : path);

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// GA and the self-hosted RPC both omit days with zero traffic, so a "last 30
// days" trend can come back with fewer bars. Zero-fill to the full window
// (dates are YYYYMMDD in America/New_York for both sources).
const padTrendDays = (trend: AnalyticsData['trend'], days: number): AnalyticsData['trend'] => {
  const byDate = new Map(trend.map((d) => [d.date, d]));
  const out: AnalyticsData['trend'] = [];
  const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/New_York' }));
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const key = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    out.push(byDate.get(key) ?? { date: key, users: 0, pageViews: 0 });
  }
  return out;
};

// Ranges whose daily trend should always span the full window.
const RANGE_TREND_DAYS: Record<string, number> = { '7': 7, '30': 30, '90': 90 };

const formatTrendLabel = (value: string, granularity: 'hour' | 'day' | 'month') => {
  if (granularity === 'hour') {
    const h = Number(value.slice(8, 10));
    if (Number.isNaN(h)) return value;
    const ampm = h >= 12 ? 'PM' : 'AM';
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${h12}${ampm}`;
  }
  if (granularity === 'month') {
    // YYYYMM from GA's yearMonth dimension
    const m = Number(value.slice(4, 6));
    return m >= 1 && m <= 12 ? `${MONTH_NAMES[m - 1]} ${value.slice(2, 4)}` : value;
  }
  return `${Number(value.slice(4, 6))}/${Number(value.slice(6, 8))}`;
};

const DEVICE_ICONS: Record<string, typeof Monitor> = {
  desktop: Monitor,
  mobile: Smartphone,
  tablet: Tablet,
};

function Delta({ current, previous, suffix }: { current: number; previous: number | undefined; suffix?: string }) {
  if (previous === undefined || previous <= 0) return null;
  const pct = Math.round(((current - previous) / previous) * 100);
  if (pct === 0) {
    return <span className="text-xs font-semibold text-gray-400 ml-2">±0%</span>;
  }
  const up = pct > 0;
  return (
    <span className={`text-xs font-bold ml-2 ${up ? 'text-green-600' : 'text-red-500'}`}>
      {up ? '▲' : '▼'} {Math.abs(pct)}%{suffix ?? ''}
    </span>
  );
}

function TrendChart({
  trend,
  granularity,
  showLabels,
  mode = 'bar',
  large = false,
}: {
  trend: AnalyticsData['trend'];
  granularity: 'hour' | 'day' | 'month';
  showLabels: boolean;
  mode?: 'bar' | 'line' | 'both';
  large?: boolean;
}) {
  if (trend.length === 0) {
    return <p className="text-sm text-gray-500 py-10 text-center">No traffic recorded yet in this period.</p>;
  }
  // The large variant renders the same data on a bigger canvas with finer
  // proportions (more x labels, relatively smaller text) for the modal.
  const w = large ? 1400 : 800;
  const h = large ? 520 : 260;
  const fs = large ? 13 : 10;
  const pad = large ? { top: 36, right: 12, bottom: 42, left: 56 } : { top: 24, right: 8, bottom: 28, left: 34 };
  const plotH = h - pad.top - pad.bottom;
  const max = Math.max(...trend.map((d) => d.users), 1);
  // Round the axis ceiling to a friendly number
  const step = Math.max(1, Math.pow(10, Math.floor(Math.log10(max))) / 2);
  const axisMax = Math.ceil(max / step) * step;
  const barW = (w - pad.left - pad.right) / trend.length;
  const xLabelEvery = Math.max(1, Math.ceil(trend.length / (large ? 31 : 12)));
  // Labels on: every bar (thinned when bars are too narrow to fit numbers).
  // Labels off: peak bar only.
  const valueEvery = showLabels ? (trend.length <= 31 ? 1 : Math.ceil(trend.length / 28)) : Infinity;
  const maxIndex = trend.reduce((mi, d, i) => (d.users > trend[mi].users ? i : mi), 0);
  const gridLines = [0.25, 0.5, 0.75, 1];

  return (
    <div className={large ? "" : "overflow-x-auto -mx-1 px-1"}>
    <svg viewBox={`0 0 ${w} ${h}`} className={`w-full h-auto ${large ? "" : "min-w-[600px] sm:min-w-0"}`} role="img" aria-label="Visitors over time">
      {/* Y-axis gridlines + labels */}
      {gridLines.map((f) => {
        const y = pad.top + plotH * (1 - f);
        return (
          <g key={f}>
            <line x1={pad.left} x2={w - pad.right} y1={y} y2={y} stroke="#0a192f" strokeOpacity="0.08" strokeDasharray="4 4" />
            <text x={pad.left - 6} y={y + 4} textAnchor="end" fontSize={fs} className="fill-navy/50">
              {Math.round(axisMax * f).toLocaleString()}
            </text>
          </g>
        );
      })}
      <line x1={pad.left} x2={w - pad.right} y1={pad.top + plotH} y2={pad.top + plotH} stroke="#0a192f" strokeOpacity="0.2" />

      {trend.map((d, i) => {
        const barH = Math.max(2, (plotH * d.users) / axisMax);
        const x = pad.left + i * barW;
        const y = pad.top + plotH - barH;
        const showValue = d.users > 0 && (i === maxIndex || (Number.isFinite(valueEvery) && i % valueEvery === 0));
        return (
          <g key={d.date}>
            {mode !== 'line' && (
              <rect
                x={x + barW * 0.15}
                y={y}
                width={barW * 0.7}
                height={barH}
                rx={Math.min(4, barW * 0.2)}
                className="fill-teal hover:fill-coral transition-colors"
              >
                <title>{`${formatTrendLabel(d.date, granularity)} — ${d.users} visitors, ${d.pageViews} page views`}</title>
              </rect>
            )}
            {showValue && (
              <text
                x={x + barW / 2}
                y={y - (mode === 'bar' ? 5 : 9) * (large ? 1.5 : 1)}
                textAnchor="middle"
                fontSize={fs}
                fontWeight="700"
                className="fill-navy"
              >
                {d.users.toLocaleString()}
              </text>
            )}
            {i % xLabelEvery === 0 && (
              <text x={x + barW / 2} y={h - 10} textAnchor="middle" fontSize={fs} className="fill-navy/60">
                {formatTrendLabel(d.date, granularity)}
              </text>
            )}
          </g>
        );
      })}

      {/* Line overlay drawn after bars so it sits on top */}
      {mode !== 'bar' && (
        <>
          <polyline
            points={trend
              .map((d, i) => `${pad.left + i * barW + barW / 2},${pad.top + plotH - Math.max(2, (plotH * d.users) / axisMax)}`)
              .join(' ')}
            fill="none"
            stroke="#FF6B6B"
            strokeWidth={large ? 3.5 : 2.5}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {trend.map((d, i) => (
            <circle
              key={d.date}
              cx={pad.left + i * barW + barW / 2}
              cy={pad.top + plotH - Math.max(2, (plotH * d.users) / axisMax)}
              r={large ? 5 : 3.5}
              fill="#FF6B6B"
              stroke="#fff"
              strokeWidth={large ? 2 : 1.5}
            >
              <title>{`${formatTrendLabel(d.date, granularity)} — ${d.users} visitors, ${d.pageViews} page views`}</title>
            </circle>
          ))}
        </>
      )}
    </svg>
    </div>
  );
}

// Visitors by hour of day (0-23, Eastern) aggregated over the selected range.
// All 24 hours always render; the busiest hour is highlighted in coral.
function BusyHoursChart({ hours }: { hours: Array<{ hour: number; users: number }> }) {
  const byHour = new Map(hours.map((d) => [d.hour, d.users]));
  const full = Array.from({ length: 24 }, (_, hour) => ({ hour, users: byHour.get(hour) ?? 0 }));
  if (full.every((d) => d.users === 0)) {
    return <p className="text-sm text-gray-500 py-10 text-center">No traffic recorded yet in this period.</p>;
  }
  const w = 800;
  const h = 240;
  const pad = { top: 24, right: 8, bottom: 28, left: 34 };
  const plotH = h - pad.top - pad.bottom;
  const max = Math.max(...full.map((d) => d.users), 1);
  const step = Math.max(1, Math.pow(10, Math.floor(Math.log10(max))) / 2);
  const axisMax = Math.ceil(max / step) * step;
  const barW = (w - pad.left - pad.right) / 24;
  const maxIndex = full.reduce((mi, d, i) => (d.users > full[mi].users ? i : mi), 0);
  const gridLines = [0.25, 0.5, 0.75, 1];
  const hourLabel = (hour: number) => {
    const h12 = hour % 12 === 0 ? 12 : hour % 12;
    return `${h12}${hour >= 12 ? 'PM' : 'AM'}`;
  };

  return (
    <div className="overflow-x-auto -mx-1 px-1">
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto min-w-[600px] sm:min-w-0" role="img" aria-label="Visitors by hour of day">
      {gridLines.map((f) => {
        const y = pad.top + plotH * (1 - f);
        return (
          <g key={f}>
            <line x1={pad.left} x2={w - pad.right} y1={y} y2={y} stroke="#0a192f" strokeOpacity="0.08" strokeDasharray="4 4" />
            <text x={pad.left - 6} y={y + 4} textAnchor="end" fontSize="10" className="fill-navy/50">
              {Math.round(axisMax * f).toLocaleString()}
            </text>
          </g>
        );
      })}
      <line x1={pad.left} x2={w - pad.right} y1={pad.top + plotH} y2={pad.top + plotH} stroke="#0a192f" strokeOpacity="0.2" />

      {full.map((d, i) => {
        const barH = Math.max(2, (plotH * d.users) / axisMax);
        const x = pad.left + i * barW;
        const y = pad.top + plotH - barH;
        return (
          <g key={d.hour}>
            <rect
              x={x + barW * 0.15}
              y={y}
              width={barW * 0.7}
              height={barH}
              rx={Math.min(4, barW * 0.2)}
              className={`${i === maxIndex ? 'fill-coral' : 'fill-teal'} hover:fill-coral transition-colors`}
            >
              <title>{`${hourLabel(d.hour)} — ${d.users} ${d.users === 1 ? 'visitor' : 'visitors'}`}</title>
            </rect>
            {d.users > 0 && (
              <text x={x + barW / 2} y={y - 5} textAnchor="middle" fontSize="10" fontWeight="700" className="fill-navy">
                {d.users.toLocaleString()}
              </text>
            )}
            <text x={x + barW / 2} y={h - 8} textAnchor="middle" fontSize="9" className="fill-navy/60">
              {hourLabel(d.hour)}
            </text>
          </g>
        );
      })}
    </svg>
    </div>
  );
}

function ShareBar({ value, max }: { value: number; max: number }) {
  return (
    <div className="h-2 rounded-full bg-navy/10 w-full min-w-[80px]">
      <div
        className="h-2 rounded-full bg-teal"
        style={{ width: `${Math.max(3, Math.round((value / Math.max(max, 1)) * 100))}%` }}
      />
    </div>
  );
}

// "#3.2" plus which Google results page that lands on (1–10 = page 1).
function RankCell({ position }: { position: number }) {
  const serpPage = Math.max(1, Math.ceil(position / 10));
  const chip =
    serpPage === 1 ? 'bg-teal/15 text-teal' : serpPage === 2 ? 'bg-amber-100 text-amber-600' : 'bg-navy/10 text-navy/50';
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap">
      <span className="font-bold text-navy">#{position}</span>
      <span className={`text-[0.65rem] font-bold px-2 py-0.5 rounded-full ${chip}`}>Page {serpPage}</span>
    </span>
  );
}

const fmtRankDate = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

type RankSortKey = 'query' | 'position' | 'change' | 'impressions' | 'clicks';

function SearchRankings({ range }: { range: string }) {
  const { session } = useAuth();
  const [state, setState] = useState<'loading' | 'ready' | 'not-configured' | 'error' | 'hidden'>('loading');
  const [data, setData] = useState<RankingsData | null>(null);
  const [view, setView] = useState<'queries' | 'pages'>('queries');
  const [filter, setFilter] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [sort, setSort] = useState<{ key: RankSortKey; dir: 1 | -1 }>({ key: 'impressions', dir: -1 });

  useEffect(() => {
    if (!session?.access_token) return;
    let cancelled = false;
    (async () => {
      setState('loading');
      try {
        const get = (token: string) =>
          fetch(`/.netlify/functions/search-rankings?range=${range}`, {
            headers: { Authorization: `Bearer ${token}` },
          });
        let res = await get(session.access_token);
        if (res.status === 401) {
          // Access token may have expired in the background — refresh and retry once.
          const { data: fresh } = await supabase.auth.refreshSession();
          if (fresh.session?.access_token) res = await get(fresh.session.access_token);
        }
        if (cancelled) return;
        if (res.status === 501) return setState('not-configured');
        if (!res.ok) return setState('error');
        const body = (await res.json()) as RankingsData;
        if (!cancelled) {
          setData(body);
          setState('ready');
        }
      } catch {
        // Local dev has no Netlify functions (fetch returns the SPA shell) — hide the card.
        if (!cancelled) setState('hidden');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [range, session?.access_token]);

  if (state === 'hidden') return null;

  const card = (children: React.ReactNode) => (
    <div className="bg-white rounded-2xl shadow-lg border border-navy/10 p-5 sm:p-6">{children}</div>
  );
  const header = (
    <div>
      <h2 className="text-lg font-bold text-navy inline-flex items-center gap-2">
        <Search className="w-4 h-4 text-coral" /> Where You Rank on Google
      </h2>
      <p className="text-sm text-gray-500 mt-0.5">
        Your average spot in Google results for each search phrase — #1–10 is page 1.
        {data ? ` ${fmtRankDate(data.startDate)} – ${fmtRankDate(data.endDate)} · ` : ' '}
        Google Search Console (runs ~2 days behind).
      </p>
    </div>
  );

  if (state === 'loading') return card(<>{header}<p className="text-sm text-gray-500 mt-4">Loading search rankings…</p></>);
  if (state === 'error')
    return card(<>{header}<p className="text-sm text-gray-600 mt-4">Google rankings aren’t available right now. They’ll show here again once Google reconnects.</p></>);
  if (state === 'not-configured')
    return card(
      <>
        {header}
        <p className="text-sm text-gray-600 mt-4">
          One-time setup needed: in Google Search Console → Settings → Users and permissions, add the
          analytics service account email (the same one Google Analytics uses) with Restricted access.
          Rankings will appear here automatically after that.
        </p>
      </>
    );
  if (!data) return null;

  const needle = filter.trim().toLowerCase();
  const sortBy = (key: RankSortKey) =>
    setSort((s) =>
      s.key === key
        ? { key, dir: s.dir === 1 ? -1 : 1 }
        : { key, dir: key === 'query' || key === 'position' ? 1 : -1 }
    );
  const arrow = (key: RankSortKey) => (sort.key === key ? (sort.dir === 1 ? ' ▲' : ' ▼') : '');
  const th = (key: RankSortKey, label: string, align = 'text-right') => (
    <th className={`py-2 px-3 font-semibold ${align}`}>
      <button onClick={() => sortBy(key)} className="hover:text-coral">{label}{arrow(key)}</button>
    </th>
  );

  const queryRows = data.queries
    .filter((r) => !needle || r.query.includes(needle))
    .sort((a, b) => {
      const val = (r: RankingQueryRow) =>
        sort.key === 'query' ? r.query
        : sort.key === 'position' ? r.position
        : sort.key === 'change' ? (r.prevPosition != null ? r.prevPosition - r.position : -Infinity)
        : sort.key === 'impressions' ? r.impressions
        : r.clicks;
      const av = val(a); const bv = val(b);
      const cmp = typeof av === 'number' ? (av as number) - (bv as number) : String(av).localeCompare(String(bv));
      return cmp * sort.dir;
    });
  const pageRows = data.pages
    .filter((r) => !needle || r.page.toLowerCase().includes(needle))
    .sort((a, b) => b.impressions - a.impressions);

  const rowCount = view === 'queries' ? queryRows.length : pageRows.length;
  const visibleQueries = expanded ? queryRows : queryRows.slice(0, 25);
  const visiblePages = expanded ? pageRows : pageRows.slice(0, 25);

  return card(
    <>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        {header}
        <div className="flex items-center gap-1 bg-sand/60 rounded-full p-1">
          {(['queries', 'pages'] as const).map((v) => (
            <button
              key={v}
              onClick={() => { setView(v); setExpanded(false); }}
              className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors ${
                view === v ? 'bg-white text-navy shadow' : 'text-navy/60'
              }`}
            >
              {v === 'queries' ? 'Search Terms' : 'By Page'}
            </button>
          ))}
        </div>
      </div>

      <div className="relative mb-4 max-w-md">
        <Search className="w-4 h-4 text-navy/40 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="search"
          value={filter}
          onChange={(e) => { setFilter(e.target.value); setExpanded(false); }}
          placeholder="Search a phrase, e.g. fort lauderdale pontoon"
          className="w-full pl-9 pr-4 py-2.5 rounded-full text-sm text-navy bg-sand/40 border border-navy/15 focus:outline-none focus:ring-2 focus:ring-teal placeholder:text-navy/40"
        />
      </div>

      {rowCount === 0 ? (
        <p className="text-sm text-gray-500">
          {needle
            ? `Nothing matched “${filter.trim()}” — Google hasn’t shown the site for that phrase in this period.`
            : 'No Google Search data recorded for this period yet.'}
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[560px]">
            <thead>
              <tr className="text-left text-navy/60 border-b border-navy/10">
                {view === 'queries' ? (
                  <>
                    {th('query', 'Search Phrase', 'text-left pr-3 pl-0')}
                    {th('position', 'Google Rank', 'text-left')}
                    {th('change', 'Change')}
                    {th('impressions', 'Times Shown')}
                    {th('clicks', 'Clicks')}
                  </>
                ) : (
                  <>
                    <th className="py-2 pr-3 font-semibold">Page</th>
                    <th className="py-2 px-3 font-semibold text-left">Google Rank</th>
                    <th className="py-2 px-3 font-semibold text-right">Times Shown</th>
                    <th className="py-2 pl-3 font-semibold text-right">Clicks</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {view === 'queries'
                ? visibleQueries.map((r) => {
                    const delta = r.prevPosition != null ? Math.round((r.prevPosition - r.position) * 10) / 10 : null;
                    return (
                      <tr key={r.query} className="border-b border-navy/5 last:border-0">
                        <td className="py-2.5 pr-3 text-gray-700">{r.query}</td>
                        <td className="py-2.5 px-3"><RankCell position={r.position} /></td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          {delta === null ? (
                            <span className="text-xs font-semibold text-gray-400">new</span>
                          ) : delta === 0 ? (
                            <span className="text-xs font-semibold text-gray-400">±0</span>
                          ) : (
                            <span className={`text-xs font-bold ${delta > 0 ? 'text-green-600' : 'text-red-500'}`}>
                              {delta > 0 ? '▲' : '▼'} {Math.abs(delta)}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right text-navy/70">{r.impressions.toLocaleString()}</td>
                        <td className={`py-2.5 pl-3 text-right font-semibold ${r.clicks > 0 ? 'text-coral' : 'text-gray-400'}`}>
                          {r.clicks > 0 ? r.clicks.toLocaleString() : '—'}
                        </td>
                      </tr>
                    );
                  })
                : visiblePages.map((r) => (
                    <tr key={r.page} className="border-b border-navy/5 last:border-0">
                      <td className="py-2.5 pr-3 text-gray-700">{prettyPath(r.page)}</td>
                      <td className="py-2.5 px-3"><RankCell position={r.position} /></td>
                      <td className="py-2.5 px-3 text-right text-navy/70">{r.impressions.toLocaleString()}</td>
                      <td className={`py-2.5 pl-3 text-right font-semibold ${r.clicks > 0 ? 'text-coral' : 'text-gray-400'}`}>
                        {r.clicks > 0 ? r.clicks.toLocaleString() : '—'}
                      </td>
                    </tr>
                  ))}
            </tbody>
          </table>
          {rowCount > 25 && (
            <button
              onClick={() => setExpanded((v) => !v)}
              className="mt-3 w-full text-center text-sm font-semibold text-teal hover:text-coral transition-colors py-2"
            >
              {expanded ? 'Show top 25' : `View all ${rowCount} ${view === 'queries' ? 'phrases' : 'pages'}`}
            </button>
          )}
        </div>
      )}
      <p className="text-xs text-gray-400 mt-3">
        Rank is the average position across everyone who searched · “Times Shown” = impressions in Google results ·
        Change compares the previous period of equal length.
      </p>
    </>
  );
}

export default function AdminAnalytics() {
  const { user, session } = useAuth();
  const [range, setRange] = useState('30');
  const [state, setState] = useState<LoadState>('loading');
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [dataSource, setDataSource] = useState<'ga' | 'self'>('ga');
  // True when Google Analytics errored and we fell back to the site's own counts.
  const [gaUnavailable, setGaUnavailable] = useState(false);
  const [selfCalls, setSelfCalls] = useState<SelfHostedSummary | null>(null);
  const [sessionLog, setSessionLog] = useState<SessionRow[] | null>(null);
  const [detailFilter, setDetailFilter] = useState<'all' | 'paid' | 'other' | 'hilton'>('all');
  const [detailLoc, setDetailLoc] = useState<'all' | 'fl' | 'nonfl'>('all');
  const [detailView, setDetailView] = useState<'list' | 'chart'>('list');
  const [detailExpanded, setDetailExpanded] = useState(false);
  const [detailSort, setDetailSort] = useState<{ key: 'location' | 'paid' | 'users'; dir: 1 | -1 }>({
    key: 'users',
    dir: -1,
  });

  // Expanded chart modal: its own range (capped at 30 days) and chart style.
  const [chartExpanded, setChartExpanded] = useState(false);
  const [expandMode, setExpandMode] = useState<'bar' | 'line' | 'both'>('bar');
  const [expandRange, setExpandRange] = useState('30');
  const [expandTrend, setExpandTrend] = useState<{
    trend: AnalyticsData['trend'];
    granularity: 'hour' | 'day' | 'month';
  } | null>(null);

  // Busiest Hours has its own range filter; null = follow the master dropdown.
  const [hoursRange, setHoursRange] = useState<string | null>(null);
  const [hoursData, setHoursData] = useState<Array<{ hour: number; users: number }> | null>(null);

  // Self-hosted call/page tracking (tiki_page_views). In GA mode it supplies
  // the call-click layer; standalone it's the full fallback dashboard.
  const fetchSelfSummary = useCallback(async (days: number): Promise<SelfHostedSummary | null> => {
    const { data: raw, error } = await supabase.rpc('tiki_analytics_summary', { days });
    return error || !raw ? null : (raw as SelfHostedSummary);
  }, []);

  const load = useCallback(async () => {
    if (!session?.access_token) return;
    setState('loading');

    const rpcDays = RANGE_TO_RPC_DAYS[range] ?? 28;
    const selfPromise = fetchSelfSummary(rpcDays);

    // Per-session visitor log for single-day views.
    if (range === 'today' || range === 'yesterday') {
      supabase
        .rpc('tiki_recent_sessions', { day_offset: range === 'today' ? 0 : 1 })
        .then(({ data: log, error }) => setSessionLog(error || !log ? null : (log as SessionRow[])));
    } else {
      setSessionLog(null);
    }

    let gaFailed = false;
    try {
      let res = await fetch(`/.netlify/functions/analytics?range=${range}`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (res.status === 401) {
        // Access token may have expired in the background — refresh and retry once.
        const { data: fresh } = await supabase.auth.refreshSession();
        if (fresh.session?.access_token) {
          res = await fetch(`/.netlify/functions/analytics?range=${range}`, {
            headers: { Authorization: `Bearer ${fresh.session.access_token}` },
          });
        }
      }
      if (res.ok) {
        const body = (await res.json()) as AnalyticsData;
        setData(body);
        setDataSource('ga');
        setGaUnavailable(false);
        setSelfCalls(await selfPromise);
        setState('ready');
        return;
      }
      if (res.status !== 501) gaFailed = true;
    } catch {
      // Local dev has no Netlify functions — fall through to self-hosted.
    }

    // Fallback: self-hosted only, with a doubled window for deltas.
    const current = await selfPromise;
    if (!current) {
      setState(gaFailed ? 'error' : 'not-configured');
      return;
    }
    setGaUnavailable(gaFailed);
    const doubled = await fetchSelfSummary(rpcDays * 2);
    const shaped = fromSelfHosted(current, range);
    if (doubled) {
      shaped.prevTotals = {
        users: Math.max(0, doubled.totals.visitors - current.totals.visitors),
        sessions: Math.max(0, doubled.totals.visitors - current.totals.visitors),
        pageViews: Math.max(0, doubled.totals.pageViews - current.totals.pageViews),
        avgSessionSeconds: 0,
      };
    }
    setData(shaped);
    setSelfCalls(current);
    setDataSource('self');
    setState('ready');
  }, [range, session?.access_token, fetchSelfSummary]);

  useEffect(() => {
    load();
  }, [load]);

  // Trend data for the expanded chart. Reuses the page's data when the modal
  // range matches; otherwise fetches that window (GA first, self-hosted fallback).
  useEffect(() => {
    if (!chartExpanded) return;
    // Zero-fill daily trends so e.g. "Last 30 Days" always shows 30 bars.
    const shape = (trend: AnalyticsData['trend'], granularity: 'hour' | 'day' | 'month') => ({
      trend: granularity === 'day' && RANGE_TREND_DAYS[expandRange] ? padTrendDays(trend, RANGE_TREND_DAYS[expandRange]) : trend,
      granularity,
    });
    if (expandRange === range && data) {
      setExpandTrend(shape(data.trend, data.granularity ?? 'day'));
      return;
    }
    let cancelled = false;
    setExpandTrend(null);
    (async () => {
      try {
        const res = await fetch(`/.netlify/functions/analytics?range=${expandRange}`, {
          headers: { Authorization: `Bearer ${session?.access_token ?? ''}` },
        });
        if (res.ok) {
          const body = (await res.json()) as AnalyticsData;
          if (!cancelled) setExpandTrend(shape(body.trend, body.granularity ?? 'day'));
          return;
        }
      } catch {
        // Local dev has no Netlify functions — fall through to self-hosted.
      }
      const raw = await fetchSelfSummary(RANGE_TO_RPC_DAYS[expandRange] ?? 30);
      if (!cancelled) {
        setExpandTrend(shape(raw ? fromSelfHosted(raw, expandRange).trend : [], 'day'));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [chartExpanded, expandRange, range, data, session?.access_token, fetchSelfSummary]);

  // Hourly data for Busiest Hours. Follows the master range until its own
  // dropdown is used; off-master ranges fetch GA first, self-hosted fallback.
  const effectiveHoursRange = hoursRange ?? range;
  useEffect(() => {
    if (effectiveHoursRange === range) {
      setHoursData(data?.hours ?? null);
      return;
    }
    let cancelled = false;
    setHoursData(null);
    (async () => {
      try {
        const res = await fetch(`/.netlify/functions/analytics?range=${effectiveHoursRange}`, {
          headers: { Authorization: `Bearer ${session?.access_token ?? ''}` },
        });
        if (res.ok) {
          const body = (await res.json()) as AnalyticsData;
          if (!cancelled) setHoursData(body.hours ?? []);
          return;
        }
      } catch {
        // Local dev has no Netlify functions — fall through to self-hosted.
      }
      const raw = await fetchSelfSummary(RANGE_TO_RPC_DAYS[effectiveHoursRange] ?? 30);
      if (!cancelled) setHoursData(raw?.hours?.map((h) => ({ hour: h.hour, users: h.visitors })) ?? []);
    })();
    return () => {
      cancelled = true;
    };
  }, [effectiveHoursRange, range, data, session?.access_token, fetchSelfSummary]);

  // Close the expanded chart with Escape.
  useEffect(() => {
    if (!chartExpanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setChartExpanded(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [chartExpanded]);

  if (!user) {
    return <Navigate to="/admin" replace />;
  }

  const callClicks = selfCalls?.totals.callClicks;
  const bookClicks = selfCalls?.totals.bookClicks;
  const callRate =
    data && callClicks !== undefined && data.totals.users > 0
      ? `${((callClicks / data.totals.users) * 100).toFixed(1)}%`
      : null;
  const bookRate =
    data && bookClicks !== undefined && data.totals.users > 0
      ? `${((bookClicks / data.totals.users) * 100).toFixed(1)}%`
      : null;
  const totalLeads = selfCalls ? (callClicks ?? 0) + (bookClicks ?? 0) : undefined;

  const callsByPath = new Map((selfCalls?.pages ?? []).map((p) => [p.path, p.calls]));
  const booksByPath = new Map((selfCalls?.pages ?? []).map((p) => [p.path, p.books ?? 0]));
  const callSources = (selfCalls?.sources ?? []).filter((s) => s.calls > 0);

  // Merge source rows whose display label is identical (e.g. "(not set)" and
  // "(data not available)" both read as "Unknown").
  const mergedSources = (() => {
    const map = new Map<string, { source: string; label: string; sessions: number; users: number; raws: string[] }>();
    (data?.sources ?? []).forEach((s) => {
      const label = prettySource(s.source);
      const entry = map.get(label);
      if (entry) {
        entry.sessions += s.sessions;
        entry.users += s.users;
        entry.raws.push(s.source);
      } else {
        map.set(label, { source: s.source, label, sessions: s.sessions, users: s.users, raws: [s.source] });
      }
    });
    return [...map.values()].sort((a, b) => b.sessions - a.sessions);
  })();

  const maxSourceSessions = Math.max(...mergedSources.map((s) => s.sessions), 1);
  const maxPageViews = Math.max(...(data?.pages.map((p) => p.pageViews) ?? [0]), 1);
  const totalDeviceUsers = (data?.devices ?? []).reduce((sum, d) => sum + d.users, 0);

  // Content scoreboard: pages ranked by what they produce.
  const scoreboard = (data?.pages ?? [])
    .map((p) => {
      const calls = p.calls ?? callsByPath.get(p.path) ?? (selfCalls ? 0 : undefined);
      const books = booksByPath.get(p.path) ?? (selfCalls ? 0 : undefined);
      return {
        ...p,
        calls,
        books,
        callRate: calls !== undefined && p.users > 0 ? (calls / p.users) * 100 : undefined,
      };
    })
    .sort((a, b) => ((b.calls ?? 0) + (b.books ?? 0)) - ((a.calls ?? 0) + (a.books ?? 0)) || b.pageViews - a.pageViews);
  const bestCallRate = Math.max(...scoreboard.map((r) => (r.calls ? r.callRate ?? 0 : 0)), 0);

  return (
    <>
      <SEO
        title="Website Stats | Tiki Taco Cruises Admin"
        description="Traffic analytics for Tiki Taco Cruises."
        noindex={true}
      />
      <div className="min-h-screen bg-sand px-4 py-6 sm:py-10 lg:pl-72 lg:pr-8">
        <div className="max-w-6xl mx-auto lg:mx-0 lg:max-w-[1400px]">
          <AdminNav
            title="Website Stats"
            actions={
              <label className="flex items-center gap-3">
                <span className="text-base font-semibold text-navy whitespace-nowrap">
                  Show data from:
                </span>
                <select
                  value={range}
                  onChange={(e) => setRange(e.target.value)}
                  className="px-5 py-3 rounded-full text-base font-semibold text-navy bg-white border border-navy/20 hover:border-coral focus:outline-none focus:ring-2 focus:ring-teal cursor-pointer min-h-[48px]"
                >
                  {RANGE_OPTIONS.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
            }
          />

          {state === 'loading' && (
            <div className="text-center text-navy py-16">Loading analytics…</div>
          )}

          {state === 'error' && (
            <div className="rounded-lg border border-coral/30 bg-coral/10 text-coral px-4 py-3">
              Couldn’t load your website stats right now. Please refresh the page in a minute.
              If it keeps happening, let Ai-genda know.
            </div>
          )}

          {state === 'not-configured' && (
            <div className="bg-white rounded-2xl shadow-lg border border-navy/10 p-6 sm:p-8 max-w-3xl text-center">
              <div className="text-5xl mb-4" aria-hidden="true">📊</div>
              <h2 className="text-3xl font-bold text-navy mb-3">Analytics Coming Soon</h2>
              <p className="text-gray-700 max-w-md mx-auto">
                Traffic stats — visitors, page views, call clicks, and where they come from —
                will appear here once tracking is connected. The site is already collecting
                data with Google Analytics in the meantime.
              </p>
            </div>
          )}

          {state === 'ready' && data && (
            <div className="space-y-6">
              {gaUnavailable && (
                <div className="rounded-lg border border-navy/15 bg-white text-gray-700 px-4 py-3 text-sm">
                  Google Analytics isn’t responding right now, so this page is showing the website’s own
                  visitor and call counts. Some details (time on site, locations) will come back once
                  Google reconnects.
                </div>
              )}
              {/* Stat cards with period-over-period deltas */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5 lg:gap-4">
                <StatCard icon={Users} label="Visitors" value={data.totals.users.toLocaleString()} note="different people who came to the site">
                  <Delta current={data.totals.users} previous={data.prevTotals?.users} />
                </StatCard>
                <StatCard
                  icon={Target}
                  label="Total Leads"
                  value={totalLeads !== undefined ? totalLeads.toLocaleString() : '—'}
                  note={totalLeads === undefined ? 'setup pending' : 'call taps + booking calendar opens'}
                />
                <StatCard icon={Eye} label="Pages Viewed" value={data.totals.pageViews.toLocaleString()} note="total pages people opened">
                  <Delta current={data.totals.pageViews} previous={data.prevTotals?.pageViews} />
                </StatCard>
                <StatCard
                  icon={Timer}
                  label="Time on Site"
                  value={dataSource === 'ga' ? formatDuration(data.totals.avgSessionSeconds) : '—'}
                  note="average length of a visit"
                >
                  {dataSource === 'ga' && (
                    <Delta current={data.totals.avgSessionSeconds} previous={data.prevTotals?.avgSessionSeconds} />
                  )}
                </StatCard>
                <StatCard
                  icon={Phone}
                  label="Phone Calls"
                  value={callClicks !== undefined ? callClicks.toLocaleString() : '—'}
                  note={
                    callClicks === undefined ? 'setup pending'
                    : callClicks > 0 && callSources.length > 0
                      ? `from ${callSources.map((s) => `${prettySource(s.source)} (${s.calls})`).join(', ')}`
                      : 'taps on “Call to Book”'
                  }
                />
                <StatCard
                  icon={Phone}
                  label="Call Rate"
                  value={callRate ?? '—'}
                  note={callClicks === undefined ? 'setup pending' : 'share of visitors who tapped “Call to Book”'}
                />
                <StatCard
                  icon={CalendarCheck}
                  label="Booking Opens"
                  value={selfCalls ? selfCalls.totals.bookClicks.toLocaleString() : '—'}
                  note={selfCalls ? 'people who opened the booking calendar' : 'setup pending'}
                />
                <StatCard
                  icon={CalendarCheck}
                  label="Booking Rate"
                  value={bookRate ?? '—'}
                  note={bookClicks === undefined ? 'setup pending' : 'share of visitors who opened the booking calendar'}
                />
              </div>

              {/* Trend */}
              <div className="bg-white rounded-2xl shadow-lg border border-navy/10 p-5 sm:p-6">
                <div className="flex items-center justify-between gap-3 mb-4">
                  <h2 className="text-lg font-bold text-navy">
                    {data.granularity === 'hour'
                      ? 'Visitors by Hour'
                      : data.granularity === 'month'
                        ? 'Monthly Visitors'
                        : 'Daily Visitors'}
                  </h2>
                  <button
                    onClick={() => {
                      setExpandRange(EXPAND_RANGE_OPTIONS.some((o) => o.key === range) ? range : '30');
                      setChartExpanded(true);
                    }}
                    aria-label="Expand chart"
                    className="flex items-center gap-2 px-4 py-2 rounded-full text-sm font-semibold text-navy border border-navy/20 hover:border-coral hover:text-coral transition-colors"
                  >
                    <Maximize2 className="w-4 h-4" />
                    Expand
                  </button>
                </div>
                <TrendChart
                  trend={
                    (data.granularity ?? 'day') === 'day' && RANGE_TREND_DAYS[range]
                      ? padTrendDays(data.trend, RANGE_TREND_DAYS[range])
                      : data.trend
                  }
                  granularity={data.granularity ?? 'day'}
                  showLabels
                />
              </div>

              {/* Busiest hours — visitors by hour of day, own range filter */}
              {data.hours && (
                <div className="bg-white rounded-2xl shadow-lg border border-navy/10 p-5 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                    <div className="flex items-baseline gap-3">
                      <h2 className="text-lg font-bold text-navy">Busiest Hours</h2>
                      <span className="text-xs text-gray-500">visitors by hour of day (Eastern)</span>
                    </div>
                    <label className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-navy whitespace-nowrap">Show data from:</span>
                      <select
                        value={effectiveHoursRange}
                        onChange={(e) => setHoursRange(e.target.value)}
                        className="px-4 py-2 rounded-full text-sm font-semibold text-navy bg-white border border-navy/20 hover:border-coral focus:outline-none focus:ring-2 focus:ring-teal cursor-pointer"
                      >
                        {RANGE_OPTIONS.map((opt) => (
                          <option key={opt.key} value={opt.key}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  {hoursData ? (
                    <BusyHoursChart hours={hoursData} />
                  ) : (
                    <p className="text-center text-navy py-16">Loading chart…</p>
                  )}
                </div>
              )}

              {/* Expanded chart modal */}
              {chartExpanded && (
                <div
                  className="fixed inset-0 z-[100] bg-navy/60 flex items-center justify-center p-4"
                  onClick={() => setChartExpanded(false)}
                >
                  <div
                    className="bg-white rounded-2xl shadow-2xl w-full max-w-[1700px] p-5 sm:p-8"
                    role="dialog"
                    aria-label="Expanded visitors chart"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
                      <h2 className="text-xl font-bold text-navy">Visitors</h2>
                      <div className="flex flex-wrap items-center gap-3">
                        <div className="flex items-center gap-1 bg-sand rounded-full p-1">
                          {CHART_MODES.map((m) => (
                            <button
                              key={m.key}
                              onClick={() => setExpandMode(m.key)}
                              className={`px-4 py-2 rounded-full text-sm font-semibold transition-colors ${
                                expandMode === m.key
                                  ? 'bg-navy text-white'
                                  : 'text-navy hover:text-coral'
                              }`}
                            >
                              {m.label}
                            </button>
                          ))}
                        </div>
                        <select
                          value={expandRange}
                          onChange={(e) => setExpandRange(e.target.value)}
                          aria-label="Chart date range"
                          className="px-4 py-2 rounded-full text-sm font-semibold text-navy bg-white border border-navy/20 hover:border-coral focus:outline-none focus:ring-2 focus:ring-teal cursor-pointer"
                        >
                          {EXPAND_RANGE_OPTIONS.map((opt) => (
                            <option key={opt.key} value={opt.key}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                        <button
                          onClick={() => setChartExpanded(false)}
                          aria-label="Close expanded chart"
                          className="p-2 rounded-full text-navy hover:text-coral transition-colors"
                        >
                          <X className="w-6 h-6" />
                        </button>
                      </div>
                    </div>
                    {expandTrend ? (
                      <TrendChart
                        trend={expandTrend.trend}
                        granularity={expandTrend.granularity}
                        showLabels
                        mode={expandMode}
                        large
                      />
                    ) : (
                      <p className="text-center text-navy py-24">Loading chart…</p>
                    )}
                  </div>
                </div>
              )}

              {/* Visitor log — single-day views only */}
              {(range === 'today' || range === 'yesterday') && (
                <div className="bg-white rounded-2xl shadow-lg border border-navy/10 p-5 sm:p-6">
                  <h2 className="text-lg font-bold text-navy mb-1">
                    Visitor Log — {range === 'today' ? 'Today' : 'Yesterday'}
                  </h2>
                  <p className="text-sm text-gray-500 mb-4">
                    Every visit, newest first — live and complete. <span className="font-semibold text-coral">PAID</span> = came
                    from your ads. Rows in pink called you.
                  </p>
                  {!sessionLog || sessionLog.length === 0 ? (
                    <p className="text-sm text-gray-500">No visits recorded {range === 'today' ? 'yet today' : 'that day'}.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm min-w-[560px]">
                        <thead>
                          <tr className="text-left text-navy/60 border-b border-navy/10">
                            <th className="py-2 pr-3 font-semibold">Time</th>
                            <th className="py-2 px-3 font-semibold">Landed On</th>
                            <th className="py-2 px-3 font-semibold">Came From</th>
                            <th className="py-2 px-3 font-semibold">Device</th>
                            <th className="py-2 px-3 font-semibold text-right">Pages</th>
                            <th className="py-2 pl-3 font-semibold">Activity</th>
                          </tr>
                        </thead>
                        <tbody>
                          {sessionLog.map((s) => (
                            <tr
                              key={s.session_id}
                              className={`border-b border-navy/5 last:border-0 ${s.calls > 0 ? 'bg-coral/5' : ''}`}
                            >
                              <td className="py-2 pr-3 text-navy/70 whitespace-nowrap">
                                {new Date(s.started_at).toLocaleTimeString('en-US', {
                                  hour: 'numeric',
                                  minute: '2-digit',
                                  timeZone: 'America/New_York',
                                })}
                              </td>
                              <td className="py-2 px-3 text-gray-700">{prettyPath(s.entry_path ?? '—')}</td>
                              <td className="py-2 px-3 text-gray-700 whitespace-nowrap" title={s.source}>
                                {prettySource(s.source)}
                                {isPaidVisit(s.source) && (
                                  <span className="ml-1.5 text-[0.65rem] font-bold px-2 py-0.5 rounded-full bg-coral/15 text-coral align-middle">
                                    PAID
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-3 text-navy/70 capitalize">{s.device}</td>
                              <td className="py-2 px-3 text-right text-navy/70">{s.views}</td>
                              <td className="py-2 pl-3 whitespace-nowrap">
                                {s.calls > 0 && (
                                  <span className="text-xs font-bold text-coral mr-2">☎ Called{s.calls > 1 ? ` ×${s.calls}` : ''}</span>
                                )}
                                {(s.books ?? 0) > 0 && (
                                  <span className="text-xs font-bold text-teal">📅 Opened booking</span>
                                )}
                                {s.calls === 0 && (s.books ?? 0) === 0 && <span className="text-gray-400">—</span>}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* Who visited × how they found us (GA) */}
              {dataSource === 'ga' && (data.visitorDetail?.length ?? 0) > 0 && (() => {
                const matching = data.visitorDetail!.filter((v) => {
                  const bySource =
                    detailFilter === 'all' ? true
                    : detailFilter === 'paid' ? isPaidSource(v.source)
                    : detailFilter === 'hilton' ? /hilton/i.test(v.source)
                    : !isPaidSource(v.source);
                  const isFl = v.region === 'Florida';
                  const byLoc = detailLoc === 'all' ? true : detailLoc === 'fl' ? isFl : !isFl;
                  return bySource && byLoc;
                });
                // One row per location — sources collapse into an in-row summary
                // (the list used to be one row per city × source combination).
                interface LocRow {
                  label: string;
                  users: number;
                  paid: number;
                  sources: Map<string, number>;
                }
                const byLoc = new Map<string, LocRow>();
                matching.forEach((v) => {
                  const label = formatLocation(v);
                  const row = byLoc.get(label) ?? { label, users: 0, paid: 0, sources: new Map() };
                  row.users += v.users;
                  if (isPaidSource(v.source)) row.paid += v.users;
                  const srcLabel = prettySource(v.source);
                  row.sources.set(srcLabel, (row.sources.get(srcLabel) ?? 0) + v.users);
                  byLoc.set(label, row);
                });
                const summarizeSources = (r: LocRow) =>
                  [...r.sources.entries()]
                    .sort((a, b) => b[1] - a[1])
                    .map(([label, n]) => (n > 1 ? `${label} ×${n}` : label))
                    .join(' · ');
                const sortVal = (v: LocRow) =>
                  detailSort.key === 'location' ? v.label : detailSort.key === 'paid' ? v.paid : v.users;
                const rows = [...byLoc.values()].sort((a, b) => {
                  const av = sortVal(a); const bv = sortVal(b);
                  const cmp = typeof av === 'number' ? (av as number) - (bv as number) : String(av).localeCompare(String(bv));
                  return cmp * detailSort.dir;
                });
                const filteredTotal = rows.reduce((sum, v) => sum + v.users, 0);

                // Lump one-visitor cities into a single trailing row once there
                // are enough of them to clutter the list.
                const singles = rows.filter((r) => r.users === 1);
                let displayRows = rows;
                let otherRow: LocRow | null = null;
                if (singles.length > 3) {
                  displayRows = rows.filter((r) => r.users > 1);
                  otherRow = {
                    label: `Other locations (${singles.length} cities, 1 visitor each)`,
                    users: singles.length,
                    paid: singles.reduce((n, r) => n + r.paid, 0),
                    sources: singles.reduce((map, r) => {
                      r.sources.forEach((n, label) => map.set(label, (map.get(label) ?? 0) + n));
                      return map;
                    }, new Map<string, number>()),
                  };
                }
                const visibleRows = detailExpanded ? displayRows : displayRows.slice(0, 25);
                const sortBy = (key: typeof detailSort.key) =>
                  setDetailSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: key === 'location' ? 1 : -1 }));
                const arrow = (key: typeof detailSort.key) =>
                  detailSort.key === key ? (detailSort.dir === 1 ? ' ▲' : ' ▼') : '';

                // Chart: paid/other split per location, biggest first.
                const chartRows = rows
                  .map((r) => ({ label: r.label, paid: r.paid, other: r.users - r.paid, total: r.users }))
                  .sort((a, b) => b.total - a.total)
                  .slice(0, 12);
                const chartMax = Math.max(...chartRows.map((r) => r.total), 1);

                const filterBtn = (key: typeof detailFilter, label: string) => (
                  <button
                    key={key}
                    onClick={() => setDetailFilter(key)}
                    className={`px-5 py-2.5 rounded-full text-sm font-semibold transition-colors min-h-[44px] ${
                      detailFilter === key
                        ? 'bg-navy text-white'
                        : 'text-navy border border-navy/20 hover:border-coral hover:text-coral'
                    }`}
                  >
                    {label}
                  </button>
                );

                return (
                  <div className="bg-white rounded-2xl shadow-lg border border-navy/10 p-5 sm:p-6">
                    <div className="flex flex-wrap items-start justify-between gap-3 mb-1">
                      <div>
                        <h2 className="text-lg font-bold text-navy">Visitors × How They Found Us</h2>
                        <p className="text-sm font-semibold text-navy mt-0.5">
                          {FILTER_TOTAL_LABELS[detailFilter]}
                          {LOC_TOTAL_LABELS[detailLoc]} — Total:{' '}
                          <span className="text-coral font-bold">{filteredTotal.toLocaleString()}</span>
                        </p>
                        <p className="text-xs text-gray-500">Google Analytics</p>
                        {range === 'today' && (
                          <p className="text-xs text-amber-600 mt-1 max-w-md">
                            Google takes a few hours to sort today’s visitors — many show as “Unknown” and
                            paid counts look low until tomorrow. The Visitor Log above is
                            live and complete.
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-1 bg-sand/60 rounded-full p-1">
                        {(['list', 'chart'] as const).map((v) => (
                          <button
                            key={v}
                            onClick={() => setDetailView(v)}
                            className={`px-3 py-1 rounded-full text-xs font-semibold capitalize transition-colors ${
                              detailView === v ? 'bg-white text-navy shadow' : 'text-navy/60'
                            }`}
                          >
                            {v === 'chart' ? 'Bar Graph' : 'List'}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2 mt-2 mb-2">
                      {filterBtn('all', 'All')}
                      {filterBtn('paid', 'Paid Ads')}
                      {filterBtn('other', 'Organic & Direct')}
                      {filterBtn('hilton', 'Hilton Referral')}
                    </div>
                    <div className="flex flex-wrap gap-2 mb-4">
                      {(
                        [
                          ['all', 'All Locations'],
                          ['fl', 'Florida'],
                          ['nonfl', 'Outside Florida'],
                        ] as const
                      ).map(([key, label]) => (
                        <button
                          key={key}
                          onClick={() => setDetailLoc(key)}
                          className={`px-5 py-2.5 rounded-full text-sm font-semibold transition-colors min-h-[44px] ${
                            detailLoc === key
                              ? 'bg-teal text-white'
                              : 'text-navy border border-navy/20 hover:border-coral hover:text-coral'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    {rows.length === 0 ? (
                      <p className="text-sm text-gray-500">No visitors match this filter in the selected period.</p>
                    ) : detailView === 'list' ? (
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm min-w-[520px]">
                          <thead>
                            <tr className="text-left text-navy/60 border-b border-navy/10">
                              <th className="py-2 pr-3 font-semibold">
                                <button onClick={() => sortBy('location')} className="hover:text-coral">Location{arrow('location')}</button>
                              </th>
                              <th className="py-2 px-3 font-semibold">How They Found Us</th>
                              <th className="py-2 px-3 font-semibold text-right">
                                <button onClick={() => sortBy('paid')} className="hover:text-coral">From Ads{arrow('paid')}</button>
                              </th>
                              <th className="py-2 pl-3 font-semibold text-right">
                                <button onClick={() => sortBy('users')} className="hover:text-coral">Visitors{arrow('users')}</button>
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {visibleRows.map((v) => (
                              <tr key={v.label} className="border-b border-navy/5 last:border-0">
                                <td className="py-2 pr-3 text-gray-700 whitespace-nowrap">{v.label}</td>
                                <td className="py-2 px-3 text-gray-600 text-xs sm:text-sm">{summarizeSources(v)}</td>
                                <td className="py-2 px-3 text-right">
                                  {v.paid > 0 ? (
                                    <span className="text-[0.7rem] font-bold px-2 py-0.5 rounded-full bg-coral/15 text-coral">
                                      {v.paid.toLocaleString()} PAID
                                    </span>
                                  ) : (
                                    <span className="text-gray-400">—</span>
                                  )}
                                </td>
                                <td className="py-2 pl-3 text-right font-semibold text-navy">{v.users.toLocaleString()}</td>
                              </tr>
                            ))}
                            {otherRow && (
                              <tr className="border-b border-navy/5 last:border-0 text-navy/60">
                                <td className="py-2 pr-3 italic whitespace-nowrap">{otherRow.label}</td>
                                <td className="py-2 px-3 text-xs sm:text-sm">{summarizeSources(otherRow)}</td>
                                <td className="py-2 px-3 text-right">
                                  {otherRow.paid > 0 ? (
                                    <span className="text-[0.7rem] font-bold px-2 py-0.5 rounded-full bg-coral/15 text-coral">
                                      {otherRow.paid.toLocaleString()} PAID
                                    </span>
                                  ) : (
                                    <span className="text-gray-400">—</span>
                                  )}
                                </td>
                                <td className="py-2 pl-3 text-right font-semibold">{otherRow.users.toLocaleString()}</td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                        {displayRows.length > 25 && (
                          <button
                            onClick={() => setDetailExpanded((v) => !v)}
                            className="mt-3 w-full text-center text-sm font-semibold text-teal hover:text-coral transition-colors py-2"
                          >
                            {detailExpanded ? 'Show top 25' : `View all ${displayRows.length} rows`}
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {chartRows.map((r) => (
                          <div key={r.label} className="flex items-center gap-3">
                            <div className="w-40 sm:w-48 flex-shrink-0 text-sm text-gray-700 truncate" title={r.label}>
                              {r.label}
                            </div>
                            <div className="flex-1 flex h-5 rounded-md overflow-hidden bg-navy/5">
                              {r.paid > 0 && (
                                <div
                                  className="bg-coral h-full"
                                  style={{ width: `${(r.paid / chartMax) * 100}%` }}
                                  title={`Paid: ${r.paid}`}
                                />
                              )}
                              {r.other > 0 && (
                                <div
                                  className="bg-teal h-full"
                                  style={{ width: `${(r.other / chartMax) * 100}%` }}
                                  title={`Organic & direct: ${r.other}`}
                                />
                              )}
                            </div>
                            <div className="w-10 text-right text-sm font-bold text-navy">{r.total.toLocaleString()}</div>
                          </div>
                        ))}
                        <div className="flex items-center gap-4 pt-2 text-xs text-gray-500">
                          <span className="inline-flex items-center gap-1.5">
                            <span className="w-3 h-3 rounded-sm bg-coral inline-block" /> Paid ads
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="w-3 h-3 rounded-sm bg-teal inline-block" /> Organic &amp; direct
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Google search rankings (Search Console) */}
              <SearchRankings range={range} />

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Traffic sources */}
                <div className="bg-white rounded-2xl shadow-lg border border-navy/10 p-5 sm:p-6">
                  <h2 className="text-lg font-bold text-navy mb-1">Where Visitors Come From</h2>
                  <p className="text-sm text-gray-500 mb-4">
                    Ads, Google search, other websites, or typing the address (“Direct Visit”).
                  </p>
                  {mergedSources.length === 0 ? (
                    <p className="text-sm text-gray-500">No sessions in this period.</p>
                  ) : (
                    <div className="space-y-3">
                      {mergedSources.map((s) => (
                        <div key={s.label} className="flex items-center gap-3">
                          <div className="w-40 sm:w-48 flex-shrink-0 text-sm text-gray-700 truncate" title={s.raws.join(', ')}>
                            {s.label}
                          </div>
                          <ShareBar value={s.sessions} max={maxSourceSessions} />
                          <div className="w-14 text-right text-sm font-semibold text-navy">
                            {s.sessions.toLocaleString()}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  {callSources.length > 0 && (
                    <div className="mt-5 pt-4 border-t border-navy/10">
                      <h3 className="text-sm font-bold text-navy mb-2 inline-flex items-center gap-1.5">
                        <Phone className="w-3.5 h-3.5 text-coral" /> Phone calls by source
                      </h3>
                      <div className="space-y-1.5">
                        {callSources.map((s) => (
                          <div key={s.source} className="flex justify-between text-sm">
                            <span className="text-gray-700 truncate" title={s.source}>{prettySource(s.source)}</span>
                            <span className="font-semibold text-coral">{s.calls}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Top pages */}
                <div className="bg-white rounded-2xl shadow-lg border border-navy/10 p-5 sm:p-6">
                  <h2 className="text-lg font-bold text-navy mb-1">Most-Viewed Pages</h2>
                  <p className="text-sm text-gray-500 mb-4">Which pages people look at the most.</p>
                  {data.pages.length === 0 ? (
                    <p className="text-sm text-gray-500">No page views in this period.</p>
                  ) : (
                    <div className="space-y-3">
                      {data.pages.map((p) => (
                        <div key={p.path} className="flex items-center gap-3">
                          <div className="w-40 sm:w-48 flex-shrink-0 text-sm text-gray-700 truncate" title={p.path}>
                            {prettyPath(p.path)}
                          </div>
                          <ShareBar value={p.pageViews} max={maxPageViews} />
                          <div className="w-14 text-right text-sm font-semibold text-navy">
                            {p.pageViews.toLocaleString()}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Content scoreboard */}
              <div className="bg-white rounded-2xl shadow-lg border border-navy/10 p-5 sm:p-6">
                <h2 className="text-lg font-bold text-navy mb-1">What’s Working</h2>
                <p className="text-sm text-gray-500 mb-4">
                  Pages ranked by the calls they produce{selfCalls ? '' : ' — call tracking pending database setup'}.
                </p>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm min-w-[560px]">
                    <thead>
                      <tr className="text-left text-navy/60 border-b border-navy/10">
                        <th className="py-2 pr-3 font-semibold">Page</th>
                        <th className="py-2 px-3 font-semibold text-right">Visitors</th>
                        <th className="py-2 px-3 font-semibold text-right">Views</th>
                        <th className="py-2 px-3 font-semibold text-right">Call Clicks</th>
                        <th className="py-2 px-3 font-semibold text-right">Booking Opens</th>
                        <th className="py-2 pl-3 font-semibold text-right">Call Rate</th>
                      </tr>
                    </thead>
                    <tbody>
                      {scoreboard.map((row) => {
                        const isTop = !!row.calls && row.callRate === bestCallRate && bestCallRate > 0;
                        const isDud = selfCalls !== null && row.calls === 0 && row.pageViews >= maxPageViews * 0.4;
                        return (
                          <tr key={row.path} className="border-b border-navy/5 last:border-0">
                            <td className="py-2.5 pr-3 text-gray-700">
                              <span className="inline-flex items-center gap-1.5">
                                {prettyPath(row.path)}
                                {isTop && <Trophy className="w-3.5 h-3.5 text-amber-500" aria-label="Best call rate" />}
                                {isDud && <AlertTriangle className="w-3.5 h-3.5 text-amber-400" aria-label="High traffic, no calls yet" />}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-right font-medium text-navy">{row.users.toLocaleString()}</td>
                            <td className="py-2.5 px-3 text-right text-navy/70">{row.pageViews.toLocaleString()}</td>
                            <td className={`py-2.5 px-3 text-right font-semibold ${row.calls ? 'text-coral' : 'text-gray-400'}`}>
                              {row.calls !== undefined ? row.calls : '—'}
                            </td>
                            <td className={`py-2.5 px-3 text-right font-semibold ${row.books ? 'text-teal' : 'text-gray-400'}`}>
                              {row.books !== undefined ? row.books : '—'}
                            </td>
                            <td className="py-2.5 pl-3 text-right text-navy/70">
                              {row.callRate !== undefined ? `${row.callRate.toFixed(1)}%` : '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Visitor locations */}
                <div className="bg-white rounded-2xl shadow-lg border border-navy/10 p-5 sm:p-6">
                  <h2 className="text-lg font-bold text-navy mb-1 inline-flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-coral" /> Visitor Locations
                  </h2>
                  <p className="text-sm text-gray-500 mb-4">Where in the world visitors are browsing from.</p>
                  {!data.locations || data.locations.length === 0 ? (
                    <p className="text-sm text-gray-500">
                      {dataSource === 'ga' ? 'No location data in this period.' : 'Location data comes from Google Analytics.'}
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {data.locations.map((l, i) => {
                        const maxLoc = data.locations![0].users || 1;
                        return (
                          <div key={i} className="flex items-center gap-3">
                            <div
                              className="w-44 sm:w-52 flex-shrink-0 text-sm text-gray-700 truncate"
                              title={`${l.city}, ${l.region}, ${l.country}`}
                            >
                              {formatLocation(l)}
                            </div>
                            <ShareBar value={l.users} max={maxLoc} />
                            <div className="w-12 text-right text-sm font-semibold text-navy">
                              {l.users.toLocaleString()}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Devices */}
                <div className="bg-white rounded-2xl shadow-lg border border-navy/10 p-5 sm:p-6">
                  <h2 className="text-lg font-bold text-navy mb-1">Devices</h2>
                  <p className="text-sm text-gray-500 mb-4">Whether visitors browse on a phone, computer, or tablet.</p>
                  <div className="flex flex-wrap gap-4">
                    {data.devices.map((d) => {
                      const Icon = DEVICE_ICONS[d.device] ?? Monitor;
                      const pct = totalDeviceUsers > 0 ? Math.round((d.users / totalDeviceUsers) * 100) : 0;
                      return (
                        <div key={d.device} className="flex items-center gap-3 bg-sand/50 rounded-xl px-4 py-3 self-start">
                          <Icon className="w-5 h-5 text-teal" />
                          <span className="capitalize text-navy font-semibold">{d.device}</span>
                          <span className="text-gray-600 text-sm">
                            {d.users.toLocaleString()} ({pct}%)
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              <p className="text-xs text-gray-500">
                {dataSource === 'ga'
                  ? 'Traffic: Google Analytics 4 (may lag real-time by 24–48h) · Phone calls & bookings: built-in site tracking, collecting since Jul 13, 2026 · Change % compares the previous period of equal length.'
                  : 'Source: built-in site tracking (since Jul 13, 2026) · Change % compares the previous period of equal length.'}
              </p>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  note,
  children,
}: {
  icon: typeof Users;
  label: string;
  value: string;
  note?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="bg-white rounded-2xl shadow-lg border border-navy/10 p-5 sm:p-6 lg:p-4">
      <div className="flex items-center gap-2 text-navy/60 text-sm lg:text-xs font-semibold mb-2 uppercase tracking-wide">
        <Icon className="w-4 h-4" /> {label}
      </div>
      <div className="text-3xl lg:text-2xl font-bold text-navy price-text inline-flex items-baseline">
        {value}
        {children}
      </div>
      {note && <div className="text-xs text-gray-400 mt-1">{note}</div>}
    </div>
  );
}
