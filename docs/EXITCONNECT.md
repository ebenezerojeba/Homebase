# ExitConnect

ExitConnect lists homes before they are empty. An outgoing tenant announces the home, the landlord approves (or declines) the listing, and people who need a home contact the tenant, visit, and are chosen **by the landlord**.

It covers three categories in one search:

| Category | Who lists it | Stored in |
| --- | --- | --- |
| Upcoming vacancy | outgoing tenant | `ExitListing` (`type: upcoming_vacancy`) |
| Room replacement | tenant giving up a room | `ExitListing` (`type: room_replacement`) |
| Direct from landlord | landlord | the existing `Listing`, read into the same search and never copied |

## Code map

| Part | Where |
| --- | --- |
| Rules shared by server, UI and tests (statuses, who may change them, fees, labels) | `src/lib/exit-connect.ts` |
| Models | `src/server/models/exit-connect.ts` |
| Services | `src/server/services/exit-{listings,approvals,enquiries,inspections,admin}.ts` |
| API | `src/app/api/exit-connect/**`, `src/app/api/admin/exit-connect/**` |
| Public pages | `src/app/(market)/exit-connect/**` |
| Tenant, landlord and admin pages | `src/app/{tenant,landlord,admin}/exit-connect/**` |
| Components | `src/components/exit/**` |
| Tests | `tests/unit/exit-connect.test.ts`, `tests/integration/exit-connect.test.ts`, `tests/e2e/exit-connect.spec.ts` |

Messaging, notifications, reports, blocking, photo storage, sessions, rate limits and the audit log are the ones the rest of Homebase uses.

## Data model

| Model | Purpose | Key constraints |
| --- | --- | --- |
| `ExitListing` | the home or room, its costs, dates and status | belongs to the tenant (`ownerId`); `landlordId` is set by a tenancy or an approval; at most 3 open listings per person |
| `LandlordApproval` | one request to one landlord about one version of the terms | one pending request per listing; only the token's hash is stored; the terms shown are frozen in `terms` |
| `ExitEnquiry` | one seeker's interest in one listing | one active enquiry per seeker and listing |
| `ExitInspection` | one visit | one active visit per seeker and listing; two people can't be confirmed for the same home and time |

Relationships: `ExitListing.ownerId`, `landlordId` and `reservedForId` → `User`; `tenancyId` → `Tenancy`; `propertyId` → `Property`; `imageAssetIds` → `Asset`; `ExitEnquiry.conversationId` → `Conversation`. Existing models gained only optional fields and new enum values, so no data migration is needed. Create the new indexes with `npm run db:indexes`.

## Listing status

```
draft → pending_landlord_approval → landlord_approved → active → reserved → occupied
                    ↓                        ↓
             landlord_rejected ←─────────────┘ (approval taken back)
```

A listing can also be `withdrawn` or `expired`. `EXIT_TRANSITIONS` lists every allowed change and who may make it; anything missing is refused. Only the landlord can move a listing to approved, reserved or occupied.

Pending listings are public but always labelled "Landlord approval pending". They accept messages, not inspections.

## Landlord approval

1. The tenant adds at least 3 photos and asks for approval. If the listing started from a Homebase tenancy, the request can only go to the landlord on that tenancy. Otherwise the tenant gives the landlord's name and email.
2. The landlord gets an email with a private link (256-bit token, 14 days). The tenant never sees the link, and the API response doesn't contain it.
3. The landlord signs in with a verified landlord account, checks the address, tenant, rent and dates, and confirms three statements before approving. Declining needs a reason.
4. The public label depends on what Homebase knows about the approver:

| Label | Meaning |
| --- | --- |
| Landlord approved | approved by the landlord on a Homebase tenancy, or by someone whose ID Homebase checked |
| Approved, landlord not verified | approved through the link by someone Homebase hasn't identified |

Changing the rent, fees, dates or other approved terms hides the listing, cancels open visits and needs a new approval. The landlord can take approval back at any time before the home is let.

**Approval, identity and property ownership are three separate facts.** They are stored, decided and displayed separately, and none implies another. Approval doesn't prove who owns the property.

## API

JSON in and out. Signed-in calls use the session cookie; changes also need a same-origin request. Money is sent in whole naira and stored in kobo. Records you may not see return 404.

### Public

| Call | Notes |
| --- | --- |
| `GET /api/exit-connect/listings` | `q`, `category` (`upcoming_vacancy`, `direct_landlord`, `room_replacement`), `lga`, `neighbourhood`, `type`, `min`, `max` (naira per year), `availability` (`now`, `upcoming`), `by` (date), `approved=1`, `no_fee=1`, `amenities` (comma-separated), `sort` (`newest`, `earliest`, `price_low`, `price_high`), `page`, `pageSize` (max 48) |
| `GET /api/exit-connect/listings/:id` | street address included only for people allowed to see it |

### Tenant who is leaving

| Call | Body |
| --- | --- |
| `POST /listings` | listing details; creates a draft |
| `PATCH /listings/:id` | same body; returns `approvalReset` |
| `DELETE /listings/:id` | withdraws; the record is kept for the audit trail |
| `POST /listings/:id/request-approval` | `landlordName`, `landlordEmail`, `landlordPhone?` (ignored when a tenancy already names the landlord) |
| `POST /listings/:id/actions` | `action`: `pause`, `resume`, `open`, `renew`, `withdraw`; `note?` |

Photos go through the existing `POST /api/assets`.

### Landlord

| Call | Body |
| --- | --- |
| `GET /approvals` | requests addressed to this account |
| `POST /approvals/:id/approve` | `capacity` (`owner`, `authorised_manager`), `confirmsProperty`, `confirmsTenant`, `confirmsTerms` (all `true`), `token` when using the link, `note?` |
| `POST /approvals/:id/reject` | `note` (required), `token?` |
| `POST /listings/:id/actions` | `release`, `mark_occupied`, `revoke_approval` |
| `POST /enquiries/:id/conversation` | opens a chat with an applicant |

### Enquiries, inspections and reports

| Call | Body |
| --- | --- |
| `POST /listings/:id/enquiries` | `message`, `interested`, `moveInDate?`, `occupants?` |
| `GET /enquiries` | `box` (`received`, `sent`), `listingId?`, `page` |
| `PATCH /enquiries/:id` | `shortlist` (tenant), `approve` (landlord only), `decline`, `withdraw` (seeker) |
| `POST /listings/:id/inspections` | `startsAt`, `note?` |
| `GET /inspections` | `box` (`hosting`, `visiting`), `listingId?`, `page` |
| `PATCH /inspections/:id` | `confirm`, `decline`, `propose` (with `startsAt`), `cancel`, `complete`, `no_show` |
| `POST /listings/:id/report` | `reason`, `details?`; joins the normal report queue |

Paths in the tables above are relative to `/api/exit-connect`.

### Admin

`GET /api/admin/exit-connect` (`status`, `type`, `flagged=1`, `q`, `page`) and `POST /api/admin/exit-connect/:id` (`remove` or `clear_flags`, `note?`). Both need the `moderation` permission; the numbers tab in the admin page needs `analytics`. An admin cannot approve a listing for a landlord.

## Money

- ExitConnect takes no payment and has no way to send one. Listings and messages warn people not to pay before the landlord agrees.
- Fees are shown as three statements: what Homebase charges, what the person listing charges, and what a third party charges. "No agency fee" appears only when the fee is zero **and** the person listing confirmed that nobody charges one.
- Listing text that asks for money, or names another person's ethnicity, religion, disability or family status as a condition, is flagged or refused.

## Scheduled work

`marketplace.exit_connect` runs daily with the other jobs. It lapses unanswered approvals (the listing goes back to draft), warns owners before a listing expires, expires old listings, reminds both sides of visits in the next 24 hours and clears visit requests nobody answered. It is safe to run twice.

## Trying it locally

Start the app as described in the README, then:

1. Register a renter, open **ExitConnect → List a home you're leaving**, finish the four steps and add 3 photos.
2. Ask for approval, giving a second email address as the landlord. With `EMAIL_PROVIDER=console` the link is printed in the server console.
3. Open the link in a private window, register or sign in as a landlord with that address, and approve.
4. Register a second renter, message the owner with "considered as the next tenant" ticked, and request an inspection.
5. As the landlord, choose that person. The listing becomes Reserved.

`npx playwright test exit-connect` runs the same journey against a production build.

## Limits

- Tenants' ExitConnect listings have no exact map point, so they are listed by area and the /homes map leaves them out.
- Photo ownership and floor condition can't be proven by software. Repeated photos are flagged for an admin.
- Lagos only, like the rest of the marketplace.
