#!/bin/bash
# Deliberately only updates Pali's isolated test container. The main container is never touched.
set -Eeuo pipefail
[[ $# == 4 ]] || { echo 'Usage: update-rolling-test.sh ENGINE_SHA AGENTS_SHA CALLS_VERSION CALLS_SHA256' >&2; exit 2; }
engine=$1 agents=$2 version=$3 checksum=$4
[[ $engine =~ ^[0-9a-f]{40}$ && $agents =~ ^[0-9a-f]{40}$ && $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && $checksum =~ ^[0-9a-f]{64}$ ]] || exit 2
base=/mnt/user/ai-models/marinara-iki-test
container=marinara-iki-test
[[ -d $base/source && ! -L $base/source && -d $base/data && ! -L $base/data && -s $base/data/capability-packages/installed.json ]] || { echo 'Test source/data not found; stopping without changes.' >&2; exit 1; }
[[ $(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/work"}}{{.Source}}{{end}}{{end}}' "$container") == "$base" ]] || { echo 'Container mount does not match the test instance.' >&2; exit 1; }
[[ $(docker inspect -f '{{.Config.WorkingDir}}' "$container") == /work/source ]] || { echo 'Unexpected test working directory.' >&2; exit 1; }
[[ $(docker inspect -f '{{.State.Running}}' "$container") == true ]] || { echo 'Start the existing test instance before updating.' >&2; exit 1; }
release=$(mktemp -d "$base/.rolling-$(date -u +%Y%m%d-%H%M%S)-XXXXXX")
candidate=$release/source
backup=$release/backup
mkdir "$backup"
stopped=0; source_swapped=0; data_dirty=0; snapshot_ready=0; success=0
rollback() {
  rc=$?
  trap - EXIT
  if [[ $success == 1 || $stopped == 0 ]]; then exit "$rc"; fi
  echo "Update didn't finish; restoring the test instance from $backup" >&2
  set +e
  docker stop -t 30 "$container" >/dev/null 2>&1
  if [[ $(docker inspect -f '{{.State.Running}}' "$container" 2>/dev/null) != false ]]; then echo 'Could not confirm the test container stopped; no rollback attempted.' >&2; exit 1; fi
  restored=1
  if [[ -d $backup/source ]]; then
    if [[ -e $base/source ]]; then mv -- "$base/source" "$release/failed-source" || restored=0; fi
    if [[ $restored == 1 ]]; then mv -- "$backup/source" "$base/source" || restored=0; fi
  fi
  if [[ $data_dirty == 1 && $snapshot_ready == 1 ]]; then
    mv -- "$base/data" "$release/failed-data" || restored=0
    if [[ ! -e $base/data ]]; then mv -- "$backup/data" "$base/data" || restored=0; fi
  fi
  if [[ $restored == 1 ]]; then docker start "$container" >/dev/null || restored=0; fi
  if [[ $restored != 1 ]]; then echo "Rollback needs manual attention; preserved files under $release" >&2; else echo 'Previous test instance restored.' >&2; fi
  exit 1
}
trap rollback EXIT
trap 'exit 130' INT TERM
printf 'Building candidate %s; current test stays up.\n' "$engine"
git clone --depth 1 --single-branch --branch personal/rolling https://github.com/palinalif/Marinara-Engine.git "$candidate"
[[ $(git -C "$candidate" rev-parse HEAD) == "$engine" ]] || { echo 'Rolling branch changed; get the newer verified update command.' >&2; exit 1; }
curl -fL --retry 2 "https://raw.githubusercontent.com/palinalif/Marinara-Agents/$agents/artifacts/conversation-calls-$version.zip" -o "$release/calls.zip"
curl -fL --retry 2 "https://raw.githubusercontent.com/palinalif/Marinara-Agents/$agents/tools/install-personal-calls.cjs" -o "$release/install.cjs"
printf '%s  %s\n' "$checksum" "$release/calls.zip" | sha256sum -c -
docker run --rm --mount "type=bind,source=$candidate,target=/app" --workdir /app -e NODE_OPTIONS=--max-old-space-size=6144 -e BUILD_COMMIT="$engine" -e BUILD_BRANCH=personal/rolling node:24-trixie sh -lc 'corepack enable && corepack install && pnpm install --frozen-lockfile --prod=false && NODE_ENV=production pnpm build'
[[ -s $candidate/packages/server/dist/index.js && -s $candidate/packages/client/dist/index.html ]] || exit 1
printf 'Candidate built. Taking an offline snapshot of test data (including existing messages and media).\n'
stopped=1
docker stop -t 30 "$container" >/dev/null
cp -a --reflink=auto "$base/data" "$backup/data"
[[ -s $backup/data/capability-packages/installed.json ]] || exit 1
snapshot_ready=1; data_dirty=1
docker run --rm --mount "type=bind,source=$base/data,target=/work/data" --mount "type=bind,source=$candidate,target=/app,readonly" --mount "type=bind,source=$release,target=/release,readonly" --workdir /app node:24-trixie node /release/install.cjs /work/data /release/calls.zip "$version" "$checksum"
mv -- "$base/source" "$backup/source"
mv -- "$candidate" "$base/source"
source_swapped=1
docker start "$container" >/dev/null
for ((i=0; i<90; i++)); do
  if docker exec -e EXPECT_CALLS_VERSION="$version" "$container" node -e 'fetch("http://127.0.0.1:7860/api/health").then(async r=>{const b=await r.json();const c=b.capabilityPackages?.packages?.find(x=>x.id==="conversation-calls"); if(!r.ok||b.status!=="ok"||!c||c.version!==process.env.EXPECT_CALLS_VERSION||!c.ready)process.exit(1); console.log("Engine is healthy; Calls",c.version,"ready")}).catch(()=>process.exit(1))' 2>/dev/null; then
    success=1
    echo "Updated isolated test instance on port 7861. Previous source and pre-migration data snapshot: $backup"
    exit 0
  fi
  sleep 2
done
echo 'Test failed to become healthy or Calls package not ready; rolling back.' >&2
exit 1
