# Specs emulating one device share a guest

A guest without a cookie is recognised by a fingerprint of user agent,
Accept-Language and the IP's /24 (`visitor-fingerprint.ts`), and a cookie
request writes the request's fingerprint onto the guest it names
(`guest-identity-service.ts`). Every E2E browser runs from 127.0.0.1, so
two specs that emulate the same device are one guest to the server.

On 2026-12-19, CI for PR #968 failed in `free-digital-downloads.spec.ts`:
the preflight answered 403 `CAP_REACHED` one second after `free-status`
said three downloads remained. The cap window it reported opened exactly
three minutes before: the oldest of the three downloads
`free-download-cap.spec.ts` seeds for its capped guest. That spec ran on
another worker at the same moment, with the same Pixel 7 emulation; its
cookie request gave the capped guest the shared fingerprint, and the
"first-time" visitor's cookieless request was matched to it. Six parallel
local runs never hit the window. Seeding a capped guest with the Pixel 7
fingerprint before the spec made it fail every time.

Rules:

- A spec that needs a guest no other run has seen gives its browser a user
  agent of its own: `userAgent: \`${devices['Pixel 7'].userAgent}
  e2e-<spec>/${randomUUID()}\``. Emulating a device is not an identity.
- To prove a parallel race that will not reproduce, set up the state the
  other spec leaves mid-run, then run the victim alone. The E2E global
  setup clears download events, so seed from the spec (a temporary
  `beforeEach`), never before the run.
