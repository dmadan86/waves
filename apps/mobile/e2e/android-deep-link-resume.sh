#!/usr/bin/env bash
# Android emulator: a deep link that arrives cold, warm, under the app lock or
# in the background must land on its target screen — never on Home.
#
# The widget mic opens `waves:///voice?heard=<text>&hn=<nonce>`; the app-icon
# shortcuts and the new widgets open plain `voice` / `capture`; an invite opens
# `join?token=…`. Each case sends the link the way the widget trampoline does
# (ACTION_VIEW, NEW_TASK | CLEAR_TOP) and asserts, from the UI hierarchy, that
# the target screen shows. Needs a signed-in app (and, for the locked cases, the
# app lock turned on with the emulator PIN given in LOCK_PIN).
#
#   SERIAL=emulator-5556 PKG=app.waves.mobile.preview LOCK_PIN=1234 \
#     apps/mobile/e2e/android-deep-link-resume.sh
set -u
ADB="${ADB:-$HOME/Library/Android/sdk/platform-tools/adb}"
SERIAL="${SERIAL:-emulator-5554}"
PKG="${PKG:-app.waves.mobile.preview}"
LOCK_PIN="${LOCK_PIN:-}"
a() { "$ADB" -s "$SERIAL" "$@"; }
fail=0
a shell settings put system screen_off_timeout 2147483647 >/dev/null 2>&1

screen_text() {
  a shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
  a shell cat /sdcard/ui.xml 2>/dev/null
}

send() { # path
  a shell input keyevent KEYCODE_WAKEUP >/dev/null 2>&1
  a shell "am start -a android.intent.action.VIEW -d 'waves:///$1' -f 0x14000000 $PKG" >/dev/null 2>&1
}

unlock() {
  [ -n "$LOCK_PIN" ] || return 0
  sleep 4
  a shell input text "$LOCK_PIN"
  a shell input keyevent 66
}

expect() { # name, needle, [wait]
  local name="$1" needle="$2" waited=0
  while [ "$waited" -lt "${3:-30}" ]; do
    if screen_text | grep -q "$needle"; then echo "PASS $name"; return 0; fi
    sleep 2
    waited=$((waited + 2))
  done
  echo "FAIL $name (no '$needle' on screen)"
  fail=1
}

go_home() { a shell input keyevent 3; sleep 1; }

SENTENCE="500 for lunch with Ravi"
run_voice() { # name
  local nonce
  nonce="$(date +%s)000"
  send "voice?heard=500%20for%20lunch%20with%20Ravi&hn=$nonce"
  unlock
  expect "$1" "$SENTENCE"
}

# Warm, open on Home.
run_voice "voice heard, warm"

# Cold.
a shell am force-stop "$PKG"
run_voice "voice heard, cold"

# Backgrounded.
go_home
run_voice "voice heard, backgrounded"

# Plain links, cold and warm.
a shell am force-stop "$PKG"
send "voice"; unlock; expect "plain voice, cold" "Tell Waves"
a shell am force-stop "$PKG"
send "capture"; unlock; expect "plain capture, cold" "Save an expense"
go_home
send "voice"; unlock; expect "plain voice, backgrounded" "Tell Waves"

# Locked (only when the app lock is on and LOCK_PIN is known): wait past the
# "ask again after" window so the lock comes back, then tap.
if [ -n "$LOCK_PIN" ]; then
  # Warm and locked: the lock gate remounts the app, so the sentence need not stay
  # on screen, but its inbox draft must be in Review.
  go_home; sleep 40
  send "voice?heard=800%20for%20locked%20warm&hn=$(date +%s)001"; unlock; sleep 8
  a shell input tap 755 2320
  expect "voice heard, locked warm (draft in Review)" "locked warm"
  a shell am force-stop "$PKG"
  run_voice "voice heard, locked cold"
fi

# Invite: pass INVITE_TOKEN (a live token) to include it.
if [ -n "${INVITE_TOKEN:-}" ]; then
  a shell am force-stop "$PKG"
  send "join?token=$INVITE_TOKEN"; unlock; expect "invite, cold" "${INVITE_NEEDLE:-Join}"
fi

exit "$fail"
