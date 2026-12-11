# 3-minute demo script

**Before you go on**
- Add three Firebase test numbers with fixed codes (Authentication → Phone → *Phone numbers for testing*), e.g. customer `+92 300 0000001`, handyman `+92 300 0000002`, reviewer `+92 300 0000003`. Put the reviewer's number in `ADMIN_PHONES`.
- Run the Gemini check on the server (see [DEPLOY_AWS.md](DEPLOY_AWS.md#8-check-gemini)) and make sure it ends with "Gemini works."
- Sign up the customer and the handyman beforehand. As the handyman, open **CNIC verify karein**, photograph the sample card front from [samples/](../samples/) (on a second screen or printed) and let the form fill itself. Add the back and a selfie of a team member holding the printed sample, then submit. **Leave it pending.** Use only the sample card, never anyone's real CNIC.
- Record a 5–10 second video on a phone of a ceiling fan that won't spin (or any broken fixture), saying what is wrong in Urdu, e.g. "pankha chal nahi raha". Copy it to the laptop for Window A. (On a phone, **Abhi record karein** records inside the app; a photo works too.)
- Three windows at phone width: A customer, B handyman, C reviewer. Unmute the laptop so the offer chime is audible.

| Time | Say | Do |
|---|---|---|
| 0:00 | "Pakistan has 10.6 million tradespeople, almost all informal. Each one is a one-person business that loses about 8 days a month just finding work. Customers can't find someone they trust at a fair price. We built **Kaarigar**: inDrive for handymen." | Show Window A home |
| 0:20 | "Trust comes first. Every number is verified by SMS, and no handyman sees a job until their CNIC is checked. Rafiq didn't type anything: he photographed his card and Gemini filled the form. When he submitted, Gemini read the card and his selfie: number, name, father's name, birth date, expiry, and whether his face matches the card. It even noticed this is a sample card. That's advice only. A person decides." | Window C: the review card with its checks and Gemini's notes → **Approve**. Window B flips to verified live. |
| 0:55 | "Ayesha doesn't have to type anything. She films the fan for a few seconds and says what's wrong. Gemini watches and listens, and the app knows it's an electrician job, in Urdu, Roman Urdu or English. Her address works anywhere in Pakistan: province, district, city, her mohalla, and a pin on her gate. The house is shown only to the handyman she hires." | Window A: **Nayi request** → **Video lagayein** → **Phone se chunein** → the fan video → the service picks itself → show the address and the fair-price bar → post. |
| 1:20 | "Rafiq's phone rings, in Urdu if he wants, read aloud if he needs it. He can watch her video before he goes. He accepts, or counter-offers like inDrive." | Window B: go online, the request appears with its video, tap the speaker, **Qubool**. |
| 1:35 | "Offers come in live with rating, verified badge, distance and arrival time. Nothing is spent until she confirms." | Window A: **Confirm & hire**. |
| 1:50 | "Now he gets her exact address and landmark, and they can call or WhatsApp. One big button at a time: on my way, arrived, start work." | Window B: *nikal gaya* → *pohanch gaya* → **Kaam shuru karein** |
| 2:05 | "The capacitor is dead. He can't just add it to the bill: it goes to Ayesha for approval, with a photo." | Window B: **Extra kharcha** → send. Window A: **Manzoor**. |
| 2:25 | "Job done. He records cash, JazzCash or Easypaisa; both sides rate each other. And this is his *karobar* book: earnings, unpaid jobs, win rate, and a WhatsApp visiting card." | Window B: done → Cash → **Kamai** tab |
| 2:45 | "Urdu, Roman Urdu, English, on any phone browser. Running on AWS: EC2 and a private, encrypted S3 bucket for photos, videos and ID documents, with Gemini reading requests, videos and cards." | Switch Window B to اردو |

If Gemini is slow or down during the demo, nothing breaks: the request is matched by keywords and the card is read by on-server OCR. Say so; it shows the fallback design.

## Likely questions

- **How is the CNIC really verified?** Format, age and uniqueness are checked instantly. Gemini reads the card photos and the selfie: the printed details (compared with what was typed by our code, not by the model), the expiry, whether it looks like a real card, and whether the selfie face matches the card photo. Then a human reviewer decides. NADRA's Verisys API is paid, so it is our next step. The app never rejects anyone automatically.
- **What if Gemini gets it wrong?** It only suggests. The customer can change the service before posting; the handyman checks the auto-filled form; the reviewer sees Gemini's findings labelled "advice only" next to the photos. Every Gemini answer is validated by the server, and if Gemini is unavailable the app falls back to keyword rules and on-server OCR.
- **Why Gemini and not an AWS AI service?** We built on free-tier credits, and Gemini has a free tier. All AI calls go through one small module ([server/src/services/gemini.ts](../server/src/services/gemini.ts)), so moving to Amazon Bedrock later means replacing that one module.
- **How do you make money?** No commission to start, because commissions push handymen off platforms. Later: a small flat fee per completed job (around Rs 50) or a monthly "Pro" plan for higher feed ranking. Customers never pay a fee.
- **Why would a handyman trust a price set by the customer?** They don't have to accept it: they can counter, and the fair-price tag shows whether an offer is low. Offers far below market are blocked from posting.
- **What if the handyman overcharges on parts?** Every extra cost needs the customer's in-app approval. The final bill is the agreed price plus approved extras only.
- **Privacy?** Before hiring, handymen see only the mohalla and a location rounded to about 1 km. The house, landmark and phone are shared after hiring. CNIC images are visible only to reviewers.
- **Won't videos use a lot of mobile data?** Videos are capped at one minute, and the app records them at a low bitrate (about 1 MB per 7 seconds). Lists show a still frame; the handyman's phone downloads a video only when he taps play.
- **What does AWS do?** EC2 hosts the app with an IAM role (no keys in the code). S3 stores job photos, videos and CNIC images privately, with ID documents encrypted and served only to reviewers.
- **Is the data real?** Every account in the app comes from a real sign-up. The ID card in the demo is an invented sample stamped "SAMPLE – NOT A REAL CARD".
