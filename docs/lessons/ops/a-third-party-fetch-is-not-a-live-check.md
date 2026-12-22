<!--
This Source Code Form is subject to the terms of the Mozilla Public
License, v. 2.0. If a copy of the MPL was not distributed with this
file, You can obtain one at https://mozilla.org/MPL/2.0/.
-->

# A third-party fetch is not a live check

**What happened (2026-12-22).** During the Mongoose switch window the owner
ran the Maintenance workflow, letting their own address through. A check
with `curl` from the same machine got the site, which proves nothing: that
machine is the allowed address. A web-fetch service was then asked to load
the home page from outside. Twice, the second time with a query string to
defeat any cache, it returned the normal site with status 200. The owner
was told maintenance was off, then that the run's host step had failed. Both
claims were wrong: the owner's phone, on a mobile network, showed the
maintenance page.

A fetch service sits behind its own proxies and caches. A query string does
not make it fetch again, and its address is not one you know.

Rules:

- To check what visitors see during a window, ask the owner to load the
  page from a device off the allowed network, such as a phone with Wi-Fi
  off. The Maintenance workflow's last step is the other reliable check: it
  loads the home page from GitHub's runner, which is never on the allowed
  list, and prints the status code (`home page: 503 (wanted 503)`). Read it
  in the run's log before deleting the run.
- A check from the machine whose address is allowed tells you nothing about
  visitors.
- Say which check a claim about live state rests on, and how far it can be
  trusted, before giving advice based on it.
