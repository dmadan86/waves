#!/usr/bin/env bash
# Drives the Maestro flows inside the CI emulator. This lives in a file, invoked
# as a single line from the workflow, because android-emulator-runner parses its
# inline `script:` line-by-line — a multi-line `for` loop or a persisted `export`
# in the inline block would not survive that. One `bash e2e/run-maestro.sh` runs
# as one command, so the loop and PATH behave normally.
#
# Each flow mutates the shared staging backend (archive, leave, rename, delete),
# so the deterministic fixture is reseeded before every flow. The seed is
# idempotent (reset + rebuild) and each flow's login.yaml does clearState, so no
# state leaks across. Flows run one at a time so login.yaml is never standalone.
#
# Requires in the environment: E2E_SUPABASE_URL, E2E_SERVICE_KEY, E2E_EMAIL,
# E2E_PASSWORD (the seeder + Maestro read these).
set -uo pipefail

# A pinned Maestro release, checked against its SHA-256 before anything in it runs
# (rather than piping the get.maestro.mobile.dev installer, which fetches whatever
# is latest, into bash). To upgrade: take the new tag and the maestro.zip digest
# from `gh api repos/mobile-dev-inc/maestro/releases/tags/cli-X.Y.Z`.
MAESTRO_VERSION=2.14.0
MAESTRO_SHA256=8ec4d45b57d8fe1cabac5063fba93fe8badd1b0768a01918be2c192b28b96500
maestro_zip="$(mktemp -d)/maestro.zip"  # BSD mktemp (macOS) has no --suffix
curl -fLsS --proto '=https' --proto-redir '=https' -o "$maestro_zip" \
  "https://github.com/mobile-dev-inc/Maestro/releases/download/cli-${MAESTRO_VERSION}/maestro.zip" \
  || { echo "Maestro ${MAESTRO_VERSION} download failed"; exit 1; }
echo "${MAESTRO_SHA256}  ${maestro_zip}" | shasum -a 256 -c - || { echo "Maestro zip checksum mismatch"; exit 1; }
rm -rf "$HOME/.maestro"
unzip -q "$maestro_zip" -d "$HOME/.maestro-unpack" || { echo "Maestro unzip failed"; exit 1; }
mv "$HOME/.maestro-unpack/maestro" "$HOME/.maestro"
rm -rf "$HOME/.maestro-unpack" "$maestro_zip"
export PATH="$PATH:$HOME/.maestro/bin"
[ -x "$HOME/.maestro/bin/maestro" ] || { echo "Maestro did not install"; exit 1; }

# E2E_PLATFORM=ios drives a booted iOS simulator (the e2e-ios job installs the app);
# the flows are the Android ones with the iOS bundle id swapped in.
FLOW_DIR=e2e
if [ "${E2E_PLATFORM:-android}" = "ios" ]; then
  FLOW_DIR="$(mktemp -d)/e2e"
  cp -R e2e "$FLOW_DIR"
  # iOS has no back button, so `back` becomes the on-screen way back.
  sed -i '' -e 's/^appId: app\.waves\.mobile$/appId: app.wavs.mobile/' \
    -e 's|^- back$|- runFlow: ios/go-back.yaml|' "$FLOW_DIR"/*.yaml
  # iOS reads a row as one label, "Goa trip. Kind: Trip · 4 members" or "Merge people (2)", and
  # Maestro matches whole labels, so every plain label may be followed by the rest of its row.
  perl -CSD -Mutf8 -pi -e "s/^(\\s*(?:- )?(?:tapOn|assertVisible|assertNotVisible|visible|text|element): '[^'\\\\^\\\$*?+(|]+)'/\\1([.,:] .*| \\\\(.*)?'/" "$FLOW_DIR"/*.yaml
  # The iPhone's Home shows Goa trip under the tab bar.
  perl -pi -e "s/^- tapOn: 'Goa trip.*/- runFlow: ios\/open-goa-trip.yaml/" "$FLOW_DIR"/*.yaml
  # An iPhone's number pad has no key that closes it, so failing to hide it is no failure.
  # (login.yaml keeps the strict form: its button sits under the keyboard.)
  for f in "$FLOW_DIR"/*.yaml; do
    [ "$(basename "$f")" = login.yaml ] || perl -pi -e 's/^- hideKeyboard$/- hideKeyboard:\n    optional: true/' "$f"
  done
  # The driver can take more than the default two minutes to start on a busy runner.
  export MAESTRO_DRIVER_STARTUP_TIMEOUT=300000
  # A login per job: the Android job and the other iOS parts run at the same time, and each
  # reseeds its own login's data between flows.
  export E2E_EMAIL="ios${E2E_SHARD:+${E2E_SHARD%/*}}-${E2E_EMAIL}"
else
  # Whole-session logcat for the artifact: the per-flow logs Maestro keeps start after launch.
  adb logcat -c; adb logcat -v time > logcat-full.txt 2>&1 &
  # A "Pixel Launcher isn't responding" ANR dialog on a loaded emulator sits on top of the
  # app and fails every flow; hide system error dialogs for the session.
  adb shell settings put global hide_error_dialogs 1
  adb install -r apps/mobile/android/app/build/outputs/apk/release/app-release.apk
  # Fail here, loudly, if the app did not land — not 20 flows later as "not installed".
  adb devices -l
  adb shell pm list packages -3
  adb shell pm list packages app.waves.mobile | grep -q app.waves.mobile || { echo "app.waves.mobile not installed after adb install"; exit 1; }
fi

# local-privacy-audit is not here: its route (/dev/local-privacy) exists only in
# __DEV__ builds and this run installs the release build. Run it by hand against a
# debug build.
FLOWS=(
  home-to-add-expense
  forecast-today-target
  family-reminders
  family-recurring-reminders
  edit-expense
  voice-entry-typed
  delete-restore-expense
  rename-archive-group
  change-logo
  capture-assign
  tab-bar-returns
  back-through-the-stack
  custom-tags
  locale-switch
  sign-out-privacy
  clone-group
  group-photo-paid-gate
  friends-merge-guests
  leave-group
  widget-deeplinks
  auth-providers
  welcome-door
  usage-analytics
)

# Android's hardware back button is what this one tests; iOS has none.
if [ "${E2E_PLATFORM:-android}" = "ios" ]; then
  ios_flows=()
  for flow in "${FLOWS[@]}"; do
    [ "$flow" = "back-through-the-stack" ] || ios_flows+=("$flow")
  done
  FLOWS=("${ios_flows[@]}")
fi

# The Waves Assistant flows (docs/assistant-qa-checklist.md has the manual half).
# Each is `flow:seed-extras`; the extras are E2E_SEED_EXTRAS for seed-e2e.mjs.
# They need the staging voice-agent function to run with VOICE_AGENT_STUB=1
# (supabase/functions/_shared/voiceStub.ts), and they are the flows that need
# the corrections build (correction, undo). The sub-flows assistant-open,
# assistant-say, assistant-intro and assistant-close are not listed: like
# login.yaml they only run inside another flow.
ASSISTANT_FLOWS=(
  assistant-personal-add:assistant
  assistant-group-add-payer:assistant
  assistant-skip-twice:assistant
  assistant-mute:assistant
  assistant-correction:assistant
  assistant-undo:assistant
  assistant-duplicate:assistant,duplicate
  assistant-offline:assistant
  assistant-clarify:assistant
  assistant-balance-question:assistant
  assistant-settings-toggle:assistant
  assistant-intro-once:assistant
  review-prompt:assistant,review
  personal-local-shadow:assistant
)

# A non-blank E2E_FLOWS (space-separated) narrows the run to the named flows.
if [[ "${E2E_FLOWS:-}" =~ [^[:space:]] ]]; then
  read -ra selected <<< "${E2E_FLOWS}"
  if [ "${#selected[@]}" -eq 0 ]; then
    echo "E2E_FLOWS must select at least one flow" >&2
    exit 1
  fi
  main_flows=()
  assistant_flows=()
  for flow in "${selected[@]}"; do
    found=0
    for candidate in ${FLOWS[@]+"${FLOWS[@]}"}; do
      if [ "$flow" = "$candidate" ]; then
        main_flows+=("$candidate")
        found=1
        break
      fi
    done
    for entry in ${ASSISTANT_FLOWS[@]+"${ASSISTANT_FLOWS[@]}"}; do
      if [ "$flow" = "${entry%%:*}" ]; then
        assistant_flows+=("$entry")
        found=1
        break
      fi
    done
    # The duplicate-members scenarios run in their own chained loop below.
    case "$flow" in duplicate-member-voice-join | duplicate-member-merge-card) found=1 ;; esac
    if [ "$found" -eq 0 ]; then
      echo "Unknown flow in E2E_FLOWS: $flow" >&2
      exit 1
    fi
  done
  FLOWS=(${main_flows[@]+"${main_flows[@]}"})
  ASSISTANT_FLOWS=(${assistant_flows[@]+"${assistant_flows[@]}"})
elif [ "${E2E_ASSISTANT:-0}" != "1" ]; then
  ASSISTANT_FLOWS=()
fi

# E2E_SHARD=2/4 runs the second of four parts of the list, so several machines can share it.
if [ -n "${E2E_SHARD:-}" ]; then
  shard_flows=()
  i=0
  for flow in ${FLOWS[@]+"${FLOWS[@]}"}; do
    [ $((i++ % ${E2E_SHARD#*/} + 1)) -ne "${E2E_SHARD%/*}" ] || shard_flows+=("$flow")
  done
  FLOWS=(${shard_flows[@]+"${shard_flows[@]}"})
  # The assistant flows are not split: the first part runs them.
  [ "${E2E_SHARD%/*}" = 1 ] || { ASSISTANT_FLOWS=(); E2E_FLOWS="none"; }
  echo "part ${E2E_SHARD}: ${FLOWS[*]-}"
fi

# One flow, stopped after 10 minutes: a driver that lost its device waits for ever and
# would use up the whole job. On iOS the simulator is restarted and the flow gets one more go.
# (perl, because macOS has no `timeout`.)
run_flow() {
  perl -e 'alarm 600; exec @ARGV or exit 127' maestro test \
    --env E2E_EMAIL="${E2E_EMAIL}" \
    --env E2E_PASSWORD="${E2E_PASSWORD}" \
    "$1"
  local code=$?
  if [ "$code" -eq 142 ]; then
    echo "::error::$(basename "$1") was stopped after 10 minutes"
    if [ "${E2E_PLATFORM:-android}" = "ios" ]; then
      local udid
      udid="$(xcrun simctl list devices booted | grep -oE '[0-9A-F-]{36}' | head -1)"
      xcrun simctl shutdown "$udid"; xcrun simctl boot "$udid"; xcrun simctl bootstatus "$udid" -b
      if [ "${2:-}" != "again" ]; then
        # The stopped try may have changed the data (`extras` is the calling loop's).
        E2E_SEED_EXTRAS="${extras:-}" node e2e/seed-e2e.mjs || return 1
        run_flow "$1" again
        return
      fi
    fi
  fi
  return "$code"
}

status=0
for flow in ${FLOWS[@]+"${FLOWS[@]}"}; do
  echo "::group::seed + ${flow}"
  # forecast-* flows need the `forecast` feature flag on in staging (off by default).
  extras=""
  case "${flow}" in forecast-*) extras="forecast" ;; family-reminders|family-recurring-reminders) extras="reminders" ;; esac
  if ! E2E_SEED_EXTRAS="${extras}" node e2e/seed-e2e.mjs; then
    status=1
    echo "::endgroup::"
    continue
  fi
  started="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  run_flow "${FLOW_DIR}/${flow}.yaml" || status=1
  # The flow only drives the app; this reads the staging app_events rows it made.
  if [ "${flow}" = "usage-analytics" ]; then
    node e2e/usage-events.mjs "${started}" || status=1
  fi
  echo "::endgroup::"
done

# Off by default so the nightly stays what it was: set E2E_ASSISTANT=1 (or run the
# workflow with it) once the staging stub is on, or select specific assistant flows
# with E2E_FLOWS. Selection above preserves their seed extras.
for entry in ${ASSISTANT_FLOWS[@]+"${ASSISTANT_FLOWS[@]}"}; do
  flow="${entry%%:*}"
  extras="${entry#*:}"
  echo "::group::seed (${extras}) + ${flow}"
  if ! E2E_SEED_EXTRAS="${extras}" node e2e/seed-e2e.mjs; then
    status=1
    echo "::endgroup::"
    continue
  fi
  run_flow "${FLOW_DIR}/${flow}.yaml" || status=1
  echo "::endgroup::"
done

# Duplicate members (docs/qa/duplicate-members-2026-12.md): one scenario is three
# sessions, because a Maestro flow is one signed-in person. A makes the group by voice, a
# backend step mints the link and B's account, B joins, then A finishes. Each scenario is
# `final-flow:b-flow`. Needs the staging voice stub for the create_group sentence, so it
# runs only when selected by name (E2E_FLOWS) or with E2E_ASSISTANT=1.
DUP_SCENARIOS=(
  duplicate-member-voice-join:duplicate-member-voice-join-b
  duplicate-member-merge-card:duplicate-member-merge-card-b
)
run_dup=0
if [ "${E2E_ASSISTANT:-0}" = "1" ]; then run_dup=1; fi
for want in ${E2E_FLOWS:-}; do
  case "$want" in duplicate-member-*) run_dup=1 ;; esac
done
if [ "${run_dup}" = "1" ]; then
  for pair in "${DUP_SCENARIOS[@]}"; do
    final="${pair%%:*}"
    joiner="${pair#*:}"
    if [ -n "${E2E_FLOWS:-}" ] && ! [[ " ${E2E_FLOWS} " == *" ${final} "* ]]; then continue; fi
    echo "::group::duplicate members: ${final}"
    # Seed with the assistant extra: the login user is Pro on the voice agent.
    if ! E2E_SEED_EXTRAS=assistant node e2e/seed-e2e.mjs; then status=1; echo "::endgroup::"; continue; fi
    if ! maestro test --env E2E_EMAIL="${E2E_EMAIL}" --env E2E_PASSWORD="${E2E_PASSWORD}" \
      e2e/duplicate-member-create-group.yaml; then status=1; echo "::endgroup::"; continue; fi
    prep="$(node e2e/dup-members.mjs prepare)" || { status=1; echo "::endgroup::"; continue; }
    inv="$(node e2e/dup-members.mjs invite)" || { status=1; echo "::endgroup::"; continue; }
    B_EMAIL="$(echo "${prep}" | sed -n 's/^B_EMAIL=//p')"
    JOIN_TOKEN="$(echo "${inv}" | sed -n 's/^JOIN_TOKEN=//p')"
    GROUP_ID="$(echo "${inv}" | sed -n 's/^GROUP_ID=//p')"
    if ! maestro test --env B_EMAIL="${B_EMAIL}" --env JOIN_TOKEN="${JOIN_TOKEN}" \
      --env E2E_PASSWORD="${E2E_PASSWORD}" "${FLOW_DIR}/${joiner}.yaml"; then status=1; echo "::endgroup::"; continue; fi
    maestro test --env E2E_EMAIL="${E2E_EMAIL}" --env E2E_PASSWORD="${E2E_PASSWORD}" \
      --env GROUP_ID="${GROUP_ID}" "${FLOW_DIR}/${final}.yaml" || status=1
    echo "::endgroup::"
  done
fi

exit "${status}"
