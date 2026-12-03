#!/usr/bin/env bash
# Only disposable CI data; never uses installation projects or credentials.
set -euo pipefail
image=${1:?Pass a locally loaded candidate image reference}
baseline=${2:-}
root=$(mktemp -d)
project="maker-ci-${RANDOM}-${RANDOM}"
if [ -n "${GITHUB_OUTPUT:-}" ]; then
  printf 'evidence=%s/evidence\n' "$root" >> "$GITHUB_OUTPUT"
fi
mkdir "$root/evidence" "$root/secrets" "$root/snapshot"
chmod 700 "$root/snapshot"
cp deployments/self-hosted/compose.yml "$root/compose.yml"
export MAKER_TRACK_VERSION="$project"
export LAN_IP=127.0.0.1 HTTPS_PORT=8443 API_PUBLIC_ORIGIN=https://localhost:8443
compose_cli=(docker compose --project-directory "$root")
compose=("${compose_cli[@]}" --project-name "$project")
relocated=("${compose_cli[@]}" --project-name "$project-restore")
active=("${compose[@]}")
upgrade_rollback=NOT_EXECUTED
if [ -n "$baseline" ]; then
  upgrade_rollback=FAILED
fi
phase=setup
cleanup() {
  status=$?
  trap - EXIT
  if [ "$status" -ne 0 ]; then
    "${active[@]}" logs --no-color > "$root/evidence/$phase.log" 2>&1 || true
  fi
  printf 'upgrade_rollback=%s\nexit_status=%s\nlast_phase=%s\n' "$upgrade_rollback" "$status" "$phase" >> "$root/evidence/result.txt"
  "${relocated[@]}" down -v --timeout 30 || true
  "${compose[@]}" down -v --timeout 30 || true
  docker image rm "ghcr.io/gabrielalmd/maker-track-studio:$MAKER_TRACK_VERSION" > /dev/null 2>&1 || true
  cat "$root/evidence/result.txt"
  # Private temporary files remain until the disposable CI runner is discarded.
  exit "$status"
}
trap cleanup EXIT
candidate_id=$(docker image inspect --format '{{.Id}}' "$image")
docker run --rm --entrypoint sh "$image" -c 'test -s /usr/share/licenses/maker-track/LICENSE && test -s /usr/share/licenses/maker-track/THIRD_PARTY_FONTS_OFL-1.1.txt'
first_image=$image
if [ -n "$baseline" ]; then
  first_image=$baseline
  baseline_id=$(docker image inspect --format '{{.Id}}' "$baseline")
  [ "$baseline_id" != "$candidate_id" ] || {
    echo 'Baseline and candidate must be different images for an upgrade test.' >&2
    exit 1
  }
  printf 'baseline=%s\n' "$baseline_id" > "$root/evidence/result.txt"
fi
printf 'candidate=%s\n' "$candidate_id" >> "$root/evidence/result.txt"
docker image inspect --format 'platform={{.Os}}/{{.Architecture}}' "$image" >> "$root/evidence/result.txt"
select_image() {
  selected_id=$(docker image inspect --format '{{.Id}}' "$1")
  docker tag "$selected_id" "ghcr.io/gabrielalmd/maker-track-studio:$MAKER_TRACK_VERSION"
}
start() {
  "${active[@]}" up -d --no-build --pull never --wait --wait-timeout 180
  id=$("${active[@]}" ps -q studio)
  test "$(docker inspect --format '{{.Image}}' "$id")" = "$selected_id"
  docker inspect "$id" | python3 -c 'import json,sys; p=json.load(sys.stdin)[0]["NetworkSettings"]["Ports"]; assert p.get("8080/tcp") is None; assert p["8443/tcp"]'
}
stop() {
  "${active[@]}" stop --timeout 30
  test "$(docker inspect --format '{{.State.ExitCode}}' "$id")" = 0
  "${active[@]}" logs --no-color > "$root/evidence/$phase.log"
}
printers() {
  "${request[@]}" --fail -u "maker:$password" "$API_PUBLIC_ORIGIN/api/printers" > "$1"
}
create_printer() {
  "${request[@]}" --fail -u "maker:$password" -H "Origin: $API_PUBLIC_ORIGIN" -H 'Content-Type: application/json' --data "{\"name\":\"$1\",\"manufacturer\":\"Test\",\"model\":\"Disposable\"}" "$API_PUBLIC_ORIGIN/api/printers" > /dev/null
}
verify_sqlite() {
  local copy
  copy=$(mktemp -d "$root/sqlite-$phase-XXXXXX")
  docker cp "$id:/workspace/." "$copy"
  python3 - "$copy/server.db" <<'SQLITE'
from pathlib import Path
import sqlite3
import sys

with sqlite3.connect(Path(sys.argv[1]).as_uri() + "?mode=ro", uri=True) as db:
    if db.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
        raise SystemExit("SQLite integrity check failed")
SQLITE
}
export_backup() {
  "${request[@]}" --fail -u "maker:$password" "$API_PUBLIC_ORIGIN/api/desktop-data/export" > "$1"
  python3 -m zipfile -t "$1"
}
restore_backup() {
  "${request[@]}" --fail -u "maker:$password" -H "Origin: $API_PUBLIC_ORIGIN" -F "file=@$1" "$API_PUBLIC_ORIGIN/api/desktop-data/import" > /dev/null
}
use_trust() {
  "${active[@]}" cp studio:/data/tls/root.crt "$1"
  request=(curl --silent --show-error --cacert "$1")
}
verify_trust() {
  "${active[@]}" cp studio:/data/tls/root.crt "$root/current-root.crt"
  cmp "$root/root.crt" "$root/current-root.crt"
}
pass() {
  printf '%s=PASSED\n' "$1" >> "$root/evidence/result.txt"
}
select_image "$first_image"
key=$(openssl rand -hex 32)
password=$(openssl rand -hex 24)
printf '%s\n' "$key" > "$root/secrets/proxy.key"
hash=$(printf '%s\n' "$password" | docker run --rm -i --entrypoint selfhostctl "$image" hash-password)
printf '%s\n' "$hash" > "$root/secrets/auth.htpasswd"
chmod 755 "$root"
docker run --rm --user 0 --entrypoint sh -v "$root/secrets:/secrets" "$image" -c 'chown -R 10001:10001 /secrets; chmod 700 /secrets; chmod 600 /secrets/*'
phase=initial
start
use_trust "$root/root.crt"
test "$("${request[@]}" -o /dev/null -w '%{http_code}' "$API_PUBLIC_ORIGIN/api/printers")" = 401
create_printer 'CI persistence fixture'
printers "$root/printers.json"
export_backup "$root/backup.zip"
restore_backup "$root/backup.zip"
printers "$root/restored.json"
cmp "$root/printers.json" "$root/restored.json"
stop
if [ -n "$baseline" ]; then
  # Snapshot all four volumes with both processes stopped, including private CA data.
  verify_sqlite
  docker run --rm --user 0 --volumes-from "$id:ro" --entrypoint sh -v "$root/snapshot:/snapshot" "$image" -c 'tar -cpf /snapshot/volumes.tar -C / workspace diagnostics backups data/tls'
fi
"${compose[@]}" down --timeout 30
select_image "$image"
phase=candidate
start
printers "$root/restarted.json"
cmp "$root/printers.json" "$root/restarted.json"
if [ -n "$baseline" ]; then
  verify_trust
  pass upgrade
  create_printer 'CI post-upgrade fixture'
  printers "$root/upgraded.json"
  python3 - "$root/printers.json" "$root/upgraded.json" <<'PRINTERS'
import json
from pathlib import Path
import sys

historical, upgraded = [json.loads(Path(path).read_text()) for path in sys.argv[1:]]
new = [printer for printer in upgraded if printer["name"] == "CI post-upgrade fixture"]
if len(new) != 1 or len(upgraded) != len(historical) + 1 or not all(p in upgraded for p in historical):
    raise SystemExit("Candidate write or historical printer record missing")
PRINTERS
  stop
  verify_sqlite
  phase="candidate-restart"
  start
  verify_trust
  printers "$root/candidate-restart.json"
  cmp "$root/upgraded.json" "$root/candidate-restart.json"
  export_backup "$root/candidate.zip"
  stop
  pass candidate_restart

  # Restore the candidate backup into fresh volumes under a separate project.
  phase="relocated-restore"
  active=("${relocated[@]}")
  start
  use_trust "$root/relocated-root.crt"
  restore_backup "$root/candidate.zip"
  printers "$root/relocated.json"
  cmp "$root/upgraded.json" "$root/relocated.json"
  stop
  verify_sqlite
  "${active[@]}" down -v --timeout 30
  active=("${compose[@]}")
  id=$("${active[@]}" ps -aq studio)
  request=(curl --silent --show-error --cacert "$root/root.crt")
  pass relocated_restore

  # Restore the cold snapshot onto the original four stopped volumes.
  phase=rollback
  docker run --rm --user 0 --volumes-from "$id" --entrypoint sh -v "$root/snapshot:/snapshot:ro" "$image" -c 'set -e; find /workspace /diagnostics /backups /data/tls -mindepth 1 -delete; tar -xpf /snapshot/volumes.tar -C /'
  "${active[@]}" down --timeout 30
  select_image "$baseline"
  start
  verify_trust
  printers "$root/rollback.json"
  cmp "$root/printers.json" "$root/rollback.json"
  stop
  verify_sqlite
  pass rollback
  upgrade_rollback=PASSED
else
  stop
fi
pass compose_smoke
