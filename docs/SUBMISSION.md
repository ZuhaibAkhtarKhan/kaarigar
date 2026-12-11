# Submission text

Copy the version that fits the form. Replace the video link first.

- **Repository:** https://github.com/ZuhaibAkhtarKhan/kaarigar
- **Demo video:** YOUR_VIDEO_URL
- **Live app:** https://d2dgcj17heo7kr.cloudfront.net (sign in with any Pakistani mobile number, e.g. 0300 1234567)

## Short version (about 100 words)

**Kaarigar: inDrive for handymen.** A customer posts a home repair by typing, speaking, or just taking a photo or a short video, names a price, and CNIC-verified handymen nearby accept or counter-offer within minutes. Each handyman is a one-person business. Kaarigar gives them leads, a fair price they agree to, an Urdu interface they can have read aloud, and an earnings book. Handymen are verified by CNIC: Gemini reads the card and selfie, and a person approves. House addresses stay hidden until hire, and extra charges need the customer's approval. It runs on AWS: EC2 behind CloudFront, plus a private, encrypted S3 bucket for photos and ID documents.

## Full version

**Kaarigar — apna kaam, apni qeemat (your job, your price).** Track: Karobar, Redefined (Orders & Operations · Customers · Growth).

**The problem.** Pakistan has 10.56 million craft and trades workers, and 89% of them work informally (PBS Labour Force Survey 2024-25). Each is a one-person *karobar* that finds work through people it knows. Lahore day labourers lose about 8 days a month searching for work (LUMS, 2023). Customers can't find someone they trust at a fair price. Existing apps are dispatch companies with fixed rate cards, so the handyman has no say in the price.

**What we built.** A mobile web app that works like inDrive for home repairs:
- **Customers** describe the job by typing, speaking (Urdu, Roman Urdu or English), or just taking a photo or recording a short video of the problem. Google Gemini watches and listens to it and picks the trade and task, and a fair-price band guides the offer. Addresses work anywhere in Pakistan, from province down to a pin on the gate.
- **Handymen** get leads pushed to their phone, accept with one tap or counter-offer, and follow one big button at a time: on my way, arrived, start work, done. They also get an earnings book and a WhatsApp visiting card. Everything is in Urdu, Roman Urdu or English, with read-aloud.
- **Trust.**
  - Your mobile number is your account. SMS codes (Firebase Authentication) are built in and switch on with four settings; the live demo signs in with the number alone so judges can try it.
  - No handyman sees a job until their CNIC is checked. They photograph the card and the form fills itself. Gemini then checks the printed details against what was typed, the expiry, and whether the selfie matches the card photo.
  - A human reviewer approves, or rejects with a reason.

**Responsible by design.**
- A person approves every risky action. Nothing is spent until the customer confirms a hire, and extra charges need their approval.
- No handyman is rejected by a machine. AI findings are labelled "advice only" for the reviewer.
- The house address and phone number are revealed only after hiring.
- Every AI feature falls back to a non-AI version (keyword rules, on-server OCR) if Gemini is unavailable.
- The only sample data is invented ID cards stamped "SAMPLE – NOT A REAL CARD".

**AWS.**
- **Amazon S3** stores job photos, job videos and CNIC/selfie images in one private bucket. ID documents are under an encrypted prefix that only reviewers can open; job photos are served through short-lived presigned links.
- **Amazon EC2** (free tier) hosts the app. An IAM instance role gives it access to S3, so no AWS keys are stored in the code.
- **Amazon CloudFront** serves the app over HTTPS on a `cloudfront.net` address, which works on networks that block other hosting addresses (our campus firewall did).

**Tech.** React 19 PWA, Node.js 26 with Express 5 and Socket.IO for live offers, and SQLite. Firebase Authentication can send SMS codes and Google Gemini handles vision and language, with OpenStreetMap maps and a Pakistan-wide list of 7 provinces/territories, 177 districts and 696 cities/tehsils.

**Next.** NADRA Verisys for authoritative CNIC checks, JazzCash and Easypaisa payouts, and WhatsApp notifications. Revenue would come from a small flat fee per completed job, not a commission.
