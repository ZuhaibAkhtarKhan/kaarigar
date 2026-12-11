# Sample identity images (made up)

These three images are **invented test data, not real documents**. Each is marked "SAMPLE". Use them to try the handyman CNIC check without anyone's real card.

| File | What it stands in for |
|---|---|
| `cnic-front.png` | CNIC front. Name Kamran Ali, father's name Nasir Ali, number 61101-7654321-3, born 15.06.1988 |
| `cnic-back.png` | CNIC back |
| `selfie.png` | Selfie holding the card (a blank placeholder with no face) |

When Gemini is switched on, it fills the form from `cnic-front.png`. On the reviewer screen it should then note that the card is marked as a sample and that the selfie shows no face. That is the right outcome for made-up cards.

`npm run check:gemini` uses these files to test a Gemini key.
