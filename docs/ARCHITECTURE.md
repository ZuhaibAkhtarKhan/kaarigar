# Architecture

## Goals that shaped it

1. **Works on a cheap Android phone on patchy 4G.** A mobile-first web app (no app-store install), photos compressed on the phone before upload, videos recorded in the app at a low bitrate (about 1 MB per 7 seconds) with upload progress and cancel, and live updates that fall back to polling.
2. **Real, end to end, with rules enforced on the server.** Every rule (who can hire, who can see the address, when work may start) lives in one service module. The UI only reflects state.
3. **Cheap to run.** One free-tier server, SQLite on its disk, S3 for images, and Firebase's free SMS allowance for sign-in.
4. **Responsible by construction.** Money moves only on explicit human taps, identity decisions are made by people, and private data is revealed only when needed.

## Components

| Part | Tech | Why |
|---|---|---|
| Client | React 19, Vite, Tailwind v4, React Router, Leaflet + OpenStreetMap | Fast to build, small, and gives an app-like feel. RTL support for Urdu. Maps cost nothing. |
| Server | Node.js 26, Express 5, TypeScript run directly by Node | One process, no build step for the server |
| Database | SQLite via built-in `node:sqlite` | No database server to run. Plenty for a city launch. Moving to Postgres later is a small change. |
| Live updates | Socket.IO | The server sends only "job X changed" to the right users and clients re-fetch. One source of truth, so no drift between tabs or phones. |
| Phone sign-in | Firebase Authentication (SMS + invisible reCAPTCHA); server verifies the ID token with `jose` against Google's public keys | Real SMS without running an SMS gateway; the server never trusts the browser's word for a phone number |
| AI (optional) | Google Gemini via its REST API ([services/gemini.ts](../server/src/services/gemini.ts)), JSON answers checked against a schema | Reads Urdu/Roman Urdu requests, job photos and job videos (with their sound); reads CNIC photos for the form and for the reviewer. Free tier is enough for a pilot |
| CNIC OCR (fallback) | `tesseract.js` on the server, one card at a time | Used when Gemini is off or unavailable. Free, runs offline after a one-time model download |
| Places | Bundled list of provinces, districts and cities/tehsils; OpenStreetMap Nominatim (server-side, cached, 1 req/s) to centre the map | Consistent addresses across all of Pakistan at no cost |
| Images | Amazon S3 (private): `jobs/` via presigned links, `cnic/` encrypted and reviewer-only | Durable and cheap; nothing is public |
| Voice | Browser Web Speech API (`ur-PK`), `speechSynthesis` for read-aloud | Free and runs on the phone |

## Job lifecycle (state machine)

```
            raise price (customer)
               ┌───┐
               ▼   │
 post ──►   OPEN ──┴──► verified handymen send offers (accept at price / counter)
             │  │
   60 min    │  └─ customer taps "Confirm & hire" on one offer
   no hire   │                 │
     ▼       │                 ▼
  EXPIRED    │             ASSIGNED ──► ON_THE_WAY ──► ARRIVED
             │                 │  handyman cancels: back to OPEN, other offers revived
             ▼                 ▼
         CANCELLED        "Start work" (only after ARRIVED)
                               │
                               ▼
                          IN_PROGRESS ── extra cost? ──► customer approves / declines
                               │
                    "Job done" (blocked while an extra is pending)
                               ▼
                          COMPLETED ── payment recorded (cash / JazzCash / Easypaisa / bank / other)
                                       both sides rate each other
```

Guards enforced in [services/jobs.ts](../server/src/services/jobs.ts):
- A handyman can offer only when **CNIC-verified**, online, takes the job and is within 1.5× their travel radius. "Takes the job" means the trade is in their skills and, if they ticked only some of that trade's tasks, the request's task is one of them. A request with no specific task goes to everyone in the trade. The same rule picks whose feed and phone a request reaches ([catalog.ts](../server/src/catalog.ts) `proCovers`).
- Offers must be between Rs 100 and 3× the customer's price. Customer offers below 40% of the fair minimum are refused, with the fair band shown.
- A handyman with an active job cannot be hired again until it is finished.
- Hiring runs in a transaction: one offer accepted, the others expired.
- At most 3 open requests per customer. Every job address must be a valid province → district → city combination with a pin inside Pakistan.

## Sign-in and sign-up

1. The browser asks Firebase to text a 6-digit code to the number (behind an invisible reCAPTCHA).
2. After the code is entered, Firebase gives the browser a signed ID token. The server verifies its signature, issuer, audience and age, and reads the phone number from it.
3. A known number gets a session token. A new number gets a 30-minute **sign-up ticket** (HMAC-signed) so the person can fill in their role, name, skills and address without a second SMS.

Without Firebase, open sign-in skips steps 1–2: the number typed is taken as the account (`OPEN_LOGIN=0` turns it off). `DEV_LOGIN=1` swaps step 1–2 for a code printed in the server console, for local development only. It is ignored in production.

## CNIC verification ([services/verification.ts](../server/src/services/verification.ts))

```
 handyman submits ─► instant checks: format, age ≥ 18, CNIC not used by another account
        │                    (failures are refused with a clear message)
        ▼
   PENDING ─► the card is read in the background:
        │      Gemini: number, name, father's name, DOB, expiry; do the photos look like a real
        │              CNIC; is the person holding a card; does the selfie face match the card photo;
        │              short notes (blur, photo of a screen, "SAMPLE" printed, …)
        │      or, if Gemini is off or fails, OCR: number, name, DOB
        │      The server, not the model, compares what was read with what was typed.
        │      (results are flags for the reviewer, never an automatic rejection)
        ▼
 reviewer (ADMIN_PHONES) sees card, selfie and flags ─► APPROVED: can go online; name locked to CNIC
                                                    └► REJECTED + reason: handyman fixes and resubmits
```

The handyman is told the outcome live over the socket. A CNIC can belong to only one approved account; this is checked again at approval time.

Before submitting, the handyman can let Gemini fill the form: photographing the card front sends that one image to `POST /verification/read-card`, which returns the printed number, name, father's name and date of birth (not stored, rate-limited to 10 an hour per handyman). The handyman checks and corrects the fields, so the later automatic comparison is still meaningful: it flags any field changed away from what the card says.

## Addresses

The address picker asks in the order people think about it: province/territory, district, city or tehsil (all from [data/pk-locations.json](../server/src/data/pk-locations.json)), then free-text mohalla/sector (required), house/street and nearest landmark. As each part is chosen, the server geocodes it so the map jumps there. The person then drags the pin (or uses GPS) to their exact gate. The server re-validates the place names and that the pin is inside Pakistan.

## Fair-price engine

[services/pricing.ts](../server/src/services/pricing.ts) starts from researched price bands per task ([catalog.ts](../server/src/catalog.ts), sources in RESEARCH.md). As completed jobs build up, it blends in the 25th–75th percentile of what customers actually paid for that task, reaching full weight at 20 jobs. Customers see the band before choosing a price. Handymen see each request tagged *below market*, *fair* or *above market*.

## Videos that play on every phone

Phones record in different formats: iPhones HEVC in MOV, Chrome VP9 or H.264 in MP4, Firefox VP8 in WebM, and no phone plays all of them. After an upload, [services/playable.ts](../server/src/services/playable.ts) asks ffmpeg (installed in the Docker image) what the file holds. H.264 video with AAC sound in MP4 already plays everywhere and is left alone. H.264 in another container is copied into MP4 without re-encoding. Anything else is converted to H.264/AAC, at most 1280 px on the long side. This runs in the background, one video at a time, so the customer never waits for it. `/files/<original>` serves the copy once it exists; until then, or if ffmpeg is missing or fails, it serves the original. The original stays in S3 for Gemini. `VIDEO_CONVERT=0` turns this off.

## Understanding the request

With `GEMINI_API_KEY` set, [services/ai.ts](../server/src/services/ai.ts) sends the customer's description and, if they added one, the job photo and video to Google Gemini. A photo or video alone is enough ("this is a ceiling fan → electrician, fan repair"), and Gemini listens to the video's sound, so a customer can simply film the leak and say "sink ke neeche se paani aa raha hai". Videos up to about 14 MB are sent whole (Gemini takes 20 MB per request); for bigger ones Gemini gets the still frame the phone took. The JSON schema allows only the catalog's trades, and the server discards any trade or task that isn't in the catalog anyway. Gemini also writes a short title in English, Urdu and Roman Urdu and judges urgency.

If Gemini is not set up, fails or takes over 15 seconds, the server instead matches the text against keywords for each trade and task in English, Roman Urdu and Urdu script (word-start matching for Latin text, so "pankhay" finds "pankha"; whole-word matching for short words like "ac"). Either way it only suggests: the customer sees the trade, task and urgency and can change them before posting.

## Using Gemini safely ([services/gemini.ts](../server/src/services/gemini.ts))

- **Never required.** Every call has a non-AI fallback (keyword rules, on-server OCR, typing the CNIC by hand), so a missing key, an outage or a used-up free quota only removes the convenience.
- **Model choice.** `GEMINI_MODEL` pins a model. If it's empty, the newest Flash models are tried in turn: a retired model (404), a used-up free quota (429) or an overloaded model (5xx) moves on to the next, and the first that answers is remembered.
- **Answers are data.** Each request asks for JSON matching a schema (`responseJsonSchema`; if an API version refuses it, the schema goes in the prompt instead). The server validates every field and never acts on the model's say-so: catalog keys are checked, dates are re-parsed, and the CNIC comparisons are done in code.
- **People decide.** Gemini's card findings are advice on the reviewer screen, labelled with the model that produced them.
- `npm run check:gemini` tests a key against sample requests and the made-up cards in `/samples`.

## Privacy rules ([views.ts](../server/src/views.ts))

| Data | Customer | Handyman before hire | Hired handyman |
|---|---|---|---|
| Area, job text, photo, video | ✓ | ✓ | ✓ |
| Mohalla / sector, city | ✓ | ✓ | ✓ |
| Exact pin | ✓ | rounded to ~1 km | ✓ |
| House / street, landmark | ✓ | ✗ | ✓ |
| Phone numbers | the hired handyman's | ✗ | the customer's |
| CNIC number and images | ✗ | own only (status) | ✗ — reviewers only |

## What we'd do next

- NADRA Verisys (paid) as an authoritative CNIC check alongside Gemini's reading, and a dedicated liveness check for the selfie.
- WhatsApp Business notifications for new offers; payouts through JazzCash or Easypaisa APIs.
- Postgres (Amazon RDS) and multiple server instances with the Socket.IO Redis adapter.
