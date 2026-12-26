#!/bin/sh
# Installs what builds the game, on Linux (x86-64, arm64) and macOS (Apple silicon): Blood, and the
# Clang and wasm-ld it needs. Everything goes in one folder under ~/.cache, shared by every checkout,
# and nothing needs root. Run it again after changing a version; it only fetches what is missing.
set -eu

here=$(cd "$(dirname "$0")" && pwd)
# The Blood version is the one in the workspace file. A new one needs new checksums below.
blood=$(sed -n 's/^ *toolchain: "\(.*\)"/\1/p' "$here/../src/workspace.blood")
llvm=23.1.7
micromamba=2.10.0-1

case "$(uname -sm)" in
  "Linux x86_64")
    blood_host=linux-x86_64
    blood_sum=22bc7b4896607dfc0d69dab91db54416b94367b81646e77d12054f682866ec9a
    mamba_host=linux-64
    mamba_sum=73ffc9f5294c552c6abf3c647a014e3076a19e6dccd01286302e923a1cba9d1d
    ;;
  "Linux aarch64")
    blood_host=linux-arm64
    blood_sum=d91624e00ac7560d213b17b6e0e44bd147710971a15a4fbd6985bf6efb506d7e
    mamba_host=linux-aarch64
    mamba_sum=5f052d6b83c48b49cadd4a1819600835e8d9d33052879a9b68c9880de90e4b07
    ;;
  "Darwin arm64")
    blood_host=macos-arm64
    blood_sum=f211878a859e2c230a952092a10b07979783afc18d68ab321f4ea927c3e34355
    mamba_host=osx-arm64
    mamba_sum=488515013ecdeb3756bb81439a58d612866abecd0b3f3bbbc69de5e31a04efff
    ;;
  *)
    echo "Blood has no release for $(uname -sm)." >&2
    exit 1
    ;;
esac

# scripts/toolchain.mjs works out the same folder.
root=${VVD_TOOLCHAIN:-${XDG_CACHE_HOME:-$HOME/.cache}/violent-vinyl-ducks}/blood-$blood-llvm-$llvm

# Blood keeps the packages we depend on in its own cache, and does not fetch them by itself.
packages() {
  (cd "$here/../src" && "$root/blood/blood" pkg fetch)
}

if [ -e "$root/ready" ]; then
  echo "Already installed in $root"
  packages
  exit
fi

mkdir -p "$(dirname "$root")"
if ! mkdir "$root.lock" 2>/dev/null; then
  echo "Another setup is running. If not, delete $root.lock and try again." >&2
  exit 1
fi
work=$(mktemp -d)
trap 'rm -rf "$work" "$root.lock"' EXIT
rm -rf "$root"
mkdir -p "$root/blood"

fetch() {
  echo "Downloading $1"
  curl -fsSL --retry 3 -o "$2" "$1"
  if command -v sha256sum >/dev/null; then
    actual=$(sha256sum "$2")
  else
    actual=$(shasum -a 256 "$2")
  fi
  if [ "${actual%% *}" != "$3" ]; then
    echo "The checksum of $1 is ${actual%% *}, not $3." >&2
    exit 1
  fi
}

fetch "https://github.com/anomalyco/blood/releases/download/v$blood/blood-$blood-$blood_host.tar.gz" "$work/blood.tar.gz" "$blood_sum"
tar -xzf "$work/blood.tar.gz" -C "$root/blood"

# Package managers disagree about LLVM versions and need root, so take one build for every system.
fetch "https://github.com/mamba-org/micromamba-releases/releases/download/$micromamba/micromamba-$mamba_host" "$work/micromamba" "$mamba_sum"
chmod +x "$work/micromamba"
MAMBA_ROOT_PREFIX=$work/mamba "$work/micromamba" create -y -q -p "$root/llvm" \
  -c conda-forge --override-channels "clang=$llvm" "lld=$llvm"

# These linker scripts name their libraries by absolute path, which Blood's linker looks for on the
# real system instead of beside the script.
for script in "$root"/llvm/*/sysroot/usr/lib64/libc.so "$root"/llvm/*/sysroot/usr/lib64/libm.so; do
  if [ -e "$script" ]; then
    sed -E 's#(/usr)?/lib64/##g' "$script" >"$work/script"
    cat "$work/script" >"$script"
  fi
done

packages
touch "$root/ready"
echo "Installed in $root"
