# Homebase: Lagos launch and business plan

*Prepared 7 November 2026 from an inspection of the Homebase code base and production database, plus desk research. Every figure is marked **[Fact]** (with a source), **[Observed]** (seen in the app or database), or **[Assumption]** (my estimate; test it). Naira costs use an assumed **₦1,550 = $1**; recalculate dollar items with the day's rate.*

---

## 0. Summary for the founder

**Where Homebase is today [Observed]**

- **The software is ahead of the business.** The marketplace, verification, inspections, roommates, true-cost calculator, rent ledger, receipts, repairs, messaging and admin moderation are all built, tested (189 automated tests, 6 browser journeys) and live.
- **Production has almost no users:** 1 landlord, 1 tenant, 1 admin, 3 properties and **0 listings**.
- **Homebase is not yet a business**: no inventory, no users, no revenue, no registered company (as far as I can see), and four launch blockers (section 1.2).

**Strongest competitive advantage.** Homebase is the only Lagos product I found that joins **verified direct-from-landlord listings** to **what happens after the move-in**: a shared tenancy record, rent tracking, receipts and repairs. Portals stop at the advert. Spleet and SmallSmall own or lease their inventory, which takes a lot of capital. Informal agents offer no record at all. Homebase can be "the place where your tenancy lives", and that is what keeps landlords coming back.

**Five priorities before the public launch**

1. **Fix where rent money goes.** Online payments currently settle into Homebase's own Paystack account, while the terms say "we never hold funds". Switch to Paystack split payments into each landlord's bank account, or turn online rent off until that's done.
2. **Make listing a home take 5 minutes on a phone.** That means a map pin (today landlords must type latitude/longitude) and a "list for me" option where Homebase staff create the listing from WhatsApp photos.
3. **Listing freshness.** Every listing must be re-confirmed as available every 14 days or it pauses automatically. Stale listings are the main way trust dies on property sites.
4. **Real verification operations**: an ID check through a licensed provider, plus a physical "Homebase visited" check for the first 100 listings.
5. **Analytics and support**: product analytics, a WhatsApp support line and a visible response-time promise.

**Launch budget.** About **₦1.6m–₦2.6m for the first 90 days** if you run it yourself, essentials only (section 13).

**Go narrow.** Lagos only (now enforced in the app), and within Lagos one corridor first: **Yaba / Akoka / Surulere / Gbagada / Ebute-Metta**. That covers UNILAG and YABATECH students, young tech and service workers, and mid-priced self-contains and mini flats. Density beats coverage.

---

## 1. Product audit and readiness

### 1.1 What exists [Observed in code and production]

| Area | Status |
|---|---|
| **Renter marketplace** | Search with 20+ filters and five sorts (incl. true monthly cost), listing pages with itemised move-in costs, "No agency fee" badge, verification explanation, approximate map, nearby places (OpenStreetMap), community notes, video/360° links, floor plans, save, compare, saved searches with daily alerts |
| **Inspections and applications** | Landlord time slots, booking, confirm/decline, reschedule, reminders, attended/no-show outcomes; exact address revealed only after confirmation; renter applications with accept/decline |
| **Roommates and rooms** | Profiles with visibility controls, compatibility score (budget, area, move-in date, lifestyle; no protected characteristics), requests, chat after mutual acceptance, groups of up to 8, room sharing that requires a landlord-permission declaration |
| **Landlord tools (pre-2.0 core)** | Properties/units, tenancies and invites, rent ledger with partial payments and reversals, transfer confirmation, receipts, statements, maintenance with photos, documents, move-in/out inspections, reports and CSV, messaging |
| **Trust and safety** | ID/ownership/authority/address verification with private, auto-deleted documents; reports; blocking; duplicate-photo detection; auto-flag at 3 reporters; suspicious-account signals; moderation queue; audit log |
| **Admin** | Permission-based sections: moderation, reports, verification, commute fare editor, users, data requests, audit |
| **Platform** | Next.js 16 on Vercel (Paris region), MongoDB Atlas, Cloudinary, Paystack, SMTP email, SSE real-time chat; SMS (Termii) and WhatsApp (Meta) built but switched off |
| **Launch area** | Marketplace limited to Lagos (listings, rooms, search, campuses). Change one line in `src/lib/launch.ts` to add a state |

### 1.2 Launch blockers (fix before telling the public)

| # | Problem | Why it matters | Fix | Effort |
|---|---|---|---|---|
| 1 | **Rent paid online lands in Homebase's Paystack balance** [Observed: `transaction/initialize` sends no subaccount; 1 live payment already confirmed]. The Terms and footer say "we never hold funds". | Holding other people's rent is a regulated activity in Nigeria (collections, payouts). The terms are also inaccurate, and you'd have to pay landlords out by hand. | Paystack **subaccounts/split payments**: the landlord adds a bank account, Paystack verifies it, and rent settles directly to them. Until then set `PAYMENT_PROVIDER=disabled` (renters record transfers instead). **Refund or pay out the one live payment.** | 2–3 days of dev |
| 2 | **Hosting plan.** Vercel Hobby is "personal, non-commercial use" [Fact: [several pricing guides citing Vercel's terms](https://www.wearefounders.uk/vercel-pricing-2026-what-you-actually-pay-to-host-your-startup/)]. The daily-only cron suggests Hobby [Assumption: confirm in the Vercel dashboard]. | Breach of terms, and the site pauses at limits with no overage | Upgrade to **Pro, $20/month** (≈₦31,000), then set the cron to hourly | 10 min |
| 3 | **Database has no backups.** The Atlas free tier has no snapshots [Observed: no snapshot option; I made a manual backup before the 2.0 migration]. | One mistake loses every tenancy record | **Atlas Flex** (≈$8–30/month) now; **M10** (≈$57/month plus backup) once landlords pay or you pass ~100 active tenancies [Fact: [Atlas pricing summary](https://managed-db-pricing.pages.dev/blog/mongodb-atlas-pricing-explained/), verify on mongodb.com] | 30 min |
| 4 | **No own domain.** The site runs on `homebase-iota-khaki.vercel.app`. | Renters treat odd URLs as scams, and email without a domain lands in spam (this already happened). | Buy `homebase.ng`/`.com.ng` (or `gethomebase.ng` if taken), point Vercel at it, send email from it with SPF/DKIM/DMARC | 1 day |

Also before launch:
- **Change the admin password.** It was typed into a chat.
- **Create a second admin.** One account is a single point of failure.
- **Get the Privacy Notice and Terms reviewed by a lawyer.**

### 1.3 Important gaps (first 30 days after launch)

**Renter experience**
- No map search or area autocomplete. Neighbourhood is free text, so "Yaba" and "yaba-Lagos" won't match well. **Fix:** a fixed list of Lagos areas and LGAs.
- **No listing freshness.** Listings never expire or ask "still available?", so stale ads will pile up. **Fix:** 14-day re-confirmation by email/WhatsApp, and auto-pause if there's no answer.
- Contact is in-app only, which is good for safety. But renters expect WhatsApp, and without WhatsApp or SMS alerts landlords will miss enquiries for hours. **Fix:** switch on WhatsApp notifications for enquiries and inspections (Meta charges per conversation).
- Commute data is empty, so the "true cost" feature shows nothing yet. **Fix:** enter fares for your launch corridor (section 4).

**Landlord experience**
- Map position is typed as numbers. Older landlords won't do this. **Fix:** a pin-drop map, or address lookup.
- No **assisted listing**: many landlords (and caretakers) want you to do it for them. **Fix:** an admin "create listing on behalf of" flow, with the landlord approving by link.
- No bank account or payout setup (needed for blocker 1).
- Landlords who come for listings don't see the management tools. **Fix:** after a listing is let, prompt "Add your new tenant to Homebase: rent reminders and receipts, free".

**Trust**
- Verification is manual document review. There's no automated NIN/ID check and no scheduled field visit (section 3).
- **Policy gap:** "authorised representatives" may be agents, and agents may charge an agency fee. That fits a marketplace, but it dilutes "direct from landlord". **Decision for you:** allow representatives, but only list them as "No agency fee" if they charge nothing, and always label them clearly. This is already how the badge works.

**Operations**
- No product analytics (who signs up, where they drop off), no support inbox or ticketing, no status page.
- SMS/WhatsApp are off, so alerts go by email only.

### 1.4 What not to build now
- A native mobile app. The web app is mobile-first; add "Add to home screen" prompts instead.
- Rent financing or "pay monthly". It needs capital or a licence (section 15).
- Escrow (licence).
- Reviews or ratings before you have real completed tenancies. Never seed fake ones.
- AI chatbots or 3D tours. Short phone-shot video walkthroughs on YouTube are enough.

---

## 2. The Lagos rental market and competition

### 2.1 What renters face [Facts unless marked]
- **Big shortage.** Lagos's housing deficit is about 3.4 million units, with roughly 227,576 new homes needed a year ([Nairametrics, Sept 2026](https://nairametrics.com/2026/09/01/only-31-of-lagos-residents-own-homes-as-rents-surge-report/)). Only about 31% of residents own their homes (same report).
- **Rent jumps.** Annual rent reviews that once ran 10–15% reached 30–60% in many locations in 2025 ([Leadership](https://leadership.ng/2025-rent-hikes-defaults-evictions-forex-costs-worsen-real-estate-crisis/)).
- **Stacked fees on top of rent**: agency fees of 10% of annual rent or 1–2 months' rent, legal/agreement fees of 5–10%, plus caution deposit and service charge ([Guardian](https://guardian.ng/features/how-multiple-charges-are-undermining-real-estate-house-rents-in-lagos/); [Nigeria Housing Market](https://www.nigeriahousingmarket.com/news/rising-rent-agency-charges-housing-affordability-crisis)). Tenants report a fresh 10% legal fee charged at every renewal (anecdotal).
- **Scams**: inspection fees for houses that don't exist, photos copied from real listings and reposted cheaper, "form fees", agents who vanish after payment ([Pulse](https://www.pulse.ng/story/how-to-know-if-a-house-agent-in-lagos-is-trying-to-scam-you-2025021312104997876); [Zikoko](https://www.zikoko.com/citizen/nigerians-share-horror-house-hunting-stories/); [ICIR](https://www.icirnigeria.org/?p=145686)). One renter spent almost ₦60,000 on inspection fees alone (Zikoko).
- **Students**: UNILAG has about 8,000 beds for 40,000+ students. Self-contains near Akoka/Yaba were reported at ₦700k–₦1.8m a year, and private hostels rose about 40% ([Guardian](https://guardian.ng/?p=2644061); [UNILAG News](https://unilagnews.com/another-session-same-struggle-inside-unilags-hostel-shortage/)). The figures vary by source.

### 2.2 What landlords face [Assumptions from market reports and the product brief; validate in your interviews]
- They depend on agents and caretakers who add fees that slow letting, and sometimes misrepresent the landlord.
- They don't know who they're letting to, and fear defaulters (rent defaults rose in 2025, per Leadership above).
- Records live in exercise books, WhatsApp and bank alerts, so it's hard to prove what was paid.
- Diaspora and absentee landlords can't see their property, and trust caretakers less every year.
- Rules are getting tighter: LASRERA registration, fee caps and the pending Tenancy Bill (section 11).

### 2.3 Competitors [Observed from public sources; their feature sets may have changed]

| Type | Examples | Strength | Gap Homebase can use |
|---|---|---|---|
| Listing portals | Nigeria Property Centre (since 2005), PropertyPro | Huge inventory, SEO, brand | Mostly agent listings, weak verification, duplicates, "price on request", nothing after the letting ([Mushrooms.ng comparison](https://mushrooms.ng/blog/best-rental-platforms-nigeria)) |
| Classifieds | Jiji, Facebook Marketplace | Free, mass reach | Heavy scam exposure, no accountability |
| **Social-media agents (the real competitor)** | Instagram/TikTok/X house-hunting accounts, WhatsApp groups | Video, speed, personal touch | Inspection fees, 10–20% fees, no record, no recourse |
| Managed or flexible renting | Spleet, SmallSmall (formerly Rent Small Small) | Monthly payments, furnished stock, vetting ([StartupBlink](https://www.startupblink.com/top-startups/lagos-ng/ecommerce-retail/proptech)) | Capital-heavy, limited inventory, premium pricing |
| Rent finance | Kwaba | Spread annual rent | Doesn't solve finding a genuine home |
| Landlord software | Spreadsheets, foreign tools | — | Not built for Nigerian rent cycles, transfers or receipts |

### 2.4 How Homebase competes (not on "cheaper" or "no agents")
1. **Trust you can see**: honest badges (we never invent one), an itemised move-in total before you enquire, the address only after a confirmed inspection, and "never pay before inspecting" built into the flow.
2. **The whole cost, not just rent**: the move-in total plus true monthly cost with commute. No portal does this for Lagos.
3. **A relationship after move-in**: the landlord keeps using Homebase for rent, receipts and repairs; the tenant keeps a record that helps with their next rental. Listings bring people in; management keeps them.
4. **Content that beats agents at their own game**: honest 60-second house tours with the full price on screen.

---

## 3. Trust, verification and fraud prevention

**Principle: light at sign-up, stronger at the moments of risk** (publishing, getting a badge, arranging payment).

| Stage | Landlord / lister | Renter | Built? |
|---|---|---|---|
| Sign-up | Email verification; phone optional | Email verification | ✅ |
| Publish a listing | 3+ real photos; declaration that all charges are listed and that they're authorised; representatives upload a letter of authority; unverified accounts go to review | — | ✅ |
| **Identity badge** | NIN or government ID checked by a licensed KYC provider (e.g. Prembly, Dojah, VerifyMe; compare prices) plus a selfie | Optional ID for applications | ⚠️ Manual today; add a provider (≈₦100–₦500 per check [Assumption; get quotes]) |
| **Documents reviewed** | C of O, deed, governor's consent, receipt of purchase, or recent utility bill matching the address | — | ✅ |
| **Property verified** | Homebase staff or an ambassador visits: photo with a dated Homebase card at the property, checks against listing photos, GPS pin | — | ⚠️ Badge exists; add a visit checklist and photo upload |
| **Availability** | Re-confirm every 14 days; auto-pause | "Report as already let" | ❌ Build (priority 3) |
| Duplicate photos | Same photo used by another account → flagged | — | ✅ (exact copies only; add perceptual hashing later) |
| **Payment safety** | Platform rule: no payment before inspection; bank account name must match the verified landlord | In-app warnings; "Report a payment request" | ⚠️ Warnings exist; add a detector for account numbers, "pay now" and "inspection fee" in chat |
| Disputes | Reports, case notes, actions logged | Same | ✅ Basic; add a published process with response times |
| Records | Messages, inspections, applications and receipts are kept and attributable | Same | ✅ |

**Fraud playbook (operations)**

- **Escalation**: a listing with 3 reports is hidden automatically. One "asked me to pay before inspection" report means a same-day call to the landlord.
- **Policies**:
  - Never take a "verification fee" from renters.
  - Never let staff collect cash.
  - Ban accounts that ask for inspection fees.
- **Badge honesty.** If a verified listing turns out fraudulent, publish a short incident note and fix the process. Hiding it destroys trust faster.

---

## 4. Renter experience

| Feature | In the code | First public release? |
|---|---|---|
| Area search, rent and budget filters, sorts | ✅ | **Yes**, but add the fixed Lagos area list |
| Map / neighbourhood info | ✅ Approximate map and nearby places | Yes |
| Virtual tours | ✅ YouTube/Vimeo and 360° links | Yes. **Shoot videos yourself for the first 50 listings** |
| Compare | ✅ | Yes |
| Direct messaging | ✅ | Yes, plus WhatsApp notifications |
| Inspection booking | ✅ | **Yes. This is the core trust moment** |
| Roommates and shared rooms | ✅ | **Soft launch** to UNILAG/YABATECH students only; promote widely once there are 100+ profiles (an empty matcher hurts trust) |
| Saved searches and alerts | ✅ | Yes |
| Transparent move-in cost | ✅ | **Yes. This is the headline** |
| True cost with commute | ✅ Needs data | Enter fares from the corridor (Yaba, Akoka, Surulere, Gbagada, Ebute-Metta) to ~10 job hubs (Yaba, VI, Ikoyi, Marina, Ikeja, Lekki Phase 1, Maryland, Apapa) by mixed transport and BRT. That's about 50 routes, 2 hours a week in the admin editor. Survey real fares (ask 5 commuters per route), mark them "Commuter reports", update every 90 days |
| Applications and documents | ✅ Application; ❌ e-sign tenancy agreement | E-sign agreement **later** (needs a lawyer-approved template) |

**Renter journey to optimise**: TikTok video → listing page → (sign up) → book inspection → inspection confirmed → visit → apply → landlord accepts → pay the landlord directly (after the payment fix) → landlord adds the tenant to Homebase → receipts and reminders.

---

## 5. Landlord experience

Already built: listings, multiple properties/units, tenant records, rent ledger and payment tracking, reminders (email), documents, maintenance, messaging, income/expense reports, statements.

**Make it a weekly habit**

1. **Monday WhatsApp summary**: enquiries, inspections booked, rent due this week, repairs open.
2. **Rent reminders that tenants see** (WhatsApp/SMS once switched on) with receipts issued automatically. This is the feature landlords will pay for.
3. **Listing performance**: views, saves, enquiries and inspections per listing. **Built**: it's on the overview.
4. **Vacancy-to-let**: when a tenancy is ending, one tap to relist the unit with previous photos.
5. **Year-end statement** for tax and family records (CSV/PDF reports exist; package them as an "Annual statement").

**Missing landlord pieces worth building**
- Bank account and payout setup (blocker 1).
- An occupancy view across units (vacant/let/notice).
- Caretaker access: a limited role to add photos and confirm inspections without seeing finances. This is valuable for diaspora landlords.

---

## 6. Revenue model

**Rule: renters never pay to search, enquire, inspect or apply.** Money comes from landlords who get value, and from optional services.

| Stream | When | Price (Lagos) [Assumption: test with 20 landlords] | Notes |
|---|---|---|---|
| **Free listing** | Day 1 | ₦0 for up to 2 active listings | Inventory first |
| **Featured listing** | Month 2+ | ₦3,000/week or ₦10,000/month per listing | Top of the area search, labelled "Featured". Never affects badges |
| **Landlord Pro (management)** | Month 3+ | Free up to 2 units; **₦2,500/month for up to 10 units**; ₦7,500/month for up to 30 units; annual = 10 months' price | WhatsApp/SMS reminders, caretaker accounts, annual statement, priority support |
| **Verified visit** | Month 2+ | ₦10,000–₦15,000 per property, paid by the landlord | Covers transport and staff time. Publish that the badge can't be bought without passing the visit |
| **"Inspect for me"** | Month 3+ | ₦7,500–₦15,000 per inspection | For diaspora, out-of-state and busy renters: staff inspect with live video. Optional and clearly priced |
| **Online rent collection** | After the split-payment fix | Pass on the Paystack fee (1.5% + ₦100, capped at ₦2,000 [Fact: [Paystack support](https://support2.paystack.com/hc/en-us/articles/360009881920-What-are-Paystack-s-transaction-charges)]) plus at most ₦500 | Convenience. Never mandatory |
| Corporate relocation | Month 6+ | ₦25,000–₦75,000 per employee placed, or a retainer | HR teams hiring into Lagos |
| Student partnerships | Month 6+ | Free for students; landlords near campus pay for featuring | — |

**Don't**: charge renters "agency" or "success" fees. It contradicts the brand and may make Homebase an estate agent under LASRERA rules (section 11).

**Realistic month-6 picture [Assumption]**: 150 active listings, 15 paying featured (≈₦150k/month), 25 Pro landlords (≈₦62k), 8 verified visits (≈₦100k). That's about **₦300k a month**: enough for hosting and a part-time support person, not yet a salary. Revenue grows with management subscriptions, not listings.

---

## 7. First 100 renters and 50 landlords

**Focus area for weeks 1–8**: Yaba, Akoka, Abule-Oja, Onike, Iwaya, Ebute-Metta, Surulere (Bode Thomas/Ojuelegba), Gbagada. That covers the student plus young-professional market, mid-priced stock, and a walkable area for verification visits.

### 7.1 Where the landlords are
1. **"To Let" boards.** Walk two streets a day and photograph every board. Many show the landlord's or caretaker's number. Call or WhatsApp within 2 hours.
2. **Caretakers and "landlord's representatives".** They control a lot of inventory. Pitch: "Homebase sends you serious, inspected renters; you never chase fees."
3. **Community Development Associations (CDAs) and landlord/resident associations.** Attend monthly meetings and ask for 5 minutes.
4. **Churches and mosques** in the corridor (landlords are often elders). Ask to put a notice in the bulletin.
5. **Diaspora landlords.** Facebook groups ("Nigerians in UK/US/Canada"), LinkedIn. Their pain is "my caretaker doesn't tell me anything".
6. **New small developments.** Site managers and developers of 4–12-unit blocks.
7. **Your own network.** Every friend and family member knows a landlord. Ask for introductions, not listings.

### 7.2 Scripts

**WhatsApp to a "To Let" number**
> Good afternoon sir/ma, I saw your To-Let sign on Adeniran Ogunsanya Street. My name is ___ from Homebase, a Lagos site where renters contact landlords directly, with no agency fee. I'd like to list your flat **free**: I'll take the photos and video myself, and you approve before it goes live. Renters book inspections at times you choose, and you only meet people who've booked. Can I come by tomorrow for 20 minutes?

**Phone call (60 seconds)**
> "Sir/Ma, good evening. I'm ___ from Homebase. I'm calling about the flat with the To-Let sign on ___ Street. Is it still available? … We help landlords find serious tenants without agency fees. It's free: I'll come and photograph the place, put up the listing with the exact rent and charges, and send you only people who've booked an inspection. After you let it, you can use Homebase to track rent and issue receipts, also free. Can I come tomorrow at 10 or at 4?"

**Objection handling**
- *"I already have an agent."*: "No problem. Keep your agent. Listing with us is free and only adds serious renters. If one of ours takes it, you save them the agency fee."
- *"I don't trust apps."*: "I understand. You approve everything, renters never get your phone number until you choose, and you can delete the listing anytime. I'll show you on my phone now."
- *"What's your cut?"*: "Nothing for listing. Later we'll offer optional paid tools, like WhatsApp rent reminders, for landlords who want them."

**Caretaker pitch**
> "Oga, I'll bring you renters who've seen the photos and price and booked a time. No more wasted trips. When it's let, I'll tell the landlord you did the work."

**Student ambassador recruitment (WhatsApp/Twitter DM)**
> We're looking for 6 UNILAG/YABATECH students to be Homebase Housing Ambassadors this semester: ₦15,000/month plus ₦2,000 for every verified listing you bring and ₦1,000 for every student who books an inspection. You'll photograph flats near campus and help classmates avoid fake agents. Interested?

**Renter DM (to someone posting "looking for a self-con in Yaba")**
> Hi! Saw you're looking around Yaba. Homebase has self-contains there listed directly by landlords, with the full move-in cost shown upfront and no agency fee. Never pay an inspection fee: book a free inspection in the app. Here's the area search: [link]

**Follow-up (day 3, landlord didn't reply)**
> Good morning sir/ma, following up on your flat on ___. Two renters asked about that street this week. Shall I come and take the photos so they can see it?

### 7.3 Weekly targets

| Week | New landlords | Live listings (cumulative) | Visited/verified | Renter sign-ups | Inspections booked |
|---|---|---|---|---|---|
| 1–2 | 8 (friends and boards) | 10 | 10 | 15 | 3 |
| 3–4 | 10 | 25 | 20 | 40 | 12 |
| 5–6 | 10 | 40 | 30 | 70 | 25 |
| 7–8 | 10 | 55 | 40 | 100 | 40 |
| 9–12 | 12 | 80 | 55 | 180 | 80 |
| **Day 90** | **50** | **80** | **55** | **180 (100 active)** | **~160 total** |

**Activity maths [Assumption]**: about 5 contacts per landlord signed. So 50 landlords ≈ 250 contacts, about 25 a week: 2 hours of walking and 1 hour of calls a day.

### 7.4 Trust before you're famous
- Founder face and voice: you, on camera, in the area, showing real flats.
- A "Verified by visit" photo set on each listing (dated card in the shot).
- Publish your rules: "Homebase never charges inspection fees. If anyone asks, report them."
- A WhatsApp support number answered within 1 hour, 8am–8pm.
- Real testimonials after real lets: ask permission and use first names only.

---

## 8. Marketing and brand

**Positioning**: *Homebase: genuine Lagos homes, straight from the landlord. See the full cost before you inspect.*

**Messages**
- "Never pay to inspect a house again."
- "Rent + charges + transport. Know your real monthly cost."
- "Talk to the landlord, not five agents."
- For landlords: "Serious renters. No agency fee. Rent records that keep themselves."

**Channels (priority order)**: TikTok and Instagram Reels (house tours), WhatsApp (status, community groups), X (Lagos housing threads; reply with help, not spam), Facebook (landlords 40+, diaspora), campus groups.

**Short-video concepts**
1. "₦___ a year in Yaba: here's everything you get" (60-second tour, full cost on screen).
2. "What this agent charged vs what Homebase shows" (fee breakdown, no names).
3. "3 signs that listing is fake" (education).
4. "We visited before we verified" (behind the scenes).
5. "Your real monthly cost if you work in VI" (true-cost explainer).
6. Landlord voice: "Why I stopped using five agents."
7. Student series: "Off-campus near UNILAG under ₦___".

**Referrals**
- Renter: ₦2,000 airtime when a friend you invite books an inspection (cap 10).
- Landlord: one month of Pro free per landlord referred who lists.

**Paid ads**: start at ₦5,000–₦10,000/day on Meta once there are 30+ live listings. Nigeria CPMs are roughly ₦450–₦5,000 and CPCs ₦30–₦300 depending on objective [Fact, indicative: [Grey](https://grey.co/blog/facebook-ads-cost-nigeria); [Silicon Africa](https://siliconafrica.org/?p=23613)]. Target 18–35s within 10 km of Yaba, interests in renting and relocating. Measure cost per inspection booked, not clicks.

**Launch campaign ("#NoInspectionFee week")**: 7 days of tours, an ambassador push on campus, a giveaway of a ₦50,000 moving-cost voucher (one winner from renters who booked an inspection), and a landlord meet-up at a CDA hall.

### 30-day content calendar
(TT = TikTok, IG = Instagram, FB = Facebook, WA = WhatsApp status/groups, X = X/Twitter)

| Day | Theme | TT / IG Reels | FB | WA / X |
|---|---|---|---|---|
| 1 | Launch | Founder: "Why I built Homebase" (45s) | Same plus text post | Launch broadcast |
| 2 | Tour | Yaba self-con tour, full cost on screen | Carousel | Status: link |
| 3 | Education | "Inspection fee = red flag" | Post | X thread: 7 Lagos rental scams |
| 4 | Tour | Akoka mini flat | Carousel | Status |
| 5 | Landlord | "List free in 5 minutes" screen recording | Landlord group post | DM 10 landlords |
| 6 | True cost | "Cheaper rent, pricier commute" explainer | Post | X poll: how much do you spend on transport? |
| 7 | Community | Q&A stitch: answer renter questions | Live (20 min) | Status |
| 8 | Tour | Surulere 2-bed | Carousel | Status |
| 9 | Education | "What the caution deposit is for" | Post | X thread |
| 10 | Behind the scenes | Verification visit | Post | Status |
| 11 | Tour | Gbagada room-share | Carousel | Status |
| 12 | Student | "Off-campus near UNILAG under ₦___" | Campus group posts | Ambassador push |
| 13 | Landlord story | Landlord testimonial (if available) or "landlord FAQs" | Post | DM 10 landlords |
| 14 | Recap | "2 weeks of Homebase: what we learnt" | Post | Broadcast |
| 15 | Tour | Ebute-Metta flat | Carousel | Status |
| 16 | Education | "Your rights: Lagos tenancy basics" (no legal advice; cite the law) | Post | X thread |
| 17 | Product | "Book an inspection in 30 seconds" | Post | Status |
| 18 | Tour | Onike self-con | Carousel | Status |
| 19 | Roommates | "How our roommate match works (and what we never ask)" | Post | Campus groups |
| 20 | Myth-busting | "Do all agents scam? No, but here's how to check" | Post | X |
| 21 | Live | Weekly live house hunt | Live | Status |
| 22 | Tour | Yaba 1-bed | Carousel | Status |
| 23 | Landlord tools | "Receipts and rent reminders, free" | Landlord groups | DM 10 landlords |
| 24 | Education | "How to read a tenancy agreement" (with a lawyer guest if possible) | Post | X |
| 25 | Tour | Surulere room-share | Carousel | Status |
| 26 | Social proof | "First 20 lets: thank you" | Post | Broadcast |
| 27 | True cost | "VI workers: where to live for under ₦X total" | Post | X |
| 28 | Tour | Gbagada mini flat | Carousel | Status |
| 29 | Referral | "Invite a friend, get airtime" | Post | Broadcast |
| 30 | Month recap | Numbers + what's next | Post | Status + X |

**Production rule**: batch-shoot on two afternoons a week (6–8 tours) and post daily. Each video ends with the listing link and "Never pay to inspect."

---

## 9. Partnerships

| Partner | Approach | What Homebase offers | What you ask for |
|---|---|---|---|
| **Student unions and halls** (UNILAG, YABATECH, LASU) | Student union welfare officer; departmental reps | Free verified off-campus listings, scam-awareness sessions, ambassador stipends | Posts in official groups; a table at fresher events |
| **Universities' student-affairs offices** | Formal letter from a registered company; meet the Dean of Students' office | A list of verified homes near campus; incident reports | Mention in the accommodation guidance |
| **NYSC corps members (Lagos)** | Corps member groups, CDS groups, orientation-period content | "First Lagos home" guides, room-shares near places of primary assignment | Group admin shout-outs |
| **Employers** (tech hubs in Yaba, banks, BPOs) | HR/People leads on LinkedIn | Free relocation shortlist for new hires; later a paid concierge | Pilot with 5 hires |
| **Small developers / block owners** | Site visits, LinkedIn, real-estate events | Free professional listing for all units; management tools | Exclusive first-week listing |
| **Property managers / estate firms (LASRERA-registered)** | Direct meetings | Listing feed, management tools, verified badge | Inventory. Ensure they're registered and their fees are disclosed |
| **Relocation companies / movers** | Partnership email | Referral slot on "Moving checklist" | Discount code for Homebase users (rev-share later) |
| **Payments (Paystack)** | Developer support | — | Split payments setup; startup programme |
| **KYC providers** (Prembly, Dojah, VerifyMe, Youverify; compare) | Sales demos | Volume over time | Startup pricing |
| **Banks / rent finance** (Kwaba-type) | Later, partnership only | Verified homes and tenants | Referral fee (no lending by Homebase) |

---

## 10. Technology and operations

**Keep the current stack.** There's no technical reason to rebuild: Next.js on Vercel, MongoDB Atlas, Cloudinary and Paystack are standard, scale well past your 12-month needs, and are tested.

| Area | Recommendation | Cost / month |
|---|---|---|
| Hosting | Vercel **Pro**; hourly cron | ≈₦31,000 ($20) |
| Database | Atlas **Flex** now, **M10** at ~100 active tenancies or first revenue; continuous backup; monthly restore test | ₦12k–₦47k now; ₦90k–₦130k later |
| Images/documents | Cloudinary (free tier fits about 25 GB); private documents already signed and expiring | ₦0 → ≈₦140k at paid tier (later) |
| Search and location | Fixed Lagos areas list; map pin with OpenStreetMap tiles (free) or Google Places (paid per request; only if needed) | ₦0 |
| Payments | Paystack split payments (blocker 1) | Per transaction |
| Notifications | Email from your domain (Zoho/Google Workspace + transactional SMTP); switch on WhatsApp for enquiries and inspections | ₦10k–₦40k |
| Security | Already strong (CSP, CSRF, rate limits, audit). Add 2FA for admins and a second admin | — |
| Backups | Atlas snapshots plus a monthly export to cold storage | in DB cost |
| Support | WhatsApp Business number; shared inbox (e.g. a free helpdesk tier); FAQ page | ₦0–₦15k |
| Monitoring | Health check exists; add a free uptime monitor (e.g. UptimeRobot) and error alerts to WhatsApp/email | ₦0 |
| Analytics | PostHog or Plausible (privacy-friendly, no ad tracking) for funnels: visit → sign-up → enquiry → inspection → let | ₦0 (free tiers) |

---

## 11. Legal and regulatory (get a lawyer for every ⚖️)

1. **Company registration ⚖️** [Fact]. Register a **private limited company** with CAC. Base fee ≈₦10,000 for share capital up to ₦1m, plus ₦500 name reservation, stamp duty, and usually a lawyer's or agent's fee; ₦30k–₦100k all-in is typical ([CAC fee guide](https://www.cliffedekkerhofmeyr.com/en/guides/africa-corporate/nigeria/incorporation-process/how-much-does-it-cost-to-incorporate-a-company.html); [Olamide Oyetayo Legal](https://olamideoyetayolegal.com/?p=1185)). Also get a TIN and a corporate bank account (needed for Paystack and for trust).
2. **LASRERA ⚖️** [Fact + open question]
   - The Lagos State Real Estate Regulatory Authority Law (2022) requires real estate agents, developers and property managers to register ([Mondaq analysis](https://www.mondaq.com/nigeria/real-estate/1197052/analysis-of-the-lagos-state-real-estate-regulatory-authority-law-2022)).
   - LASRERA says agency fees must be 0–10% ([Lagos State](https://lagosstate.gov.ng/news/Housing%20and%20Lands/view/685588c05e4c9d6cecaa165a)). Registration fees reportedly run up to ₦1m a year for some categories (unconfirmed; [Legit](https://www.legit.ng/business-economy/economy/1664245-stakeholders-urge-lasrera-review-registration-fees-n1-million/)).
   - **I found no explicit rule on listing platforms.** Ask a lawyer whether Homebase as a pure marketplace needs registration, and definitely if you start charging success fees, collecting rent or offering property management services. It's also worth a meeting with LASRERA: being on the regulator's side is a marketing advantage ("we only allow registered agents").
3. **Tenancy law ⚖️** [Fact]
   - The Lagos Tenancy Law 2011 limits advance rent (one year for yearly tenancies, six months for monthly) with penalties. It **excludes Ikoyi, Victoria Island, Apapa and Ikeja GRA** ([summary](https://www.discoverlagos.ng/post/rental-laws-in-lagos-know-your-rights-as-a-tenant); [Leadership](https://leadership.ng/landlords-may-lose-more-income-as-lagos-reviews-tenancy-law/)).
   - The **Tenancy and Recovery of Premises Bill 2025**, which would cap commission at 5% and tighten advance-rent rules, was at committee stage in the latest reports ([Leadership](https://leadership.ng/lagos-caps-commission-at-5-in-new-tenancy-bill-to-rein-in-estate-agents/)). **Watch it**: if it passes, update listing rules (e.g. warn on listings that ask for 2 years upfront).
4. **Data protection ⚖️** [Fact]
   - The NDPA 2023 and the GAID 2025 (in effect since 19 Sept 2025) require lawful basis, notices, security, breach reporting, and **registration** for data controllers "of major importance", with annual compliance audits ([Mondaq](https://www.mondaq.com/nigeria/privacy-protection/1606106/the-nigeria-data-protection-commission-issues-the-general-application-and-implementation-directive-2025-gaid)).
   - Homebase processes IDs, financial records and income. Expect to register. Fees vary by tier and secondary sources disagree (₦10k–₦250k); confirm on [ndpc.gov.ng](https://ndpc.gov.ng/).
   - The app already does data-subject requests, retention and deletion of verification documents, and income privacy.
5. **Payments ⚖️**
   - Don't hold or pool rent. Use Paystack split settlement directly to landlords.
   - Escrow, wallets or lending need CBN licensing or a licensed partner.
6. **Consumer protection ⚖️**
   - The FCCPA covers misleading adverts and unfair terms.
   - Homebase's controls already help: price transparency, honest badges and itemised charges.
   - Write clear refund and complaints policies for paid features.
7. **Rental agreements ⚖️**
   - Don't publish your own tenancy agreement template until a lawyer has drafted it.
   - Offer a "lawyer-reviewed template" later as a paid add-on (a lawyer partnership).
8. **Advertising.** Outdoor and some media ads may need ARCON vetting. Check with the agency or printer before billboards or posters.
9. **Dispute resolution.** Homebase records and mediates; it doesn't adjudicate. Point users to the Lagos Multi-Door Courthouse / Citizens' Mediation Centre for unresolved disputes, and keep exportable records (already built).

**Budget for legal**: ₦250k–₦600k one-off for terms, privacy notice, landlord listing agreement, ambassador agreement and a LASRERA opinion [Assumption; get 3 quotes].

---

## 12. Retention and growth

| Loop | How | Status |
|---|---|---|
| Saved searches and alerts | Daily email; add WhatsApp | ✅ email |
| Rent reminders and receipts | Keeps landlords and tenants returning monthly | ✅ email; add WhatsApp/SMS |
| Landlord dashboard | Listing stats, rent due, repairs | ✅ |
| Repeat renting | When a tenancy nears its end, the tenant gets "Find your next home" with their rental record | ❌ Build in month 3 |
| **Reviews** | Only after a completed inspection (renter rates the accuracy of the listing) or a completed tenancy (both sides). Never anonymous edits, no fake seeds | ❌ Build in month 4+ |
| Referrals | Airtime for renters, free Pro months for landlords | ❌ Build a simple referral code in month 2 |
| Community | Area notes (built), monthly "Lagos rent watch" post, landlord WhatsApp community | ✅ notes |

**North-star metric**: **inspections attended per week** (it proves real homes, real renters and trust). Supporting metrics: live verified listings, % of listings re-confirmed in the last 14 days, median hours to first landlord reply, lets per month, and landlords still active 60 days after letting.

---

## 13. Financial plan (90 days)

### 13.1 Essential launch costs

| Item | One-off | Monthly | 90-day total |
|---|---|---|---|
| CAC company + TIN + corporate account | ₦60,000–₦100,000 | — | ₦60k–₦100k |
| Lawyer: terms, privacy, listing agreement, LASRERA opinion | ₦250,000–₦600,000 | — | ₦250k–₦600k |
| NDPC registration (if applicable) | ₦10,000–₦250,000 | — | ₦10k–₦250k |
| Domain (`.ng`/`.com.ng`/`.com`) | ₦15,000–₦30,000/yr | — | ₦15k–₦30k |
| Vercel Pro | — | ₦31,000 | ₦93k |
| MongoDB Atlas Flex | — | ₦12,000–₦47,000 | ₦36k–₦140k |
| Business email | — | ₦10,000 | ₦30k |
| WhatsApp/SMS notifications | — | ₦15,000–₦30,000 | ₦45k–₦90k |
| ID checks (≈100 × ₦300) | — | — | ₦30k |
| Verification visits (transport, about 60 visits × ₦3,000) | — | — | ₦180k |
| Phone data + WhatsApp Business line | — | ₦15,000 | ₦45k |
| Printing (flyers, dated verification cards, stickers) | ₦60,000 | — | ₦60k |
| Student ambassadors (4 × ₦15,000 from month 2, plus bonuses) | — | ₦80,000 | ₦160k |
| Paid ads (start week 5) | — | ₦150,000–₦300,000 | ₦250k–₦500k |
| Launch giveaway and events | ₦80,000 | — | ₦80k |
| **Subtotal** | | | **≈₦1.42m–₦2.38m** |
| Contingency (10%) | | | ₦140k–₦240k |
| **Total essential, 90 days** | | | **≈₦1.6m–₦2.6m** |

Payment processing: Paystack fees are 1.5% + ₦100 (capped at ₦2,000) per transaction and are passed on to whoever pays (section 6), so they're not in this budget.

### 13.2 Optional (when revenue or funding allows)
- Part-time **field and verification officer**: ₦120k–₦180k/month [Assumption].
- **Customer support / community assistant**: ₦100k–₦150k/month.
- Atlas M10 + backup: ₦90k–₦130k/month.
- Videographer for tours: ₦50k–₦100k/month.
- Google Maps/Places APIs: usage-based.
- Brand design refresh: ₦150k–₦400k.

### 13.3 You vs hires
- **You (months 1–3)**: landlord sales, the first 60 verification visits, filming, the support line, weekly metrics.
- **First hire (around month 2–3)**: field and verification officer (part-time), so you can focus on landlords and partnerships.
- **Second hire (around months 4–6)**: support and community.
- **Retainers, not hires**: lawyer, accountant.

---

## 14. 90-day roadmap

Each row gives the task, why it matters, how to do it, resources, cost, expected result and how to measure it.

### Weeks 1–2: Make it safe to launch

| Task | Why | How | Resources | Cost | Result | Measure |
|---|---|---|---|---|---|---|
| Register company, TIN, bank account | Trust, Paystack, contracts | CAC portal or a lawyer | ID, address | ₦60–100k | Ltd company | Certificate |
| Fix rent money flow | Legal and trust | Paystack split payments (dev, 2–3 days) or disable online rent; settle the one live payment | Developer (me) | ₦0 | Rent goes to landlords directly | No funds held |
| Domain, email, Vercel Pro, Atlas Flex | Credibility, terms, backups | Buy domain; DNS; upgrade plans | Card | ≈₦90k | Real address; backups | Email inbox placement test |
| Lawyer engagement | Terms, LASRERA, NDPC | 3 quotes; brief with this doc | — | ₦250–600k | Reviewed documents | Signed-off docs |
| Change admin password; add 2nd admin | Security | Settings; create-admin script | — | ₦0 | — | Done |
| Enter 50 commute routes | Turns on true cost | Ask commuters; admin editor | 2 hrs/week | ₦0 | True cost works in the corridor | Routes with data |
| List 10 homes from your network | Seed inventory | Visit, film, list with the landlord | Phone, transport | ₦30k | 10 live, visited listings | Live listings |

### Weeks 3–4: Soft launch in the corridor

| Task | Why | How | Resources | Cost | Result | Measure |
|---|---|---|---|---|---|---|
| To-Let board walks (2 streets a day) | Inventory | Photograph boards, call within 2 hours (script 7.2) | Phone | ₦20k transport | +10 landlords | Contacts → signed |
| Build 14-day availability re-confirmation | Trust | Dev (me) | — | ₦0 | Auto-pause stale listings | % re-confirmed |
| Map pin + Lagos area list | Easier listing, better search | Dev | — | ₦0 | Faster listing | Time to publish |
| Recruit 4 ambassadors | Students and listings | Script 7.2; agreement | — | ₦60k/month | Campus presence | Listings and inspections via code |
| Start daily content (calendar days 1–14) | Demand | Batch shoot twice a week | Phone, ring light | ₦25k | Followers, link clicks | Sign-ups from social |
| WhatsApp notifications on | Fast replies | Meta business verification; enable | Business docs | ₦15k/month | Landlords reply faster | Median first-reply time |

### Weeks 5–8: Prove the loop

| Task | Why | How | Resources | Cost | Result | Measure |
|---|---|---|---|---|---|---|
| "#NoInspectionFee" launch week | Awareness | Section 8 | Content, giveaway | ₦80k | Spike in sign-ups | Inspections booked that week |
| Meta ads ₦5–10k/day | Scale demand | Reels of best tours, 10 km radius | Ads account | ₦150–300k/month | Cheaper inspections | Cost per inspection booked |
| ID-check provider integration | Faster, cheaper verification | Pick a provider; dev | — | ₦300/check | Identity badge in minutes | % landlords ID-verified |
| CDA / church visits (2 a week) | Landlords 40+ | Ask for 5 minutes at meetings | Flyers | ₦20k | +10 landlords | Sign-ups per meeting |
| Post-let "add your tenant" prompt | Management habit | Dev | — | ₦0 | Landlords use rent tools | Tenancies created after a let |
| Hire part-time field officer | Free your time | Referral; trial visits | — | ₦120–180k/month | 15 visits a week | Verified listings |

### Weeks 9–12: Revenue tests and partnerships

| Task | Why | How | Resources | Cost | Result | Measure |
|---|---|---|---|---|---|---|
| Featured listings (manual invoicing first) | First revenue | Offer to the 20 most active landlords | Paystack link | ₦0 | 5–10 paying | ₦ revenue |
| Landlord Pro beta | Recurring revenue | WhatsApp reminders as the paid feature | — | ₦0 | 10 beta payers | MRR |
| Employer pilots (3 companies) | B2B demand | LinkedIn HR outreach | Deck | ₦0 | 5 relocations | Hires housed |
| Student union partnership | Next semester's demand | Formal letter, safety talk | Company letterhead | ₦30k | Official mention | Campus sign-ups |
| Referral programme | Cheaper growth | Codes and airtime | — | ₦30k | +20% sign-ups | Referral share |
| Day-90 review | Decide next quarter | Metrics vs targets (7.3) | — | — | Go/no-go on expansion | Section 12 metrics |

---

## 15. Long-term vision

**Realistic with little capital (next 6–24 months)**
- Roommate matching, shared rooms and student housing (built; needs density).
- Corporate relocation concierge.
- A maintenance marketplace of vetted artisans: plumbers and electricians, with a booking fee, building on the repairs module.
- Digital tenancy records as a "rental CV" for renters (with consent).
- Landlord financial reporting and annual statements.
- Utility tracking: meter top-up reminders, shared-bill splitting (no money handling).
- Lagos neighbourhood and rent data reports from your own anonymised data.

**Needs significant capital or a licence (partner, don't build alone)**
- Rent financing / pay-monthly (lending licence or a bank/fintech partner like Kwaba).
- Escrow or holding deposits (CBN licensing).
- Leasing or furnishing your own inventory (Spleet/SmallSmall model; capital-heavy).
- Tenant insurance and rent guarantee (NAICOM-licensed insurer).
- Credit-bureau reporting.
- Property investment or crowdfunding (SEC rules).

**Expanding beyond Lagos.** Expand when Lagos hits, for three months in a row:
- 300+ live listings;
- ≥70% re-confirmed in the last 14 days;
- median time to first enquiry under 7 days;
- ≥40 lets a month;
- revenue covering hosting plus one salary.

Then:
- **Next markets**: **Ibadan** (UI, close to Lagos, similar student and mainland market) or **Abuja** (high rents, strong professional demand). Each state has its own tenancy and agency rules: get local legal advice first.
- **In the app**: add the state to `LAUNCH_STATES` in `src/lib/launch.ts`, enter its campuses and commute zones, recruit 3–4 local ambassadors, and repeat the corridor playbook.

---

## 16. First 10 things to do personally (this week)

1. **Approve the payment fix.** I'll implement Paystack split payments, or turn online rent off today.
2. **Refund or pay out the one live online payment** sitting in your Paystack balance to the right landlord.
3. **Upgrade Vercel to Pro and Atlas to Flex**, then turn on backups.
4. **Buy the domain** and set up email on it.
5. **Register the company (CAC)** and open a corporate account.
6. **Get three lawyer quotes** for terms, privacy, LASRERA and NDPC, using section 11 as the brief.
7. **Change the admin password** and create a second admin.
8. **List 10 homes from people you know**: visit, film and verify each one.
9. **Walk Akoka/Yaba for two afternoons**: photograph every To-Let board and call each number with the script.
10. **Recruit 4 student ambassadors** at UNILAG/YABATECH, and start the 30-day content calendar.

---

### Sources
- Lagos State Government on agency fees (LASRERA): https://lagosstate.gov.ng/news/Housing%20and%20Lands/view/685588c05e4c9d6cecaa165a
- Leadership on the 5% commission cap in the Tenancy Bill: https://leadership.ng/lagos-caps-commission-at-5-in-new-tenancy-bill-to-rein-in-estate-agents/
- Legit on the LASRERA registration fee: https://www.legit.ng/business-economy/economy/1664245-stakeholders-urge-lasrera-review-registration-fees-n1-million/
- Mondaq on the LASRERA Law 2022: https://www.mondaq.com/nigeria/real-estate/1197052/analysis-of-the-lagos-state-real-estate-regulatory-authority-law-2022
- Discover Lagos on Lagos rental laws: https://www.discoverlagos.ng/post/rental-laws-in-lagos-know-your-rights-as-a-tenant
- Leadership on the Lagos tenancy law review: https://leadership.ng/landlords-may-lose-more-income-as-lagos-reviews-tenancy-law/
- Nairametrics on homeownership and rents: https://nairametrics.com/2026/09/01/only-31-of-lagos-residents-own-homes-as-rents-surge-report/
- Leadership on 2025 rent hikes: https://leadership.ng/2025-rent-hikes-defaults-evictions-forex-costs-worsen-real-estate-crisis/
- Guardian on multiple charges: https://guardian.ng/features/how-multiple-charges-are-undermining-real-estate-house-rents-in-lagos/
- Nigeria Housing Market on agency charges: https://www.nigeriahousingmarket.com/news/rising-rent-agency-charges-housing-affordability-crisis
- Pulse on scam agents: https://www.pulse.ng/story/how-to-know-if-a-house-agent-in-lagos-is-trying-to-scam-you-2025021312104997876
- Zikoko house-hunting stories: https://www.zikoko.com/citizen/nigerians-share-horror-house-hunting-stories/
- ICIR on an accommodation scam: https://www.icirnigeria.org/?p=145686
- Guardian on student housing shortage: https://guardian.ng/?p=2644061
- UNILAG News on hostel shortage: https://unilagnews.com/another-session-same-struggle-inside-unilags-hostel-shortage/
- Mushrooms.ng platform comparison: https://mushrooms.ng/blog/best-rental-platforms-nigeria
- StartupBlink Lagos proptech: https://www.startupblink.com/top-startups/lagos-ng/ecommerce-retail/proptech
- Paystack charges: https://support2.paystack.com/hc/en-us/articles/360009881920-What-are-Paystack-s-transaction-charges
- Vercel pricing (third-party summary): https://www.wearefounders.uk/vercel-pricing-2026-what-you-actually-pay-to-host-your-startup/
- MongoDB Atlas pricing (third-party summary): https://managed-db-pricing.pages.dev/blog/mongodb-atlas-pricing-explained/
- Cliffe Dekker Hofmeyr on Nigerian incorporation cost: https://www.cliffedekkerhofmeyr.com/en/guides/africa-corporate/nigeria/incorporation-process/how-much-does-it-cost-to-incorporate-a-company.html
- Olamide Oyetayo Legal on CAC cost: https://olamideoyetayolegal.com/?p=1185
- Mondaq on GAID 2025: https://www.mondaq.com/nigeria/privacy-protection/1606106/the-nigeria-data-protection-commission-issues-the-general-application-and-implementation-directive-2025-gaid
- Grey on Facebook ads cost in Nigeria: https://grey.co/blog/facebook-ads-cost-nigeria
- Silicon Africa on Facebook ads for small businesses: https://siliconafrica.org/?p=23613
