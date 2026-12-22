#!/bin/bash
# Run on the existing Brain server only. No backup timers, game services or keys are modified.
set -euo pipefail
umask 077
[[ $EUID == 0 && $(hostname -s) == vmi3206393 ]]
exec 9>/run/swarmsy-lumina-install.lock
flock -n 9
work=$(mktemp -d /root/swarmsy-lumina.XXXXXXXX)
echo "Staging and endpoint rollback: $work"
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
legacy=8a8d98486d2576bd751e080c6b366ab1038c1c2a # dba9a7b, before pause-by-default
before=21de0a4d64b43e7d35b4bd6b7c475ee3aa3e5740
after=dd8fec2810e1cc71ab1db1d10e5394774a44d7c6
as_city() (cd /; runuser -u mooncity -- "$@")
installed=$(as_city git hash-object --no-filters "$runner")
if [[ $installed != "$legacy" && $installed != "$before" && $installed != "$after" ]]; then
  echo "Lumina version differs: $installed. Stopped without replacement."
  exit 1
fi
if systemctl is-active --quiet swarmsy-eddie.service || test -e /var/lib/swarmsy-eddie; then
  echo "Previous pilot detected. Check its drafts before continuing."
  exit 1
fi
as_city mkdir -p "$state"
mkdir -p code/{js,scripts,swarmsy,testingone}
fetch Crypto-Moonboys.github.io 9633a6700b86a0b16d40900c8b9495602e18698d scripts/block-topia-build-queue.cjs "$after" queue.cjs
fetch Crypto-Moonboys.github.io 65957d66b4430210d05c326edee7612c9ad464d2 js/waterfront-faction-identities.mjs 31e2aa6d5076aadab8cea0068bb20e45bd690674 code/js/waterfront-faction-identities.mjs
fetch SWARMSY-Ai bb47cdc65c5365a240ff7c934d8fd8fcc6b51c2d swarmsy/lumina.mjs 5ed63df7fa1ed1fb62887c51afa0e9c2a19c77d9 code/swarmsy/lumina.mjs
while read -r name asset_hash; do
  fetch HODL-BOT-WARS d0f3e3ed01d58cf4a79d24549f8497500c6517a6 "testingone/$name" "$asset_hash" "code/testingone/$name"
done <<'FILES'
art.js ae2e920af6cd3b667473848395e7560e9612a1bf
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
style.css ea715f38e1b429b66cb767921007c6d4199722aa
world.js 707ab29718e64355aedc7e961f3445ae4e7f995f
wtf.js bd3065157c62959c5762d93ce8f023b0818f7e77
FILES
node --check queue.cjs
node --check code/swarmsy/lumina.mjs
dir=/opt/swarmsy-lumina-bb47cdc6
if [[ ! -e $dir ]]; then
  tmp=$(mktemp -d /opt/.lumina.XXXXXXXX)
  cp -r code/. "$tmp/"
  chmod -R a+rX "$tmp"
  ln -s "$runner" "$tmp/scripts/block-topia-build-queue.cjs"
  mv -T "$tmp" "$dir"
fi
[[ $(readlink "$dir/scripts/block-topia-build-queue.cjs") == "$runner" ]]
diff -qr code "$dir" --exclude=scripts
app=swarmsy-faction
ep=/app/server/endpoints/sparkyWeb.js
[[ $(docker inspect -f '{{.Image}}' "$app") == sha256:9806cf3b24debff18dc3f2211f40cd87fd93726062ee6c53942d6db8f2f5b81b ]]
docker cp "$app:$ep" previous.js
old=$(git hash-object previous.js)
retired=af1624dceb51b6d4e26cabc30130b86425d1e9bd
[[ $old == 714902541b9c38f11a74fcd682b630936c67b8d6 || $old == "$retired" ]]
fetch SWARMSY-Ai 3653acab5ce6898e2d0abacc561521d9a422dcce server/endpoints/sparkyWeb.js "$retired" retired.js
node --check retired.js
chmod 644 retired.js
# Only replace the registered endpoint. Retain the original and restore on failed startup.
probe() {
  docker exec "$app" node -e 'fetch("http://127.0.0.1:"+(process.env.SERVER_PORT||3001)+"/api/sparky-web/chat",{method:"POST",headers:{"content-type":"application/json"},body:"{}",signal:AbortSignal.timeout(3000)}).then(async r=>{if(r.status!==410||(await r.json()).error!=="web_chat_retired")process.exit(1)}).catch(()=>process.exit(1))'
}
if [[ $old != "$retired" ]]; then
  rollback() { docker cp previous.js "$app:$ep" && docker restart "$app" >/dev/null; echo "Check restored endpoint $work"; }
  trap rollback EXIT
  docker cp retired.js "$app:$ep"
  docker restart "$app" >/dev/null
  for i in {1..45}; do
    if probe && [[ $(docker inspect -f '{{.State.Health.Status}}' "$app") == healthy ]]; then break; fi
    sleep 2
  done
  probe
  [[ $(docker inspect -f '{{.State.Health.Status}}' "$app") == healthy ]]
  trap - EXIT
else
  probe
fi
echo "SPARKY public chat returns 410"
# Upgrade the installed runner in place as its owner. Do not start its normal timer.
cd /
if [[ $installed != "$after" ]]; then
  as_city cat "$runner" > "$work/original-queue.cjs"
  test "$(git hash-object "$work/original-queue.cjs")" = "$installed"
  as_city flock -n "$state/queue.lock" bash -ceu '
    test "$(git hash-object --no-filters "$1")" = "$2"
    t=$(mktemp "$1.XXXXXXXX")
    cat > "$t"
    test "$(git hash-object --no-filters "$t")" = "$3"
    mv -T "$t" "$1"
  ' _ "$runner" "$installed" "$after" < "$work/queue.cjs"
fi
test "$(as_city git hash-object --no-filters "$runner")" = "$after"
echo "Lumina installed. Running Eddie once via the existing queue."
systemd-run --unit=swarmsy-lumina-draft --uid=mooncity --collect --wait --pipe --quiet \
  -p ProtectSystem=strict -p ProtectHome=read-only -p "ReadWritePaths=$state" \
  -p NoNewPrivileges=yes -p PrivateTmp=yes -p PrivateDevices=yes -p 'CapabilityBoundingSet=' \
  -p "InaccessiblePaths=-$home/.ssh -$home/.config -$home/.local/share/block-topia-art/credentials.env -/var/backups -/srv -/mnt -/media -/run/docker.sock -/etc/doctor -/etc/hbw-brain -/etc/hbw-doctor" \
  -p IPAddressDeny=any -p IPAddressAllow=localhost -p MemoryMax=256M -p CPUQuota=25% -p RuntimeMaxSec=320 \
  /usr/bin/env -i HOME="$home" PATH=/usr/bin:/bin BLOCK_TOPIA_OLLAMA_MODEL=qwen3:4b-instruct /usr/bin/node "$dir/swarmsy/lumina.mjs"
systemctl is-active moonboys-waterfront-brain.service doctor-website.service brain-support.timer moonboys-main-watch.timer hbw-courier.timer
echo "LUMINA EDDIE DRAFT RUN COMPLETE"
