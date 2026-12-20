# JobPost Verifier

**Every claim in a job post, checked like a security finding.**

Paste a part-time job listing (English or Chinese). JobPost Verifier extracts
its claims — company, pay, hours, location, contact, requirements, pay date —
scores how *verifiable* each claim is, flags hard red flags, and returns a
**go / caution / no-go** verdict plus the exact questions to ask the employer.
Everything runs on-device in the browser; nothing you paste is sent anywhere.

Built for **ForgeHacks December 2026, AI + Cybersecurity track**, during the
official build window (Dec 20, 12:00 PM ET – Dec 27, 12:00 PM ET).

## Why

Scam listings don't fail because one word looks suspicious. They fail because
their claims cannot be checked: no registered company, no address, pay with
no pay date, contact that immediately moves off-platform — or worse, a deposit,
a verification code, a "brushing task" rebate. JobPost Verifier treats a job
post the way a security analyst treats a finding: claim by claim, evidence
first, verdict last.

## How it works

Two on-device layers (`engine.js`, pure functions, no DOM, no network):

1. **Deterministic claim verification.** Bilingual (EN/ZH) field extraction,
   then per-claim verifiability rules:
   - *verifiable* — full legal-style company name, concrete pay + pay date,
     street address, phone/email/walk-in interview;
   - *partial* — brand name only, pay range with no pay date, vague schedule,
     platform DM only, or a missing field;
   - *unverifiable (hard red flag)* — upfront fee/deposit, brushing/rebate
     tasks, requests for verification codes/ID photos/bank details,
     off-platform chat push, unrealistic daily pay.
   - Verdict thresholds: any hard red flag → **no-go** (even if everything
     else looks complete); no hard flag but ≥2 partial/missing claims →
     **caution**; concrete, checkable claims → **go**.
2. **On-device ML signal.** A multinomial Naive Bayes text classifier
   (English words + Chinese character bigrams) trained on the small curated
   EN/ZH example set shipped in `engine.js`. It is shown only as a supporting
   scam-signal probability; the verdict itself is rule-based so every decision
   is explainable from the claim table.

Output: extracted-field table (missing fields marked), claim-by-claim
verification table with bilingual reasons, a bilingual question list targeted
at the weak claims, and a one-click Markdown report.

## Run it

No build step, no dependencies. Serve the folder and open `index.html`
(ES modules need http, not `file://`):

```bash
python3 -m http.server 8000
# open http://localhost:8000/?example=scam
```

Try `?example=scam`, `?example=legit`, `?example=vague`.

## Tests

```bash
node test.mjs
```

9 cases: Chinese scam → no-go, Chinese legit → go, incomplete → caution,
English scam → no-go, English legit → go, empty input, mixed EN/ZH,
verification-code veto on an otherwise complete post, and ML-signal
separation + Markdown completeness. All passing.

## AI disclosure

- **AI coding assistance:** this project was built with AI assistance (Muse),
  as permitted by the ForgeHacks rules.
- **The project's own AI use** (scored separately): the on-device Naive Bayes
  classifier described above, combined with deterministic NLP-style claim
  extraction and verification rules. No external AI API is called at runtime,
  by design — a tool that warns students about scams should not ask them to
  upload personal job-hunting text to a server.

## Limitations

- Heuristic extraction: unusual phrasing can be missed, which is why missing
  fields become questions rather than silent passes.
- The Naive Bayes training set is deliberately small and transparent; it is a
  supporting signal, never the verdict.
- "Go" means claims are checkable, not that an employer is guaranteed honest.
  Confirm pay and schedule in writing before starting.

## License

MIT — see `LICENSE`.
