#!/bin/sh
# LGPL・MPL の部品の、対応するソースの写しを扱う（docs/licenses.md）。中身は tools/licenses/sources.json（gen_notices.ts が書く）。
#   sh tools/archive_sources.sh <出力先>   files を出力先に集め、SHA256SUMS を書く（sources.yml）
#   sh tools/archive_sources.sh --check     その名前のリリースがあり、files と SHA256SUMS が揃っているかを gh で確かめる（release.yml）
set -eu
root=$(cd "$(dirname "$0")/.." && pwd)
json=$root/tools/licenses/sources.json
release=$(jq -r .release "$json")

if [ "$1" = --check ]; then
  state=$(gh release view "$release" --json isDraft,assets) || {
    echo "対応するソースのリリース $release がない。Actions の Sources を回す（docs/licenses.md）" >&2
    exit 1
  }
  [ "$(echo "$state" | jq -r .isDraft)" = false ] || { echo "$release は公開されていない" >&2; exit 1; }
  have=$(echo "$state" | jq -r '.assets[].name')
  for f in $(jq -r '.files[].file' "$json") SHA256SUMS; do
    echo "$have" | grep -qxF "$f" || { echo "$release に $f がない" >&2; exit 1; }
  done
  echo "$release に対応するソースが揃っている"
  exit 0
fi

mkdir -p "$1"
out=$(cd "$1" && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
jq -c '.files[]' "$json" | while read -r f; do
  get() { echo "$f" | jq -r ".$1 // empty"; }
  name=$(get file)
  if [ -n "$(get path)" ]; then
    cp "$root/$(get path)" "$out/$name"
  elif [ -n "$(get url)" ]; then
    curl -sfL -o "$out/$name" "$(get url)"
  else
    dir=${name%.tar.gz}
    git init -q "$work/$dir"
    git -C "$work/$dir" fetch -q --depth 1 --filter=blob:none "https://github.com/$(get repo)" "$(get ref)"
    # 試験・ベンチマーク・ウェブサイトは組むのに使わないので除く（WebKit の LayoutTests だけで数 GB ある）
    git -C "$work/$dir" sparse-checkout set --no-cone '/*' $(echo "$f" | jq -r '(.exclude // [])[] | "!/" + . + "/"')
    git -C "$work/$dir" checkout -q FETCH_HEAD
    git -C "$work/$dir" rev-parse HEAD > "$work/$dir/.source-commit"
    tar -czf "$out/$name" -C "$work" --exclude=.git "$dir"
    rm -rf "${work:?}/$dir"
  fi
  echo "$name: $(wc -c < "$out/$name" | tr -d ' ') bytes"
done
(cd "$out" && shasum -a 256 $(jq -r '.files[].file' "$json") > SHA256SUMS)
