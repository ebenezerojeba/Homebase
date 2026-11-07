# Lagos property marketplace: audit and implementation plan

## Audit (what already exists)

| Area | Existing (2.0) | Gap against the brief |
|---|---|---|
| Stack | Next.js 16 App Router, MongoDB/Mongoose, Zod, Cloudinary storage, session auth with roles (landlord, tenant, admin) and admin permissions | none |
| Listing model | `Listing` (`src/server/models/marketplace.ts`): category, address (state/city/LGA/neighbourhood, private street), approximate map point, bedrooms, bathrooms, furnishing, facilities, full price breakdown in kobo, utilities, availability date, photos with captions, floor plans, video and 360° links, status lifecycle, verification level, moderation, stats | toilets, quarterly rent, negotiable price, last-confirmed date, photo types, listing source, duplicate fingerprint, per-check verification, featured flag |
| Locations | free-text LGA and neighbourhood | the 20 Lagos LGAs and neighbourhoods admins can manage |
| Categories / amenities | 11 categories, 24 facilities | 4-bed, detached, semi-detached, terraced, boys' quarters, commercial; 24-hour power, transformer, water treatment, playground, pet-friendly; grouped amenity picker |
| Photos | Cloudinary uploads, cover = first photo, duplicate-photo flag across accounts, 3 photos required to self-publish | full-screen gallery, photo types (exterior, kitchen…), "awaiting photographs" state |
| Pricing | `moveInBreakdown()` already itemises rent, caution, service, agency, legal, other charges and the total | quarterly, negotiable, price-confirmed date |
| Acquisition | landlord form only | admin entry, CSV/Excel import with dry-run report, partner accounts and partner import, source recorded on every listing |
| Verification | single level set by verification-request decisions | separate contact / ownership evidence / physical inspection checks with who and when; "verified" only when all three are done |
| Search | text, state, city, LGA, neighbourhood, price, category, bedrooms, bathrooms, furnishing, private/shared, facilities, verified, no-agency-fee, available-now, campus, commute; sorts relevance/newest/price/true cost | LGA picker, student-friendly, recently-updated sort, map view |
| Admin | moderation queue (approve / request changes / remove / clear flags), verification queue, reports, audit log | dashboard by status/LGA/category/price, listing detail with checks and audit trail, edit, suspend, archive, feature |
| Data quality | duplicate-photo flag, scam heuristics, report flow | reconfirmation every 14 days with automatic expiry, duplicate-property detection, honest "not provided" display |
| Homepage | "Newly listed" with honest empty state | curated sections (featured, recent, verified, affordable, student, shared, by neighbourhood), each shown only when genuine records exist |
| Demo | none | separate `/demo` area from a static file, every record labelled DEMO, never read from or written to the database |

Production data: 0 listings at the time of this change, so new fields need no data migration beyond index sync and the neighbourhood seed.

## Rules the implementation follows

- No listing, landlord, price, photo or amenity is generated. The only seeded reference data is the list of Lagos LGAs and well-known neighbourhood names (geography, not listings).
- Every listing belongs to a real landlord or partner account and records how it reached Homebase (`source`).
- Admin-entered and imported listings start as drafts. An admin can publish one only after recording a contact check with the landlord.
- Imports never set a verification status; any "verification" column is kept as a note on the source.
- Imported image references are kept as notes. Photos must be uploaded to Homebase storage by the landlord, partner or an admin; Homebase never downloads photos from other websites.
- A published listing must be reconfirmed (price and availability) every 14 days; a reminder goes out at day 10 and it expires from search at day 14.
- Demo records live only in `src/lib/demo-data.ts`, render only under `/demo`, carry a DEMO label on every card and page, and are `noindex`.

## Build order

1. Vocabulary and maths: categories, amenities, photo types, Lagos LGAs, verification derivation, quarterly/negotiable pricing.
2. Models: listing fields, `Neighbourhood`, `ListingImportBatch`, partner profile on users.
3. Services: listing input/derivation, confirmation and expiry, admin entry/edit/checks/status, import (CSV and XLSX, dry run then commit), locations, partners, homepage sections, similar listings.
4. API routes and pages: landlord form and manager, detail page, search filters and map, homepage, admin dashboard/detail/new/import/locations/partners, partner import, demo.
5. Migration (index sync, neighbourhood seed), unit/integration/e2e tests, docs.

## What was built (and how to use it)

| For | Where | What it does |
|---|---|---|
| Landlords | Landlord → Listings | LGA picker (20 LGAs) with neighbourhood suggestions, toilets, quarterly rent, "negotiable", grouped amenities, category rules (a 2-bedroom must have 2 bedrooms), photo types, proof-of-ownership upload, one-tap "Confirm still available" |
| Partners | Landlord → Partner & bulk import | Apply as estate owner / developer / property manager; once approved, import own inventory from CSV/XLSX; listings show the company name |
| Admins | Admin → Listings | Dashboard (status, verification, LGA, category, price range, recent submissions, awaiting confirmation), searchable table |
| Admins | Admin → Listings → a listing | Record contact / ownership / inspection checks (who, how, when), approve, publish, request changes, suspend/restore, archive, feature 14 days, upload and label photos, edit with a note to the landlord, full audit trail |
| Admins | Admin → Add a listing | Enter a listing for an existing landlord account, with a source note; created as their draft |
| Admins | Admin → Bulk import | Template download, "Check file" (every row validated, duplicates found, nothing saved), then import valid rows as drafts |
| Admins | Admin → Locations | Add, rename, move, reorder and hide neighbourhoods per LGA |
| Admins | Admin → Partners | Approve, decline or revoke partners |
| Everyone | /homes | LGA and neighbourhood filters, student-friendly, verified (all checks), recently updated sort, list/map toggle |
| Everyone | /homes/[id] | Full-screen gallery with photo-type filter, property details with "Not stated" where missing, grouped amenities, itemised upfront cost, confirmation date, the three checks with dates, share, similar homes |
| Pitches | /demo (Admin → Demo mode) | Fictional, illustrated records with a DEMO banner and labels; switch back to live data from the banner |

Permissions: listing management, import and locations need `moderation`; ownership and inspection checks and partner decisions need `verification`; a contact check can be recorded with either.

After deploying, run `npm run db:migrate` once (adds the starter neighbourhoods and new indexes; idempotent, deletes nothing).
