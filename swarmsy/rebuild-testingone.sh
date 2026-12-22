#!/bin/bash
# Run on the existing Brain server only. No backup timers, game services or keys are modified.
set -euo pipefail
umask 077
[[ $EUID == 0 && $(hostname -s) == vmi3206393 ]]
exec 9>/run/swarmsy-lumina-install.lock
flock -n 9
work=$(mktemp -d /root/swarmsy-lumina.XXXXXXXX)
echo "Staging: $work"
cd "$work"
fetch() {
  local repo=$1 commit=$2 file=$3 expected=$4 dest=$5
  (cd /; sudo -H -u god gh api "repos/Crypto-Moonboys/$repo/contents/$file?ref=$commit" --jq .content) | base64 -d > "$dest"
  [[ $(git hash-object --no-filters "$dest") == "$expected" ]] || { echo "Source mismatch $file"; exit 1; }
}
home=$(getent passwd mooncity | cut -d: -f6)
[[ $home == /home/mooncity ]]
runner="$home/.local/share/block-topia-art/build-queue.cjs"
state="$home/.local/state/block-topia-build"
after=dd8fec2810e1cc71ab1db1d10e5394774a44d7c6
as_city() (cd /; runuser -u mooncity -- "$@")
installed=$(as_city git hash-object --no-filters "$runner")
if [[ $installed != "$after" ]]; then
  echo "Existing Lumina runner must be upgraded through SWARMSY #38 first."
  exit 1
fi
mkdir -p code/{js,scripts,swarmsy,testingone}
fetch Crypto-Moonboys.github.io 65957d66b4430210d05c326edee7612c9ad464d2 js/waterfront-faction-identities.mjs 31e2aa6d5076aadab8cea0068bb20e45bd690674 code/js/waterfront-faction-identities.mjs
while read -r name hash; do
  fetch SWARMSY-Ai 8df3bc10bfd2eceb7fe873e58cc05f34cd38e5c5 "swarmsy/$name" "$hash" "code/swarmsy/$name"
  node --check "code/swarmsy/$name"
done <<'MODULES'
lumina.mjs 3bb79bf68921a343ad0115e82774137b9fe06aa9
level-kit.mjs fe0c3dcb277ed29d266e66434d9e7b68f9d793cf
pack-level.mjs a8216ed44a477d24c1e71a0684f16110c5df10b8
MODULES
while read -r name asset_hash; do
  fetch HODL-BOT-WARS 2105a6e87b0588d3844f78879897588646281fb1 "testingone/$name" "$asset_hash" "code/testingone/$name"
done <<'FILES'
art.js 867a463b12b3907c53630e943880a0e9c0680e82
engine.js 75d92f0069b65f4fd08112fe09f4a554fa3f044f
evolution.js 303c98ab7db8ed3a31e318cb4e22741faf8a0b4d
fleet.webp 7324caea16111c8d8cf56291fe80865cf2e63f78
game.js 542afaec6fb999a67373ac8e039c1d27a32d63b0
hound.webp d78731630c3891106d820984069a26c71be5f431
impact.js 42683f1bd0a61150c8044862068c67a24b4babf2
index.html 12a1beb9133b3c9d2f1774eea0ae633cf5c6a61c
launcher.webp 6c304fc544574ed7611a418d2b594830a81a5d45
mono.js ebde8b05eede3ae645433011d594670d1cc98182
moonlight.webp 62c2a8eee520b064fe458b9b46fb03b2d7d62473
pilot.webp 5d89a2c2366029422a1242cc2a269e2adbb96f86
pixel.woff 2307717bea7ec84c32dd4b25b06d7ec9f6a27ad9
skyline.webp 1633f43a2f9d9235e1c7cdc434c5162d7c09155b
style.css 978e220f3f7aeb7c2de44ed888ddc81f76f1a4bc
world.js 707ab29718e64355aedc7e961f3445ae4e7f995f
wtf.js 4da2bc13b852a1a6d43f6a48d6591999997567d8
FILES
dir=/opt/swarmsy-lumina-8df3bc10
if [[ ! -e $dir ]]; then
  tmp=$(mktemp -d /opt/.lumina.XXXXXXXX)
  cp -r code/. "$tmp/"
  chmod -R a+rX "$tmp"
  ln -s "$runner" "$tmp/scripts/block-topia-build-queue.cjs"
  mv -T "$tmp" "$dir"
fi
[[ $(readlink "$dir/scripts/block-topia-build-queue.cjs") == "$runner" ]]
diff -qr code "$dir" --exclude=scripts
cd /
echo "Running Eddie via Lumina. Original drafts preserved."
systemd-run --unit=swarmsy-lumina-draft --uid=mooncity --collect --wait --pipe --quiet \
  -p ProtectSystem=strict -p ProtectHome=read-only -p "ReadWritePaths=$state" \
  -p NoNewPrivileges=yes -p PrivateTmp=yes -p PrivateDevices=yes -p 'CapabilityBoundingSet=' \
  -p "InaccessiblePaths=-$home/.ssh -$home/.config -$home/.local/share/block-topia-art/credentials.env -/var/backups -/srv -/mnt -/media -/run/docker.sock -/etc/doctor -/etc/hbw-brain -/etc/hbw-doctor" \
  -p IPAddressDeny=any -p IPAddressAllow=localhost -p MemoryMax=256M -p CPUQuota=25% -p RuntimeMaxSec=460 \
  /usr/bin/env -i HOME="$home" PATH=/usr/bin:/bin BLOCK_TOPIA_OLLAMA_MODEL=qwen3:4b-instruct /usr/bin/node "$dir/swarmsy/lumina.mjs"
systemctl is-active moonboys-waterfront-brain.service doctor-website.service brain-support.timer moonboys-main-watch.timer hbw-courier.timer
echo "LUMINA V2 COMPLETE"
