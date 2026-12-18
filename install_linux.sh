#!/usr/bin/env bash
#
# Installs Crunchyroll on a Samsung TV (Tizen) in Developer Mode, from Linux or macOS.
#
# Needs only sdb, Samsung's device bridge: it uses one that is already installed
# (Tizen Studio or the VS Code extension) or downloads the official one from
# download.tizen.org into ./sdb next to this script.
#
# Usage: ./install_linux.sh [TV IP] [app .wgt]

set -u

APP_ID="qXuEoRvlCp.Crunchyroll"
SDB_VERSION="4.2.36"
SDB_BASE="https://download.tizen.org/sdk/tizenstudio/official/binary"
SDB_SHA256_LINUX="addf825e1a886a9f220cb3d287e74438cae0ffafe5821b9baca9d4f6c7de5124"
SDB_SHA256_MACOS="0bd307ac8382c857be5c2106dd5b8587b10c1c91ac1e504de8432c8276bc28c5"

HERE="$(cd "$(dirname "$0")" && pwd)"

say() { printf '%s\n' "$*"; }
fail() {
  printf '\nError: %s\n' "$*" >&2
  [ -t 0 ] && read -r -p "Press Enter to exit." _
  exit 1
}

sha256() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | cut -d' ' -f1
  else shasum -a 256 "$1" | cut -d' ' -f1; fi
}

# The PC's local IP, the one Developer Mode's "Host PC IP" must be set to.
local_ip() {
  case "$(uname -s)" in
    Darwin) ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null ;;
    *) ip route get 1.1.1.1 2>/dev/null | sed -n 's/.* src \([0-9.]*\).*/\1/p' | head -1 ;;
  esac
}

find_sdb() {
  local candidate
  for candidate in \
    "${SDB:-}" \
    "$(command -v sdb 2>/dev/null)" \
    "$HOME/tizen-studio/tools/sdb" \
    "$HOME/.tizen-extension-platform/server/sdktools/data/tools/sdb" \
    "$HERE/sdb/sdb"; do
    if [ -n "$candidate" ] && [ -x "$candidate" ]; then
      printf '%s' "$candidate"
      return 0
    fi
  done
  return 1
}

# Prints only the path on stdout: messages go to stderr, since the caller captures it.
download_sdb() {
  local os sum zip tmp
  case "$(uname -s)" in
    Linux)
      [ "$(uname -m)" = "x86_64" ] || fail "Samsung only publishes sdb for 64-bit Intel/AMD Linux (this is $(uname -m))."
      os="ubuntu-64"; sum="$SDB_SHA256_LINUX" ;;
    Darwin)
      os="macos-64"; sum="$SDB_SHA256_MACOS"
      if [ "$(uname -m)" = "arm64" ] && ! /usr/bin/pgrep -q oahd; then
        say >&2 "Note: Samsung's sdb for macOS is an Intel build. On Apple Silicon it needs Rosetta 2:"
        say >&2 "      softwareupdate --install-rosetta --agree-to-license"
      fi ;;
    *) fail "Unsupported system: $(uname -s). On Windows use install_windows.bat." ;;
  esac

  say >&2 "Downloading sdb $SDB_VERSION from download.tizen.org..."
  tmp="$(mktemp -d)"
  zip="$tmp/sdb.zip"
  if command -v curl >/dev/null 2>&1; then
    curl -fsSL -o "$zip" "$SDB_BASE/sdb_${SDB_VERSION}_${os}.zip" || fail "Could not download sdb."
  else
    wget -q -O "$zip" "$SDB_BASE/sdb_${SDB_VERSION}_${os}.zip" || fail "Could not download sdb."
  fi
  [ "$(sha256 "$zip")" = "$sum" ] || fail "The downloaded sdb does not match its expected checksum."

  mkdir -p "$HERE/sdb"
  if command -v unzip >/dev/null 2>&1; then
    unzip -o -q -j "$zip" "data/tools/sdb" -d "$HERE/sdb" || fail "Could not extract sdb."
  else
    python3 -c 'import sys,zipfile; open(sys.argv[2],"wb").write(zipfile.ZipFile(sys.argv[1]).read("data/tools/sdb"))' \
      "$zip" "$HERE/sdb/sdb" || fail "Could not extract sdb (install unzip)."
  fi
  chmod +x "$HERE/sdb/sdb"
  rm -rf "$tmp"
  printf '%s' "$HERE/sdb/sdb"
}

# Runs a TV shell command; the TV answers with its own log.
tv() { "$SDB_BIN" -s "$TARGET" shell "$@" 2>&1; }

install_with() {
  tv 0 "$1" "$APP_ID" "$REMOTE"
}

uninstall_with() {
  case "$1" in
    appinstall) tv 0 appuninstall "$APP_ID" ;;
    *) tv 0 vd_appuninstall "$APP_ID" ;;
  esac
}

say "Crunchyroll installer for Samsung TVs"
say ""
say "Before you go on, on the TV:"
say "  1. Open Apps, press 1 2 3 4 5 on the remote and turn Developer Mode on."
say "  2. Set Host PC IP to this computer's IP: $(local_ip || true)"
say "  3. Restart the TV (hold the power button until it turns off and on)."
say ""

WGT="${2:-$HERE/crunchyroll_online.wgt}"
[ -f "$WGT" ] || fail "App not found: $WGT"

TV_IP="${1:-}"
if [ -z "$TV_IP" ]; then
  read -r -p "TV IP (Settings > General > Network > Network Status > IP Settings): " TV_IP
fi
TV_IP="${TV_IP%%:*}"
[ -n "$TV_IP" ] || fail "The TV IP is required."
TARGET="$TV_IP:26101"

SDB_BIN="$(find_sdb)" || SDB_BIN="$(download_sdb)" || exit 1
say "Using sdb: $SDB_BIN"

say ""
say "Connecting to the TV at $TV_IP..."
"$SDB_BIN" connect "$TARGET" >/dev/null 2>&1
if [ "$("$SDB_BIN" -s "$TARGET" get-state 2>/dev/null)" != "device" ]; then
  fail "Could not connect to the TV at $TV_IP. Check that:
  - the TV is on and on the same network as this computer,
  - Developer Mode is on, with Host PC IP set to $(local_ip || echo "this computer's IP"),
  - the TV was restarted after changing Developer Mode."
fi

# What the TV says about itself decides the install command, as Tizen Studio does:
# Tizen 4.0 TVs with an armv7 CPU and an sdbd plugin older than 3.4 use "appinstall",
# every other TV "vd_appinstall".
CAPS="$("$SDB_BIN" -s "$TARGET" capability 2>/dev/null)"
cap() { printf '%s\n' "$CAPS" | sed -n "s/^$1:\(.*\)$/\1/p" | tr -d '\r' | head -1; }
PLATFORM="$(cap platform_version)"
TOOLPATH="$(cap sdk_toolpath)"
TOOLPATH="${TOOLPATH:-/home/owner/share/tmp/sdk_tools}"
PLUGIN="$(cap sdbd_plugin_version | cut -c1-3)"
CMD="vd_appinstall"; OTHER="appinstall"
case "$PLATFORM" in
  4.0*)
    case "$(cap cpu_arch)" in
      *armv7*)
        if awk -v v="$PLUGIN" 'BEGIN { exit !(v ~ /^[0-9]+\.[0-9]$/ && v + 0 < 3.4) }'; then
          CMD="appinstall"; OTHER="vd_appinstall"
        fi ;;
    esac ;;
esac
say "Connected (Tizen ${PLATFORM:-unknown})"

REMOTE="$TOOLPATH/tmp/crunchyroll.wgt"
say "Sending the app..."
"$SDB_BIN" -s "$TARGET" push "$WGT" "$REMOTE" >/dev/null 2>&1 || fail "Could not send the app to the TV."

say "Installing..."
OUT="$(install_with "$CMD")"
if ! printf '%s' "$OUT" | grep -q "install completed" && ! printf '%s' "$OUT" | grep -q "app_id\["; then
  # The TV did not run the command at all: it speaks the other protocol.
  OUT="$(install_with "$OTHER")"
  CMD="$OTHER"
fi

if ! printf '%s' "$OUT" | grep -q "install completed" && printf '%s' "$OUT" | grep -qi "certificate"; then
  say ""
  say "The Crunchyroll already on this TV was installed by another installer"
  say "(signed with a different certificate), so it can't be updated in place."
  read -r -p "Uninstall it and install this one? Your sign-in on the TV will be lost. [y/N] " answer
  case "$answer" in
    y|Y|yes|YES)
      uninstall_with "$CMD" >/dev/null
      OUT="$(install_with "$CMD")" ;;
  esac
fi

if printf '%s' "$OUT" | grep -q "install completed"; then
  say ""
  say "Crunchyroll is installed. You can find it in the TV's Apps."
  tv 0 execute "$APP_ID" >/dev/null
else
  say ""
  say "The TV did not install the app. Its answer was:"
  say "$OUT"
  fail "Installation failed. Please open an issue with the text above:
  https://github.com/jhassan8/crunchyroll-tizen/issues"
fi

"$SDB_BIN" disconnect "$TARGET" >/dev/null 2>&1
[ -t 0 ] && read -r -p "Press Enter to exit." _
exit 0
