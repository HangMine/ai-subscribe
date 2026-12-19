#!/bin/bash
# Exercise the same config path without a real Keychain, GUI or model call.
set -eu
cd "$(dirname "$0")/.."
source codex/install.sh
workspace=$(mktemp -d)
trap 'rm -rf -- "$workspace"' EXIT
export CODEX_HOME="$workspace/test home"
mkdir "$CODEX_HOME"
cfg="$CODEX_HOME/config.toml"
# The hosted macOS runner also checks security's stdin and readback behavior
# with a throwaway key and an isolated service name. Never touch a user keychain locally.
if [[ "${GITHUB_ACTIONS:-}" = true && "$(uname -s)" = Darwin ]]; then
  (
    id=$(new_id)
    service="app.ki-ki.transfer.codex.test.$id"
    trap 'delete_key "$id" || true' EXIT
    read_key() { printf '%s' "fake-test-$id"; }
    save_key "$id"
    has_key "$id"
  )
fi
find_desktop() { printf 'fixture'; }
confirm_change() { :; }
new_id() { printf '%032d' "$generation"; }
has_key() { [[ -f "$workspace/$1" ]]; }
save_key() { touch "$workspace/$1"; }
delete_key() { rm -f "$workspace/$1"; }
if [[ ! -x /usr/bin/shasum ]]; then
  fingerprint() { if [[ -f "$1" ]]; then sha256sum < "$1" | cut -d' ' -f1; else printf missing; fi; }
fi
check_candidate() {
  [[ "$candidate" = *'base_url = "https://transfer.ki-ki.app/v1"'* && "$candidate" = *'command = "/usr/bin/security"'* ]] || exit 2
  case "$outcome" in
    reject) fail 'expected rejection' ;;
    concurrent) printf '# user edit' >> "$cfg" ;;
  esac
}
run_setup() { (set -e; setup_codex "$@"); }
expect_failure() {
  set +e
  run_setup "$@" > /dev/null 2>&1
  local status=$?
  set -e
  [[ "$status" != 0 ]] || fail 'unexpected success'
}
outcome=accept generation=1
run_setup
run_setup -action diagnose
run_setup -action restore
[[ ! -f "$cfg" ]]
printf "model_provider = 'prior' # keep\r\n[profiles.x]\r\nmodel_provider = 'other'" > "$cfg"
cp "$cfg" "$workspace/original"
run_setup
grep -Fq "model_provider = 'other'" "$cfg"
cp "$cfg" "$workspace/applied"
outcome=reject generation=2
expect_failure -action rotate
cmp "$cfg" "$workspace/applied"
[[ ! -e "$workspace/$(new_id)" ]]
outcome=accept
run_setup -action rotate
run_setup -action repair
printf '\n[projects.test]\n' >> "$cfg"
printf '\n[projects.test]\n' >> "$workspace/original"
run_setup -action restore
cmp "$workspace/original" "$cfg"
outcome=concurrent generation=3
expect_failure
grep -q 'user edit' "$cfg"
printf 'prompt = """test"""' > "$cfg"
expect_failure
printf 'macOS config, rollback and conflict checks passed\n'
