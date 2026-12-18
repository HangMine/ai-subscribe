#!/bin/bash
set -euo pipefail
umask 077
Release=v0.1.2
amd64=242dca93ac944832d3b418f7a97320d732d27366c60ae2a6a629a82f26214077
arm64=fb1a8091d784399aba09db6d4814eadcdb159b7eb52fe8d15435596a9c99606f
if [[ "$(uname -s)" != Darwin ]]; then echo '请在 macOS 本机运行。' >&2; exit 1; fi
case "$(uname -m)" in
  arm64) arch=arm64; expected=$arm64 ;;
  x86_64) arch=amd64; expected=$amd64 ;;
  *) exit 1 ;;
esac
name="kiki-darwin-$arch"
binary="$(mktemp -t kiki)"
trap 'rm -f -- "$binary"' EXIT
base='https://transfer.ki-ki.app/codex/bin'
if [[ "${1:-}" == '--mirror' ]]; then
  base='https://hangmine.github.io/ai-subscribe/codex/bin'
  shift
fi
status="$(/usr/bin/curl --disable --proto '=https' --fail --silent --show-error --max-time 120 --write-out '%{http_code}' "$base/$name" -o "$binary")"
if [[ "$status" != 200 ]]; then echo '下载地址异常，已停止。' >&2; exit 1; fi
if [[ "$(/usr/bin/shasum -a 256 "$binary" | awk '{print $1}')" != "$expected" ]]; then
  echo '安装程序校验失败，已停止。' >&2
  exit 1
fi
if [[ "$#" == 1 && "$1" == '--verify-only' ]]; then echo 'Verified'; exit 0; fi
chmod 700 "$binary"
"$binary" "$@"
