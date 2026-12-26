-- Match prices to FareHarbor (Dec 26 2026): $300/hr, flat for up to 18, no extra-person charge.
-- One-off data change. Run with: npx supabase db query --linked -f <this file>
begin;

update public.tiki_site_content set
  pricing = '{"hourlyRate": 300, "minHours": 2, "includedGuests": 18, "maxGuests": 18, "extraGuestFee": 0}'::jsonb,
  updated_at = now(), updated_by = 'fareharbor price match'
where client_id = 'a8c9295f-6dd9-4ef8-916a-ba79f966368b';

update public.tiki_blog_posts set content = replace(content, 'Your booking covers 14, and guests 15 through 18 are $60 each.', 'One flat price covers your whole group, with no extra-person charge.')
where slug = 'corporate-team-outing-on-a-fort-lauderdale-pontoon-boat';
update public.tiki_blog_posts set content = replace(content, 'Cruises run $225 per hour with a three-hour minimum — $675 for three hours, covering up to 14 guests.', 'Private cruises run $300 per hour with a two-hour minimum — $900 for three hours plus taxes and fees, covering up to 18 guests.')
where slug = 'corporate-team-outing-on-a-fort-lauderdale-pontoon-boat';
update public.tiki_blog_posts set content = replace(content, '$225 per hour for up to 14 passengers.', '$300 per hour for up to 18 passengers, with a two-hour minimum. Taxes and fees are added at checkout.')
where slug = 'bachelorette-party-lets-rock';
update public.tiki_blog_posts set content = replace(content, 'Need room for a bigger group? Additional passengers are $60 each above 14.', 'It’s one flat price for your whole group, with no extra-person charge.')
where slug = 'bachelorette-party-lets-rock';
update public.tiki_blog_posts set content = replace(content, '- No hidden fees or surprise charges at the end', '- Clear pricing, with taxes and fees shown before you pay')
where slug = 'how-to-choose-the-right-party-boat-in-fort-lauderdale';
update public.tiki_blog_posts set excerpt = replace(excerpt, 'BYOB, up to six guests, starting at $360.', 'BYOB, private for up to 18 guests at $600, or $60 per person on a shared cruise.')
where slug = '2-hour-fort-lauderdale-boat-cruise-for-small-groups';
update public.tiki_blog_posts set content = replace(content, 'Our two-hour option runs Monday through Friday and fits', 'Our two-hour option runs every day and fits')
where slug = '2-hour-fort-lauderdale-boat-cruise-for-small-groups';
update public.tiki_blog_posts set content = replace(content, 'Pricing starts at **$360 for up to six guests**. If your group runs a little larger, additional guests are $60 per person above six. It''s one of the more affordable ways to get a private experience on Fort Lauderdale''s waterways without splitting the cost across a longer booking.', 'A private two-hour cruise is **$600 for your whole group, up to 18 guests**. For a smaller group, our open party cruise is **$60 per person** and shared with other guests, which makes it one of the more affordable ways to get out on Fort Lauderdale''s waterways. Taxes and fees are added at checkout.')
where slug = '2-hour-fort-lauderdale-boat-cruise-for-small-groups';
update public.tiki_blog_posts set content = replace(content, 'Groups larger than six are welcome — just use the per-person rate for anyone above the base headcount, and we''ll make sure there''s room and ice for everyone.', 'Choose a private cruise for up to 18 guests, or book seats on an open party cruise, and we''ll make sure there''s room and ice for everyone.')
where slug = '2-hour-fort-lauderdale-boat-cruise-for-small-groups';
update public.tiki_blog_posts set content = replace(content, 'accommodates up to 12 guests on a private charter', 'accommodates up to 18 guests on a private charter')
where slug = 'private-tiki-boat-parties-in-fort-lauderdale-for-any-occasion';
update public.tiki_blog_posts set content = replace(content, 'The base booking covers 14 guests, and guests 15 through 18 are $60 each.', 'A private booking is one flat price for your whole group, with no extra-person charge.')
where slug = 'fort-lauderdale-sandbar-on-a-pontoon-what-to-expect';
update public.tiki_blog_posts set content = replace(content, 'Pricing runs $225 per hour with a three-hour minimum — so a three-hour sandbar run is $675 for up to 14 guests.', 'Private cruises run $300 per hour with a two-hour minimum — so a three-hour sandbar run is $900 for up to 18 guests, plus taxes and fees. A shared three-hour sandbar trip is $70 per person.')
where slug = 'fort-lauderdale-sandbar-on-a-pontoon-what-to-expect';
update public.tiki_blog_posts set content = replace(content, 'The base charter covers 14.', 'The charter price covers all 18.')
where slug = 'corporate-team-outing-on-a-fort-lauderdale-pontoon-boat';

commit;
