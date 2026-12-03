#!/bin/sh
# wheel のプラットフォームのタグが、中のバイナリの実際の要求を満たしているかを確かめる（sh tools/check_wheel.sh <wheel>）。
# タグは「この環境なら動く」という約束なので、下限を実際より低く書いていたら落とす（docs/pypi.md）。
set -eu
whl=$1
tag=$(basename "$whl" .whl)
tag=${tag##*-}
d=$(mktemp -d)
trap 'rm -rf "$d"' EXIT
python3 -m zipfile -e "$whl" "$d"
bin=$(echo "$d"/od_slides-*.data/scripts/od-slides)
[ -f "$bin" ] || { echo "$whl に od-slides がない" >&2; exit 1; }
fail() { echo "$whl: $*" >&2; exit 1; }

case $tag in
  macosx_*)
    minos=$(otool -l "$bin" | awk '/LC_BUILD_VERSION/ { f = 1 } f && $1 == "minos" { print $2; exit }')
    want=$(echo "$tag" | sed -E 's/^macosx_([0-9]+)_([0-9]+)_.*/\1.\2/')
    [ "$minos" = "$want" ] || fail "minos は $minos（タグは $want）"
    other=$(otool -L "$bin" | tail -n +2 | awk '{ print $1 }' | grep -v -E '^/(usr/lib|System)/' || true)
    [ -z "$other" ] || fail "/usr/lib・/System の外にリンクしている: $other"
    echo "$tag: minos $minos"
    ;;
  manylinux_*)
    # manylinux の方針が許す共有ライブラリのうち、C の実行時のものだけを許す（libstdc++ などが要るようになったら、その版も比べる）
    needed=$(readelf -d "$bin" | sed -n 's/.*(NEEDED).*\[\(.*\)\]/\1/p')
    other=$(echo "$needed" | grep -v -x -E 'libc\.so\.6|libm\.so\.6|libpthread\.so\.0|libdl\.so\.2|librt\.so\.1|ld-linux-(x86-64\.so\.2|aarch64\.so\.1)' || true)
    [ -z "$other" ] || fail "manylinux で許さない共有ライブラリを使っている: $other"
    glibc=$(objdump -T "$bin" | grep -o 'GLIBC_[0-9][0-9.]*' | sed 's/GLIBC_//' | sort -u -V | tail -n 1)
    want=$(echo "$tag" | sed -E 's/^manylinux_([0-9]+)_([0-9]+)_.*/\1.\2/')
    [ "$(printf '%s\n%s\n' "$glibc" "$want" | sort -V | tail -n 1)" = "$want" ] || fail "glibc $glibc が要る（タグは $want）"
    echo "$tag: glibc $glibc、NEEDED $(echo $needed)"
    ;;
  *) fail "知らないタグ $tag" ;;
esac
