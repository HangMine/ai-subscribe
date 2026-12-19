#!/bin/bash
# Release=v0.1.3
set +x
set -euo pipefail
umask 077
gateway=https://transfer.ki-ki.app/v1
service=app.ki-ki.transfer.codex.native
selector='model_provider = "kiki_native"'
conflict='配置已变更或存在冲突。请检查 Codex 服务商设置，未覆盖配置。'
fail() { printf '%s\n' "$1" >&2; exit 1; }

find_desktop() {
  local app
  for app in /Applications/{Codex,ChatGPT}.app "$HOME"/Applications/{Codex,ChatGPT}.app; do
    if [[ -x "$app/Contents/Resources/codex" ]] && /usr/bin/codesign --verify -R 'anchor apple generic and certificate leaf[subject.OU] = "2DC432GLL2"' "$app" 2>/dev/null; then
      printf '%s' "$app/Contents/Resources/codex"
      return
    fi
  done
  fail '未检测到官方 Codex 桌面版。请从 https://chatgpt.com/download/ 安装或更新，拖入「应用程序」，完全退出后再继续。'
}

confirm_change() {
  /usr/bin/osascript - "$1" >/dev/null 2>&1 <<'APPLESCRIPT' || fail '已取消。'
on run argv
  display dialog (item 1 of argv) with title "KIKI / Codex" buttons {"取消", "继续"} default button "取消" cancel button "取消"
end run
APPLESCRIPT
}

read_key() {
  if [[ -n "$secret_file" ]]; then
    /bin/cat "$secret_file"
  else
    if [[ "$account" = yes ]]; then /usr/bin/open 'https://transfer.ki-ki.app/'; fi
    /usr/bin/osascript -e 'text returned of (display dialog "请粘贴 KIKI API Key，密钥将保存在登录钥匙串中。" default answer "" with hidden answer with title "KIKI / Codex")' 2>/dev/null
  fi
}

has_key() { /usr/bin/security find-generic-password -s "$service" -a "$1" >/dev/null 2>&1; }
delete_key() { /usr/bin/security delete-generic-password -s "$service" -a "$1" >/dev/null 2>&1; }
save_key() {
  local key
  key=$(read_key) || fail '已取消。'
  # macOS can reject large repeat bounds in POSIX regular expressions.
  [[ ${#key} -ge 8 && ${#key} -le 1024 && "$key" =~ ^[a-zA-Z0-9._~+/=-]+$ ]] || fail 'Key 格式不正确，请重新复制。'
  # Pass the value over stdin, never in argv. The restricted alphabet above
  # prevents quotes, whitespace or new commands in security interactive mode.
  builtin printf 'add-generic-password -s %s -a %s -w "%s"\n' "$service" "$1" "$key" | /usr/bin/security -i >/dev/null 2>&1 || fail '无法写入登录钥匙串。'
  [[ "$(/usr/bin/security find-generic-password -s "$service" -a "$1" -w 2>/dev/null)" = "$key" ]] || fail '无法验证钥匙串，请检查访问权限。'
}

provider_block() {
  cat <<TOML
# >>> KIKI native $1
[model_providers.kiki_native]
name = "KIKI"
base_url = "$gateway"
wire_api = "responses"
requires_openai_auth = false
[model_providers.kiki_native.auth]
command = "/usr/bin/security"
args = ["find-generic-password", "-s", "$service", "-a", "$1", "-w"]
timeout_ms = 30000
refresh_interval_ms = 300000
# <<< KIKI native
TOML
}

# Only mask a simple top-level selector. Keep all other bytes, including CRLF.
select_provider() {
  [[ "$1" != *'"""'* && "$1" != *"'''"* && "$1" != *kiki_native* && "$1" != *'# KIKI previous:'* && "$1" != *'# >>> KIKI native'* ]] || return 1
  local line offset=0 root_key value
  root_key="^[[:blank:]]*['\"]?(profile|model_catalog_json|model_provider)['\"]?[[:blank:]]*="
  value="=[[:blank:]]*(\"[^\"]*\"|'[^']*')[[:space:]]*(#.*)?$"
  printf '%s\n' "$selector"
  while IFS= read -r line; do
    [[ "$line" =~ ^[[:blank:]]*\[ ]] && break
    if [[ "$line" =~ $root_key ]]; then
      [[ "${BASH_REMATCH[1]}" = model_provider && "$line" =~ $value ]] || return 1
      printf '%s# KIKI previous: %s.' "${1:0:offset}" "${1:offset}"
      return
    fi
    offset=$((offset+${#line}+1))
  done <<< "$1"
  printf '%s.' "$1"
}

fingerprint() {
  if [[ -f "$1" ]]; then /usr/bin/shasum -a 256 < "$1" | cut -d' ' -f1; else printf missing; fi
}

desktop_check() {
  local folder=$1
  shift
  (cd "$folder" && exec /usr/bin/env -i HOME="$HOME" CODEX_HOME="$folder" PATH=/usr/bin:/bin:/usr/sbin:/sbin \
    TMPDIR="${TMPDIR:-/tmp}" HTTPS_PROXY="${HTTPS_PROXY:-}" HTTP_PROXY="${HTTP_PROXY:-}" NO_PROXY="${NO_PROXY:-}" \
    "$cli" "$@" </dev/null) >"$folder/result" 2>"$folder/error" &
  local runner=$!
  local seconds=0
  while kill -0 "$runner" 2>/dev/null; do
    if (( seconds >= 90 )); then
      kill "$runner" 2>/dev/null || true
      wait "$runner" || true
      fail 'Codex 检查超时。请检查网络和客户端版本。'
    fi
    sleep 1
    seconds=$((seconds+1))
  done
  wait "$runner"
}

check_candidate() {
  local folder=$1
  printf '%s' "$candidate" > "$folder/config.toml"
  desktop_check "$folder" app-server --print-startup-config || fail 'Codex 无法加载配置。请检查 TOML 或更新桌面应用。'
  {
    printf '%s\n' "$selector"
    printf '%s' "$candidate" | awk '/^[ \t]*\[/{table=1} !table && /^[ \t]*(model|model_reasoning_effort)[ \t]*=[ \t]*("[a-zA-Z0-9_.-]+"|\047[a-zA-Z0-9_.-]+\047)[ \t]*(#.*)?\r?$/{print}'
    printf '%s\n' "$block" | awk '/^wire_api =/{print "request_max_retries = 0\nstream_max_retries = 0"} {print}'
  } > "$folder/config.toml"
  if desktop_check "$folder" exec --ephemeral --json --skip-git-repo-check --ignore-rules --sandbox read-only \
      -c features.shell_tool=false -c features.multi_agent=false -c 'web_search="disabled"' 'Do not use any tools. Reply only OK.' &&
      grep -Eq '"type":"item.completed".*"type":"agent_message".*"text":"[^"]+' "$folder/result" &&
      grep -Fq '"type":"turn.completed"' "$folder/result"; then
    return
  fi
  if grep -Eqi '401|invalid_api_key' "$folder/result" "$folder/error"; then fail 'Key 无效或已过期，请更换 Key。'; fi
  if grep -Eqi '403|402|429|insufficient_quota' "$folder/result" "$folder/error"; then fail '请检查 KIKI 权限、额度和限流。'; fi
  fail '未能验证 GPT 回复。请检查钥匙串权限、网络、模型权限和桌面版兼容性。'
}

cleanup_setup() {
  if [[ -n "$pending" ]]; then rm -f -- "$pending"; fi
  if [[ -n "$scratch" ]]; then rm -rf -- "$scratch"; fi
  if [[ -n "$new_key" ]]; then delete_key "$new_key" || true; fi
}

apply_config() {
  pending=$(mktemp "$home_dir/.kiki.XXXXXXXX")
  printf '%s' "$1" > "$pending"
  [[ "$(fingerprint "$file")" = "$before" ]] || fail "$conflict"
  if [[ "$2" = remove ]]; then rm -- "$file"; else mv -f -- "$pending" "$file"; fi
}

new_id() { /usr/bin/uuidgen | tr -d '-' | tr 'A-F' 'a-f'; }

setup_codex() {
  action=install account=no secret_file=''
  while (($#)); do
    case "$1" in
      -action) action=$2; shift 2 ;;
      -account) account=yes; shift ;;
      -secret-file) secret_file=$2; shift 2 ;;
      *) fail '不支持的参数。' ;;
    esac
  done
  case "$action" in install|diagnose|repair|rotate|restore) ;; *) fail '不支持的操作。' ;; esac
  home_dir=${CODEX_HOME:-"$HOME/.codex"}
  file="$home_dir/config.toml"
  base="$home_dir/ai-subscribe/native"
  [[ "$home_dir" = /* && ! -L "$home_dir" && ! -L "$home_dir/ai-subscribe" && ! -L "$base" && ! -L "$file" ]] || fail "$conflict"
  if [[ "$action" != restore ]]; then cli=$(find_desktop); fi
  before=$(fingerprint "$file")
  original='' old_id='' new_key='' pending='' scratch=''
  trap cleanup_setup EXIT
  if [[ "$before" != missing ]]; then
    original=$(cat "$file" && printf .)
    original=${original%.}
  fi
  if [[ "$original" =~ '# >>> KIKI native '([0-9a-f]{32}) ]]; then
    old_id=${BASH_REMATCH[1]}
    old_block=$'\n'"$(provider_block "$old_id")"$'\n'
    [[ "$original" = "$selector"$'\n'* && "$original" = *"$old_block"* && -d "$base/$old_id" && ! -L "$base/$old_id" ]] || fail "$conflict"
    original=${original#*$'\n'}
    original="${original%%"$old_block"*}${original#*"$old_block"}"
    original=${original/'# KIKI previous: '/}
    [[ "$original" != *kiki_native* && "$original" != *'# >>> KIKI native'* ]] || fail "$conflict"
  fi
  if [[ "$action" = diagnose ]]; then
    [[ -n "$old_id" ]] && has_key "$old_id" || fail '未配置或凭据异常，请执行配置或修复。'
    printf '%s\n' '已检测到 Codex、KIKI 服务地址和钥匙串条目。未发送请求。'
    return
  fi
  if [[ "$action" = restore ]]; then
    [[ -n "$old_id" ]] || fail '没有可恢复的 KIKI 原生脚本配置。'
    confirm_change '请先退出 Codex。恢复之前的服务商，并删除本次保存的 Key？'
    mode=write
    if [[ -z "$original" && -f "$base/$old_id/no-config" ]]; then mode=remove; fi
    apply_config "$original" "$mode"
    delete_key "$old_id" || fail '已恢复配置，旧凭据未能从钥匙串移除。'
    printf '%s\n' '已恢复原配置。'
    return
  fi
  selected=$(select_provider "$original") || fail "$conflict"
  selected=${selected%.}
  confirm_change '请完全退出 Codex。将默认服务商切换到 transfer.ki-ki.app，之后模型请求可能包含项目内容。现在验证一次 GPT 回复，可能产生少量费用。继续吗？'
  id=$old_id
  if [[ -z "$id" || "$action" = rotate || "$account" = yes || -n "$secret_file" ]] || ! has_key "$id"; then
    id=$(new_id)
    [[ "$id" =~ ^[0-9a-f]{32}$ ]] || fail '无法生成凭据标识。'
    new_key=$id
    save_key "$id"
  fi
  block=$(provider_block "$id")
  candidate="$selected"$'\n'"$block"$'\n'
  scratch=$(mktemp -d "${TMPDIR:-/tmp}/kiki.XXXXXXXX")
  check_candidate "$scratch"
  mkdir -p "$base/$id"
  if [[ "$before" != missing && ! -f "$base/$id/before.toml" ]]; then cat "$file" > "$base/$id/before.toml"; fi
  if [[ "$before" = missing || ( -n "$old_id" && -f "$base/$old_id/no-config" ) ]]; then touch "$base/$id/no-config"; fi
  apply_config "$candidate" write
  new_key=''
  if [[ -n "$old_id" && "$old_id" != "$id" ]] && has_key "$old_id"; then delete_key "$old_id" || fail '已完成切换，旧凭据未能从钥匙串移除。'; fi
  printf '%s\n' '✅ Codex 已配置成功。'
}

if [[ "${BASH_SOURCE[0]}" = "$0" ]]; then
  [[ "$(uname -s)" = Darwin ]] || fail '请在 macOS 本机运行。'
  setup_codex "$@"
fi
