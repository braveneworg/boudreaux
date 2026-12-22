/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { chmodSync, mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';

// The fake host's commands, for deploy-remote.spec.ts: see the harness
// (deploy-remote-harness.ts) for the host they model.

const IN_LIST = `in_list() {
  [ -n "$1" ] || return 1
  case " $2 " in *" $1 "*) return 0 ;; esac
  return 1
}`;

const DOCKER_STUB = `#!/bin/sh
S="$FAKE_STATE"
printf 'docker %s\\n' "$*" >> "$S/calls.log"
${IN_LIST}
case "$1" in
  ps) cat "$S/running"; exit 0 ;;
  login) cat > /dev/null; exit 0 ;;
  inspect)
    for ref in "$@"; do :; done
    if [ "$ref" = "$WEBSITE_IMAGE" ] && [ -n "$FAKE_PREV_WEBSITE" ]; then echo "$FAKE_PREV_WEBSITE"; exit 0; fi
    if [ "$ref" = "$NGINX_IMAGE" ] && [ -n "$FAKE_PREV_NGINX" ]; then echo "$FAKE_PREV_NGINX"; exit 0; fi
    exit 1
    ;;
  pull)
    if in_list "$2" "$FAKE_PULL_FAILS"; then echo "Error response from daemon: fake pull failure" >&2; exit 1; fi
    exit 0
    ;;
  tag)
    if [ "$3" = "$WEBSITE_IMAGE:latest" ]; then echo "$2" > "$S/website-latest"; fi
    if [ "$3" = "$NGINX_IMAGE:latest" ]; then echo "$2" > "$S/nginx-latest"; fi
    exit 0
    ;;
  images) echo fake-image-id; exit 0 ;;
  exec) exit 1 ;;
  compose)
    case " $* " in
      *" down "*) : > "$S/running"; : > "$S/serving"; exit 0 ;;
      *" up "*)
        img=$(cat "$S/website-latest" 2>/dev/null)
        if in_list "$img" "$FAKE_UP_FAILS"; then
          echo "Error response from daemon: fake container start failure" >&2
          exit 1
        fi
        echo "$img" > "$S/serving"
        if in_list "$img" "$FAKE_NOTHING_RUNS"; then : > "$S/running"; exit 0; fi
        {
          echo nginx
          in_list "$img" "$FAKE_WEBSITE_NOT_RUNNING" || echo website
          printf '%s\\n' loki alloy grafana prometheus node-exporter cadvisor
        } > "$S/running"
        exit 0
        ;;
    esac
    exit 0
    ;;
  *) exit 0 ;;
esac
`;

const CURL_STUB = `#!/bin/sh
S="$FAKE_STATE"
printf 'curl %s\\n' "$*" >> "$S/calls.log"
case "$*" in *"/api/health"*) ;; *) exit 0 ;; esac
if [ -n "$FAKE_SELF_SIGNED" ]; then
  case " $* " in
    *" -k "*) ;;
    *) echo "curl: (60) SSL certificate problem: self-signed certificate" >&2; exit 60 ;;
  esac
fi
if ! grep -qx website "$S/running"; then echo "curl: (22) The requested URL returned error: 502" >&2; exit 22; fi
img=$(cat "$S/serving")
case " $FAKE_UNHEALTHY " in
  *" $img "*) echo "curl: (22) The requested URL returned error: 503" >&2; exit 22 ;;
esac
echo '{"status":"healthy","database":"connected"}'
`;

/** No LE certificate under /etc/letsencrypt; every other sudo command succeeds. */
const SUDO_STUB = `#!/bin/sh
[ "$1" = "test" ] && exit 1
exit 0
`;

const SIMPLE_STUBS: Record<string, string> = {
  certbot: 'exit 0',
  df: "printf 'Filesystem 1G-blocks Used Available Use%% Mounted on\\n/dev/root 50G 10G 40G 20%% /\\n'",
  dig: 'exit 0',
  groups: 'echo "ubuntu docker"',
  openssl: 'exit 0',
  sleep: 'exit 0',
};

const writeExecutable = (path: string, content: string): void => {
  writeFileSync(path, content);
  chmodSync(path, 0o755);
};

/** Put the fake commands in `bin`, which goes first on the script's PATH. */
export const writeStubs = (bin: string): void => {
  mkdirSync(bin);
  writeExecutable(join(bin, 'docker'), DOCKER_STUB);
  writeExecutable(join(bin, 'curl'), CURL_STUB);
  writeExecutable(join(bin, 'sudo'), SUDO_STUB);
  for (const [name, body] of Object.entries(SIMPLE_STUBS)) {
    writeExecutable(join(bin, name), `#!/bin/sh\n${body}\n`);
  }
};

/** The host before the deploy: the uploaded files, and what it runs now. */
