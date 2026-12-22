#!/bin/bash
# Run on the existing Brain server only. No backup timers, game services or keys are modified.
set -euo pipefail
umask 077
[[ $EUID == 0 && $(hostname -s) == vmi3206393 ]]
exec 9>/run/swarmsy-lumina-install.lock
flock -n 9
work=$(mktemp -d /root/swarmsy-lumina.XXXXXXXX)
echo "Staging: $work"
trap 'rm -rf -- "$work"' EXIT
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
  fetch SWARMSY-Ai c4ee083cdf4b2c6a10e7be4c2455ebe4072cda49 "swarmsy/$name" "$hash" "code/swarmsy/$name"
  node --check "code/swarmsy/$name"
done <<'MODULES'
lumina.mjs 85e1f454deedc9d9652dd1b798e8dd552ccc51b6
reference.mjs 8f908aca0157c8d44a84b11eed527131fd7a71aa
level-kit.mjs fe0c3dcb277ed29d266e66434d9e7b68f9d793cf
pack-level.mjs a8216ed44a477d24c1e71a0684f16110c5df10b8
MODULES
# Pin main once. Fetch only the complete TESTINGONE subtree as data.
python3 -IB - <<'PY'
import json,re,subprocess,hashlib
from pathlib import Path
def api(endpoint,raw=False):
    cmd=['sudo','-H','-u','god','gh','api','repos/Crypto-Moonboys/HODL-BOT-WARS/'+endpoint]
    if raw: cmd+=['-H','Accept: application/vnd.github.raw+json']
    data=subprocess.check_output(cmd,cwd='/',timeout=60)
    return data if raw else json.loads(data)
def oid(value):
    if not re.fullmatch('[0-9a-f]{40}',value): raise ValueError('Bad revision')
    return value
source=oid(api('branches/main')['commit']['sha'])
tree=api('git/trees/'+source)
if tree['truncated']: raise ValueError('Incomplete root')
folder,=[oid(f['sha']) for f in tree['tree'] if f['path']=='testingone' and f['type']=='tree']
game=api('git/trees/'+folder+'?recursive=1')
if game['truncated']: raise ValueError('Incomplete game')
files={}
for f in game['tree']:
    if f['type']=='tree': continue
    name=f['path']
    if (f['type']!='blob' or f['mode'] not in ('100644','100755') or
        not all(re.fullmatch('[a-zA-Z0-9_][a-zA-Z0-9_.-]*',part) for part in name.split('/'))):
        raise ValueError('Unsupported game entry')
    sha=oid(f['sha'])
    b=api('git/blobs/'+sha,True)
    if hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()!=sha:
        raise ValueError('Git blob mismatch: '+name)
    dest=Path('code/testingone')/name
    dest.parent.mkdir(parents=True,exist_ok=True)
    dest.write_bytes(b)
    files[name]=sha
Path('code/level-one.json').write_text(json.dumps(dict(source=source,files=files),sort_keys=True))
print('Verified Level 1',source,len(files),'files')
PY
revision=$(python3 -IB -c 'import json;print(json.load(open("code/level-one.json"))["source"])')
dir="/opt/swarmsy-lumina-85e1f454-$revision"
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
as_city python3 -IB - "$state" "$revision" <<'PY'
import sys,json,hashlib
from pathlib import Path
project='testingone-v3-'+sys.argv[2]
d=Path(sys.argv[1])/'drafts'/'graffpunks'/project
r=json.loads((d/'done.json').read_text())['receipt']
if r['leader']!='Eddie Stax' or r['levels']!=[2,3] or r['source']!=sys.argv[2]:
    raise ValueError('Unexpected Eddie receipt')
for n in (2,3):
    level=json.loads((d/f'level-{n}'/'level.json').read_text())
    data=(d/f'TESTINGONE-Level-{n}.html').read_bytes()
    if level['source']!=sys.argv[2] or level['bits']!=1 or level['ranked'] or b'import "draft/game.js"' not in data:
        raise ValueError('Incomplete offline draft')
    print(level['name'],hashlib.sha256(data).hexdigest(),(d/f'design-{n}.json').read_text().strip())
print('LUMINA V3 COMPLETE',d)
PY
