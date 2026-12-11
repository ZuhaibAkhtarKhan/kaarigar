# Kaarigar — apna kaam, apni qeemat

**Your job, your price.** A customer posts a household chore (a noisy fan, a leaking tap, an AC that won't cool) and offers a price. CNIC-verified handymen nearby accept it or send a counter-offer within minutes. The customer picks by price, rating and distance, and pays after the work.

**Live:** https://d2dgcj17heo7kr.cloudfront.net · sign in with any Pakistani mobile number.

Built for **AWSome Build Hackathon 1.0 — "Karobar, Redefined"**.
**Tracks:** 01 Orders & Operations · 02 Customers · 03 Growth.

| Customer describes the job | Offers come in | Handyman's feed, in Urdu |
|---|---|---|
| <img src="docs/screenshots/1-home.png" width="250" alt="Customer home screen"> | <img src="docs/screenshots/2-offers.png" width="250" alt="Live offers on a request"> | <img src="docs/screenshots/3-handyman-feed-urdu.png" width="250" alt="Handyman request feed in Urdu"> |

*Screenshots use made-up sample data (people, numbers, reviews). More in [docs/screenshots](docs/screenshots).*

## Who it is for and the problem

Pakistan has about **10.6 million craft and trades workers, 89% of them informal**. Each one is a one-person *karobar*. They find work through people they know and **lose about 8 days a month looking for it**. Customers struggle to find someone they can trust at a fair price, and existing apps are dispatch companies with fixed rate cards where the handyman has no say in the price. Sources and details are in [docs/RESEARCH.md](docs/RESEARCH.md).

Kaarigar works like inDrive, adapted for home repairs:

| For the customer | For the handyman (the micro-business) |
|---|---|
| Sign in with their **mobile number** | Sign in with their number, then **verify their CNIC** before they see any job: **photograph the card and the form fills itself** |
| Describe the job by typing, **speaking** (Urdu, Roman Urdu or English), **taking a photo or recording a short video**; Google Gemini fills in the trade and task | **Leads** pushed to the phone, filtered by **the jobs they take** (a trade such as Electrician, then the tasks they tick inside it) and travel radius, with a ring and vibration; the customer's video **plays right in the request card**, and a tap on the customer shows **their rating, reviews and cancellations** |
| A **Pakistan-wide address**: province → district → city/tehsil → mohalla, house, landmark → a map pin dragged to the exact gate | **Accept** with one tap or **counter-offer** (+100 / +200 / +500) |
| See a **fair-price band** before naming a price | **Read-aloud** job cards and Urdu UI for handymen who read slowly |
| Live offers with rating, jobs done, **verified CNIC badge**, distance and arrival time; tap a handyman to see **their profile and reviews** | Big one-step-at-a-time buttons: on my way → arrived → start work → done |
| **Extra costs need the customer's approval** in the app, with a photo | **Earnings book**: today, week, unpaid jobs, win rate |
| Call or WhatsApp the handyman once hired; the house address is shared only then | **Digital visiting card**: a public profile with reviews, shared on WhatsApp |

## Trust and verification

- **Phone sign-in.** The live demo signs in with the number alone (open sign-in), so anyone can try it. Real SMS codes are built in: set the four `FIREBASE_*` values and the server checks Google's signed ID token itself, accepting only Pakistani mobile numbers.
- **Handymen are identity-checked before they can work.** They photograph both sides of their CNIC and take a selfie holding it; Gemini reads the card front and fills in the number, name, father's name and date of birth for them to check. On submission the server instantly checks the number format, age 18+, and that the CNIC isn't already used by another account. Then Gemini reads all three photos for the reviewer: whether the printed number, name, father's name and date of birth match what was typed (compared in code, not by the model), the expiry date, whether the photos look like a real CNIC, whether the person is holding the card, whether their face matches the card photo, and short notes such as "photo of a screen" or "card marked SAMPLE". Without Gemini, on-server OCR (Tesseract) checks the number, name and date of birth. A **human reviewer** sees the images and the checks side by side and approves, or rejects with a reason the handyman sees. Unverified handymen can't go online, see the feed, or send offers; the server enforces this, not just the UI.
- CNIC images live in a **private, encrypted S3 area** that only reviewers can open through the API.

## Responsible design (the judges' checklist)

- **A person approves every risky action.** Nothing is spent until the customer taps *Confirm & hire*. Extra charges wait for explicit approval. Auto-fill only suggests; a person submits. **No handyman is ever rejected automatically:** Gemini's and the OCR's findings are flags for a human reviewer, labelled "advice only", and a rejection needs a written reason.
- **Privacy.** Before hiring, handymen see only the mohalla and city and a location rounded to about 1 km. The house, landmark, exact pin and phone number are revealed after hiring. CNIC data is visible only to reviewers.
- **No made-up data in the app.** Every account and job is created by a real sign-up. The sample CNIC images in [samples/](samples/) are invented and stamped "SAMPLE – NOT A REAL CARD".

## Use of AWS

| Service | What it does here |
|---|---|
| **Amazon S3** | Stores job photos and videos, extra-cost photos and CNIC/selfie images in one private bucket (CNIC images under a separate `cnic/` prefix with server-side encryption). Videos are streamed to S3 from a temp file, never held in memory. Job photos and videos are served through 1-hour presigned links; CNIC images are streamed only to reviewers. Code: [server/src/services/storage.ts](server/src/services/storage.ts) |
| **Amazon EC2** (free tier, IAM instance role) | Hosts the single container. S3 access comes from the instance role, so no AWS keys are stored in the app. Guide: [docs/DEPLOY_AWS.md](docs/DEPLOY_AWS.md) |
| **Amazon CloudFront** | Serves the app over HTTPS at a `cloudfront.net` address (caching off, so offers and uploads go straight through). |

## Use of AI (Google Gemini, optional)

| Where | What Gemini does | Without Gemini |
|---|---|---|
| Posting a job | Reads the text, looks at the photo and watches the video (sound included: the customer can just say what is wrong), and picks the trade and task from the catalog, with a title in English, Urdu and Roman Urdu and the urgency | Keyword rules over English, Roman Urdu and Urdu |
| CNIC form | Reads the card front so the handyman doesn't have to type | The handyman types |
| CNIC review | Reads front, back and selfie: printed details, expiry, real-card look, card in hand, face vs card photo, notes | OCR checks number, name and date of birth |

Every answer is JSON checked against a schema and validated by the server, and every feature falls back to its non-AI version if Gemini is off or fails. Code: [server/src/services/gemini.ts](server/src/services/gemini.ts), [ai.ts](server/src/services/ai.ts), [cardReader.ts](server/src/services/cardReader.ts). Details: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#using-gemini-safely-servicesgeminits).

## Run it locally

Requires Node.js 24 or later (it uses the built-in `node:sqlite` and runs TypeScript directly).

```bash
npm install
cp .env.example .env   # then set DEV_LOGIN=1 and ADMIN_PHONES=<your number>
npm run build          # builds the React app into client/dist
npm start              # http://localhost:8080
```

Optional: put a Gemini key (from Google AI Studio) in `.env` as `GEMINI_API_KEY`, then run `npm run check:gemini` to confirm it works with the sample requests and the made-up cards in [samples/](samples/).

With `DEV_LOGIN=1` the 6-digit sign-in code is printed in the server console instead of being sent by SMS (development only; it is switched off when `NODE_ENV=production`). Without `DEV_LOGIN` or Firebase the app uses open sign-in: the number alone signs you in, no code (`OPEN_LOGIN=0` turns this off). For real SMS, fill in the `FIREBASE_*` values: setup steps are in [docs/DEPLOY_AWS.md](docs/DEPLOY_AWS.md#firebase-phone-sign-in).

To review CNICs, sign up with a number listed in `ADMIN_PHONES`; a **Review handyman CNICs** link appears on the profile page.

For development with hot reload: `npm run dev` and open http://localhost:5173.

## Architecture in one picture

```
 Phone browser (React PWA, Urdu / Roman Urdu / English)
   │  Firebase SMS sign-in ──► Google      ▲ Socket.IO: "job X changed"
   │  HTTPS (REST)                          │
   ▼                                        │
 ┌──────────────── Node.js server (Express 5) ────────────────────┐
 │ auth.ts             verifies Firebase ID tokens (jose)         │
 │ services/jobs.ts    all job rules                              │
 │ services/verification.ts  CNIC checks + reviewer queue         │
 │ services/gemini.ts, ai.ts, cardReader.ts ─────► Google Gemini  │
 │   (requests, job photos/videos, CNICs; OCR/keyword fallback)   │
 │ services/locations.ts     province/district/city lists         │
 │ services/geocode.ts       OpenStreetMap lookup for the map     │
 │ services/storage.ts ───────────────────────────► Amazon S3     │
 │ SQLite (node:sqlite) on the instance disk                      │
 └────────────────────────────────────────────────────────────────┘
```

More detail, including the job state machine: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Project layout

```
server/src/
  index.ts                   HTTP server, static app, timers
  routes/api.ts              REST endpoints and input validation (zod)
  auth.ts, tickets.ts        Firebase token check, sessions, sign-up tickets
  services/jobs.ts           job lifecycle: post, offer, hire, status, extras, complete
  services/verification.ts   CNIC verification: checks, card reading, review decisions
  services/gemini.ts         Gemini REST client: JSON answers, model fallback
  services/cardReader.ts     Gemini reads CNIC photos (form fill and reviewer checks)
  scripts/check-gemini.ts    npm run check:gemini
  services/pricing.ts        fair price from the catalog plus completed-job history
  services/ai.ts             reads job text, photo and video: Gemini, with keyword-rule fallback
  services/locations.ts      Pakistan's provinces, districts, cities/tehsils
  services/geocode.ts        place name → map position (OpenStreetMap Nominatim)
  services/storage.ts        S3 or local photos and videos (video type checked from its bytes)
  services/playable.ts       ffmpeg makes an H.264/AAC MP4 copy of each video so every phone can play it
  data/pk-locations.json     7 provinces/territories, 177 districts, 696 cities/tehsils
  views.ts                   what each role may see (privacy rules)
  catalog.ts                 trades, tasks, price bands, keywords
client/src/
  pages/Login.tsx            SMS sign-in and sign-up with address
  components/AddressPicker   province → district → city → address → map pin
  components/video.tsx       record (up to 1 min, about 1 MB per 7 s) or choose a video; upload progress; player
  pages/pro/Verify.tsx       CNIC submission and status
  pages/Admin.tsx            reviewer queue
  pages/customer/*, pages/pro/*  posting, offers, tracking, feed, earnings
docs/                        research, architecture, deployment, demo script, submission text
samples/                     made-up CNIC images stamped SAMPLE, for testing
```

The locations list is built from the PBS 2023 Census district/tehsil tables, OCHA/HDX administrative boundaries (GB and AJK), and notified district changes up to July 2026. Known gaps are listed in the file's `gaps` field.

## Built during the hackathon

All code in this repository was written during the hackathon (11–12 Dec 2026), with Claude Code as a coding assistant. No earlier code was reused. Open-source libraries are listed in `package.json`.
