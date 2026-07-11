# EXTERNAL_DEPENDENCIES.md

Things engineering cannot complete without the business owner supplying them:

1. **Payment provider merchant account** — Paystack Ghana, Flutterwave, or
   Hubtel merchant credentials (secret/public keys). Until supplied, the
   payments module stays in mock/sandbox mode. `PAYMENTS_PROVIDER=mock` in
   `.env.example`.
2. **SMS gateway contract** — a real provider for OTP delivery (e.g. Hubtel
   SMS, MTN/AT bulk SMS aggregator). Until supplied, OTPs are only ever
   returned in the API response body, and only outside `NODE_ENV=production`.
3. **Company registration details** — legal name, Ghana TIN/VAT number,
   registered address — required before any GRA-compliant invoicing can be
   implemented.
4. **Ghana Data Protection Commission registration** — required before
   collecting real customer location/personal data in production.
5. **Launch zone definitions** — actual store addresses, opening hours, and
   service radii for the real (non-sample) stores.
6. **Domain name and hosting/DNS access** — for any staging or production
   deployment.
7. **Insurance/licensing for riders and vehicles** — outside engineering's
   ability to verify or fabricate.

None of the above were invented or assumed in this session's code — where a
value was needed to make the schema/tests runnable (e.g. the sample store in
Accra, the sample "Garden Eggs" product), it is explicitly labelled
`is_seed_data = true` or `(SAMPLE)` in its name so it can never be mistaken
for real production catalogue or store data.
