import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart3,
  CalendarCheck,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  LifeBuoy,
  Phone,
  Tag,
  Users,
} from 'lucide-react';
import SEO from '../components/SEO';
import AdminNav from '../components/AdminNav';
import { supabase, CLIENT_ID } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { adminFirstName } from '../lib/adminAllowlist';

interface Totals {
  visitors: number;
  callClicks: number;
  bookClicks: number;
}

interface RecentPost {
  id: string;
  title: string;
  published: boolean;
  created_at: string;
}

const greeting = () => {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
};

// Last 7 days vs the 7 before, from the site's own tracking (tiki_page_views).
// It doesn't depend on Google, so this screen works even when Google Analytics is down.
async function fetchWeek(): Promise<{ current: Totals; previous: Totals } | null> {
  const [week, fortnight] = await Promise.all([
    supabase.rpc('tiki_analytics_summary', { days: 7 }),
    supabase.rpc('tiki_analytics_summary', { days: 14 }),
  ]);
  if (week.error || !week.data) return null;
  const current = (week.data as { totals: Totals }).totals;
  const both = fortnight.data ? (fortnight.data as { totals: Totals }).totals : null;
  return {
    current,
    previous: both
      ? {
          visitors: Math.max(0, both.visitors - current.visitors),
          callClicks: Math.max(0, both.callClicks - current.callClicks),
          bookClicks: Math.max(0, both.bookClicks - current.bookClicks),
        }
      : { visitors: 0, callClicks: 0, bookClicks: 0 },
  };
}

function Change({ now, before }: { now: number; before: number }) {
  if (before === 0) return <span className="text-xs sm:text-sm text-gray-500">this week</span>;
  const diff = now - before;
  if (diff === 0) return <span className="text-xs sm:text-sm text-gray-500">same as last week</span>;
  return (
    <span className={`text-xs sm:text-sm font-semibold ${diff > 0 ? 'text-teal' : 'text-coral'}`}>
      {diff > 0 ? '▲' : '▼'} {Math.abs(diff).toLocaleString()}<span className="hidden sm:inline"> vs last week</span>
    </span>
  );
}

export default function AdminHome() {
  const { user } = useAuth();
  const firstName = adminFirstName(user?.email);
  const [week, setWeek] = useState<{ current: Totals; previous: Totals } | null | undefined>(undefined);
  const [posts, setPosts] = useState<RecentPost[]>([]);
  const [photoCount, setPhotoCount] = useState<number | null>(null);

  useEffect(() => {
    fetchWeek().then(setWeek);

    supabase
      .from('tiki_blog_posts')
      .select('id, title, published, created_at')
      .eq('client_id', CLIENT_ID)
      .order('created_at', { ascending: false })
      .limit(3)
      .then(({ data }) => setPosts(data ?? []));

    supabase
      .from('gallery_photos')
      .select('id', { count: 'exact', head: true })
      .eq('client_id', CLIENT_ID)
      .then(({ count }) => setPhotoCount(count ?? null));
  }, []);

  const stats = [
    { icon: Users, label: 'Visitors', key: 'visitors' as const, note: 'people who came to the website' },
    { icon: Phone, label: 'Phone taps', key: 'callClicks' as const, note: 'tapped “Call to Book”' },
    { icon: CalendarCheck, label: 'Booking opens', key: 'bookClicks' as const, note: 'opened the booking calendar' },
  ];

  const actions = [
    { to: '/admin/blog/new', icon: FileText, title: 'Write a blog post', text: 'Type an idea and the AI writes the full post.' },
    { to: '/admin/packages', icon: Tag, title: 'Change prices', text: 'Hourly price, guests, and package names.' },
    { to: '/admin/gallery', icon: ImageIcon, title: 'Add photos', text: photoCount !== null ? `${photoCount} photos and videos on the website now.` : 'Show off your latest trips.' },
    { to: '/admin/analytics', icon: BarChart3, title: 'See all stats', text: 'Visitors, calls, Google rankings and more.' },
  ];

  return (
    <>
      <SEO title="Home | Tiki Taco Cruises Admin" description="Admin home for Tiki Taco Cruises." noindex={true} />
      <div className="min-h-screen bg-sand px-4 py-6 sm:py-10 lg:pl-72 lg:pr-8">
        <div className="max-w-6xl mx-auto lg:mx-0 lg:max-w-[1400px]">
          <AdminNav
            title={firstName ? `${greeting()}, ${firstName}!` : `${greeting()}!`}
            actions={
              <a
                href="/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 border border-navy/20 bg-white text-navy px-5 py-2.5 rounded-full font-semibold hover:border-coral hover:text-coral transition-colors"
              >
                <ExternalLink className="w-4 h-4" />
                View Website
              </a>
            }
          />

          <section className="mb-8">
            <h2 className="text-lg font-bold text-navy mb-3">Your website this week</h2>
            <div className="grid grid-cols-3 gap-2 sm:gap-4">
              {stats.map(({ icon: Icon, label, key, note }) => (
                <div key={key} className="bg-white rounded-2xl shadow-lg border border-navy/10 p-3 sm:p-6">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2 text-navy/70 mb-1 sm:mb-2">
                    <Icon className="w-5 h-5 text-coral" />
                    <span className="font-semibold text-xs sm:text-base leading-tight">{label}</span>
                  </div>
                  <div className="text-2xl sm:text-4xl font-bold text-navy mb-1">
                    {week === undefined ? '…' : week ? week.current[key].toLocaleString() : '—'}
                  </div>
                  <div className="flex flex-col">
                    {week && <Change now={week.current[key]} before={week.previous[key]} />}
                    <span className="hidden sm:block text-xs text-gray-500 mt-0.5">{note}</span>
                  </div>
                </div>
              ))}
            </div>
            {week === null && (
              <p className="text-sm text-gray-600 mt-3">This week’s numbers couldn’t load. Try refreshing the page.</p>
            )}
          </section>

          <section className="mb-8">
            <h2 className="text-lg font-bold text-navy mb-3">What would you like to do?</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              {actions.map(({ to, icon: Icon, title, text }) => (
                <Link
                  key={to}
                  to={to}
                  className="group bg-white rounded-2xl shadow-lg border border-navy/10 p-5 sm:p-6 hover:border-coral hover:-translate-y-0.5 transition-all"
                >
                  <div className="w-12 h-12 rounded-xl bg-coral/10 text-coral flex items-center justify-center mb-4 group-hover:bg-coral group-hover:text-white transition-colors">
                    <Icon className="w-6 h-6" />
                  </div>
                  <h3 className="text-lg font-bold text-navy mb-1">{title}</h3>
                  <p className="text-sm text-gray-700">{text}</p>
                </Link>
              ))}
            </div>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <section className="lg:col-span-2 bg-white rounded-2xl shadow-lg border border-navy/10 p-5 sm:p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-bold text-navy">Latest blog posts</h2>
                <Link to="/admin/blog" className="text-sm font-semibold text-teal hover:text-coral px-2 py-3 -my-3 -mr-2">
                  See all
                </Link>
              </div>
              {posts.length === 0 ? (
                <p className="text-gray-600 text-sm">No posts yet.</p>
              ) : (
                <ul className="divide-y divide-navy/10">
                  {posts.map((post) => (
                    <li key={post.id} className="flex items-center justify-between gap-3">
                      <Link to={`/admin/blog/${post.id}/edit`} className="font-semibold text-navy hover:text-coral truncate py-3.5 flex-1">
                        {post.title}
                      </Link>
                      <span
                        className={`text-xs font-semibold uppercase tracking-wide px-2 py-0.5 rounded flex-shrink-0 ${
                          post.published ? 'bg-teal/15 text-teal' : 'bg-navy/10 text-navy'
                        }`}
                      >
                        {post.published ? 'Live' : 'Draft'}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="bg-navy text-white rounded-2xl shadow-lg p-5 sm:p-6">
              <LifeBuoy className="w-8 h-8 text-coral mb-3" />
              <h2 className="text-lg font-bold mb-2">Need a hand?</h2>
              <p className="text-white/85 text-sm mb-4">
                For bigger changes, like new pages, photos on cruise pages or anything that isn’t here, contact Ai-genda.
              </p>
              <a
                href="mailto:contact.aigenda@gmail.com"
                className="inline-flex bg-coral hover:bg-coral/90 text-white px-5 py-2.5 rounded-full font-semibold transition-colors"
              >
                Email Ai-genda
              </a>
            </section>
          </div>
        </div>
      </div>
    </>
  );
}
