#!/usr/bin/env bash
# One-time installer for the 60Online auto-deploy agent (decision D-2026-11-29-1). Idempotent: running it
# again only refreshes the agent/units (older copies are kept as *.bak-<ts>, never deleted).
#
#   curl -fsSL https://raw.githubusercontent.com/mehdikazemi9287-byte/60-onlone/<SHA>/deploy/autodeploy/install.sh | sudo bash -s <SHA>
#   sudo bash deploy/autodeploy/install.sh            # from a checkout (uses the files next to this script)
#
# <SHA> pins the exact commit the agent and units are taken from. See docs/runbooks/autodeploy-fa.md.
set -euo pipefail

main() {
  local REMOTE="${AUTODEPLOY_REMOTE:-https://github.com/mehdikazemi9287-byte/60-onlone}"
  local REF="${1:-${AUTODEPLOY_INSTALL_REF:-}}"
  local TS SRC here c
  TS=$(date +%Y%m%d-%H%M%S)
  [ "$(id -u)" = 0 ] || { echo "!! run as root (sudo)"; exit 1; }

  echo "== 1. prerequisites"
  for c in git curl flock timeout python3 docker systemctl awk; do
    command -v "$c" >/dev/null || { echo "!! '$c' is not installed"; exit 1; }
  done
  docker compose version >/dev/null 2>&1 || { echo "!! docker compose plugin missing"; exit 1; }
  [ -f /opt/60online/secrets/backend.env ] || echo "  warning: /opt/60online/secrets/backend.env not found (releases will fail until it exists)"
  if git ls-remote "$REMOTE" HEAD >/dev/null 2>&1; then echo "  GitHub reachable: $REMOTE"
  else echo "!! cannot reach $REMOTE from this server (see troubleshooting in docs/runbooks/autodeploy-fa.md)"; exit 1; fi

  echo "== 2. source files"
  here="$(cd "$(dirname "${BASH_SOURCE[0]:-/nonexistent}")" 2>/dev/null && pwd || true)"
  if [ -z "$REF" ] && [ -n "$here" ] && [ -f "$here/agent.sh" ]; then
    SRC="$here"; REF=$(git -C "$here" rev-parse HEAD 2>/dev/null || echo local)
  else
    [[ "$REF" =~ ^[0-9a-f]{40}$ ]] || { echo "!! give the full 40-character commit SHA: ... | sudo bash -s <SHA>"; exit 1; }
    SRC="/opt/60online-autodeploy-src-${REF:0:7}"
    if [ "$(git -C "$SRC" rev-parse HEAD 2>/dev/null || true)" != "$REF" ]; then
      [ -e "$SRC" ] && SRC="$SRC-$TS"
      mkdir -p "$SRC"; git -C "$SRC" init -q; git -C "$SRC" remote add origin "$REMOTE"
      git -C "$SRC" fetch -q --depth 1 origin "$REF"
      git -C "$SRC" -c advice.detachedHead=false checkout -q --detach FETCH_HEAD
    fi
    [ "$(git -C "$SRC" rev-parse HEAD)" = "$REF" ] || { echo "!! checkout is not $REF"; exit 1; }
    SRC="$SRC/deploy/autodeploy"
  fi
  echo "  from $SRC (commit $REF)"

  echo "== 3. directories"
  mkdir -p /var/lib/60online-autodeploy /var/log/60online-autodeploy
  chmod 700 /var/lib/60online-autodeploy /var/log/60online-autodeploy

  echo "== 4. agent + systemd units (an older differing copy is kept as .bak-$TS)"
  put() {  # $1=src $2=dst $3=mode
    if [ -f "$2" ] && ! cmp -s "$1" "$2"; then cp -a "$2" "$2.bak-$TS"; echo "  kept old $2.bak-$TS"; fi
    install -m "$3" "$1" "$2"; echo "  $2"
  }
  put "$SRC/agent.sh" /usr/local/sbin/60online-autodeploy 0755
  put "$SRC/60online-autodeploy.service" /etc/systemd/system/60online-autodeploy.service 0644
  put "$SRC/60online-autodeploy.timer" /etc/systemd/system/60online-autodeploy.timer 0644
  if [ ! -f /etc/60online-autodeploy.env ]; then
    cat >/etc/60online-autodeploy.env <<'ENV'
# Settings for /usr/local/sbin/60online-autodeploy (never overwritten by install.sh).
# PyPI index for the backend image build, when pypi.org is unreachable from this server:
#PIP_MIRROR=https://mirror-pypi.runflare.com/simple
# Proxy for reaching GitHub, if the provider requires one:
#https_proxy=http://proxy.example:3128
# Targets handled, in this order (default: stage production):
#AUTODEPLOY_TARGETS="stage production"
ENV
    chmod 600 /etc/60online-autodeploy.env; echo "  created /etc/60online-autodeploy.env"
  else
    echo "  kept existing /etc/60online-autodeploy.env"
  fi
  echo "$TS $REF" >>/var/lib/60online-autodeploy/installed-from

  echo "== 5. enable timer"
  systemctl daemon-reload
  systemctl enable --now 60online-autodeploy.timer

  echo "== 6. status"
  systemctl --no-pager list-timers 60online-autodeploy.timer || true
  for b in stage production; do
    printf '  deploy/%-11s %s\n' "$b" "$(git ls-remote "$REMOTE" "refs/heads/deploy/$b" | awk '{print $1}' | grep . || echo '(branch not created yet)')"
  done
  cat <<TXT
== installed (commit $REF).
   The first check records the current deploy/* commits as baseline and deploys nothing.
   From now on: merge a pull request into deploy/stage (test) or deploy/production (live) on GitHub.
   Status: cat /var/lib/60online-autodeploy/last.json ; logs: ls /var/log/60online-autodeploy
TXT
}

main "$@"
