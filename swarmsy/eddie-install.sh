#!/bin/bash
# Run on the existing Brain server only. No backup timers, game services or keys are modified.
set -euo pipefail
umask 077
[[ $EUID == 0 && $(hostname -s) == vmi3206393 ]]
exec 9>/run/swarmsy-eddie-install.lock
flock -n 9
work=$(mktemp -d /root/swarmsy-pilot.XXXXXXXX)
echo "Staging and endpoint rollback: $work"
cd "$work"
fetch() {
  local repo=$1 commit=$2 file=$3 expected=$4 dest=$5
  sudo -H -u god gh api "repos/Crypto-Moonboys/$repo/contents/$file?ref=$commit" --jq .content | base64 -d > "$dest"
  [[ $(git hash-object --no-filters "$dest") == "$expected" ]] || { echo "Source mismatch $file"; exit 1; }
}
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
# Stage all nine identities and the matching release without starting additional AI workers.
mkdir -p waterfront/{scripts,js,workers/moonboys-api/shared}
while read -r name hash; do
  fetch Crypto-Moonboys.github.io 65957d66b4430210d05c326edee7612c9ad464d2 "$name" "$hash" "waterfront/$name"
done <<'PLANNER'
scripts/restore-waterfront-planner.sh 71833e079ea468b06619900ec2311c88114f8a11
scripts/waterfront-npc-benchmark.mjs 343c671cb2e9b410958794f4cefa185b2d259e69
scripts/waterfront-npc-brain.mjs 2c8bf5a3360700c75b546d90486c78023a4e43c6
js/waterfront-faction-identities.mjs 31e2aa6d5076aadab8cea0068bb20e45bd690674
workers/moonboys-api/shared/read-bounded-json.mjs 223ef67d14bee81bf7b00776b9884f097c6ebfe0
PLANNER
node --input-type=module -e 'import {LEADERS} from "./waterfront/js/waterfront-faction-identities.mjs";if(Object.keys(LEADERS).length!==9||LEADERS.graffpunks.character!=="Eddie Stax")process.exit(1);console.log("Nine identities staged. Existing planner configuration unchanged.")'
mkdir -p code/testingone
fetch SWARMSY-Ai bdde3a139cb64de0bbcc888f332433e4caf3450c swarmsy/eddie_levels.py 6e34237b94bd1a725ef712cb90adf6c43658af8b code/eddie_levels.py
while read -r name hash; do
  fetch HODL-BOT-WARS d0f3e3ed01d58cf4a79d24549f8497500c6517a6 "testingone/$name" "$hash" "code/testingone/$name"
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
dir=$(mktemp -d /opt/swarmsy-eddie.XXXXXXXX)
cp -r code/. "$dir/"
chmod -R a+rX "$dir"
echo "Job code $dir"
echo "Starting one isolated Eddie Stax build job"
systemd-run --unit=swarmsy-eddie --collect --wait --pipe --quiet -p DynamicUser=yes -p StateDirectory=swarmsy-eddie -p StateDirectoryMode=0700 -p ProtectSystem=strict -p ProtectHome=yes -p PrivateTmp=yes -p NoNewPrivileges=yes -p 'CapabilityBoundingSet=' -p 'InaccessiblePaths=-/var/backups -/srv -/mnt -/media -/run/docker.sock -/etc/doctor -/etc/hbw-brain -/etc/hbw-doctor' -p IPAddressDeny=any -p IPAddressAllow=localhost -p MemoryMax=128M -p CPUQuota=25% -p RuntimeMaxSec=300 /usr/bin/python3 -IB "$dir/eddie_levels.py"
systemctl is-active moonboys-waterfront-brain.service doctor-website.service brain-support.timer moonboys-main-watch.timer hbw-courier.timer
echo "Eddie pilot finished. Drafts only."

