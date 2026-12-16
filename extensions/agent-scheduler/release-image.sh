#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
version=$(sed "s/-orbit\\.[0-9][0-9]*$//" VERSION)
tag=$*
case "$tag" in
  "$version"-orbit.*) ;;
  *) echo "A distinct $version-orbit.N tag is required." >&2; exit 2;;
esac
number=$(printf '%s' "$tag" | sed 's/.*\.//')
case "$number" in ''|*[!0-9]*) echo "Invalid Orbit tag." >&2; exit 2;; esac
[ "$tag" = "$version-orbit.$number" ] || exit 2
repo=asia-southeast1-docker.pkg.dev/myassistant-440206/docker-repo/librechat-api
base_tag="$repo:$version"
target="$repo:$tag"
branch=$(git branch --show-current)
case "$branch:${ORBIT_BUILD_ONLY:-0}" in
  atlas/bruno-schedule-tools:*|atlas/orbit-per-agent-alpha:1) ;;
  *) echo "This branch may not publish an Orbit release." >&2; exit 2;;
esac
if [ -n "$(git status --porcelain)" ]; then
  echo "Build only from a clean isolated scheduler branch." >&2; exit 2
fi
docker version --format '{{.Server.Version}}' >/dev/null
base_digest=$(gcloud artifacts docker images describe "$base_tag" --format='value(image_summary.digest)' --quiet)
case "$base_digest" in sha256:*) ;; *) echo "Could not verify the published base digest." >&2; exit 3;; esac
context=$(mktemp -d)
err="$context/registry-error"
trap 'rm -rf "$context"' EXIT
trap 'exit 130' HUP INT TERM
if gcloud artifacts docker images describe "$target" --quiet > /dev/null 2>"$err"; then
  echo "The Orbit tag already exists. Choose a new tag; do not overwrite it." >&2; exit 3
elif ! grep -Eqi 'NOT_FOUND|not found|does not exist' "$err"; then
  cat "$err" >&2; exit 3
fi
# Build only committed source, never local mounts or cached frontend output.
git archive HEAD > "$context/source.tar"
mkdir "$context/source"
# Keep the temporary directory private, but preserve readable Git-tracked modes
# in the image even if the build runner uses umask 077.
(umask 022; tar -xf "$context/source.tar" -C "$context/source")
docker build --platform linux/amd64 --target orbit \
  --build-arg "BUILD_COMMIT=$(git rev-parse HEAD)" --build-arg "BUILD_BRANCH=$tag" \
  --label "org.opencontainers.image.revision=$(git rev-parse HEAD)" \
  -f "$context/source/Dockerfile" -t "$target" "$context/source"
docker run --rm --platform linux/amd64 --network none --entrypoint node \
  -w /opt/agent-scheduler "$target" --test
# Contabo runs the API as 1001:1001, not the image default node user.
docker run --rm --platform linux/amd64 --network none --user 1001:1001 --entrypoint sh "$target" \
  -ec "test -r /app/package.json && test -r /app/api/server/index.js && test -r /app/client/dist/index.html && npm pkg get scripts.backend >/dev/null"
docker run --rm --platform linux/amd64 --network none --entrypoint sh "$target" \
  -ec "test -s /app/client/dist/index.html && grep -q agent-scheduler /app/api/server/routes/schedules.js"
if [ "${ORBIT_BUILD_ONLY:-0}" = 1 ]; then
  printf 'Built and tested locally (not pushed): %s\n' "$target"
  exit 0
fi
docker push "$target"
published=$(gcloud artifacts docker images describe "$target" --format='value(image_summary.digest)' --quiet)
current_base=$(gcloud artifacts docker images describe "$base_tag" --format='value(image_summary.digest)' --quiet)
case "$published" in sha256:*) ;; *) echo "Push not verified in Artifact Registry." >&2; exit 4;; esac
[ "$base_digest" = "$current_base" ] || { echo "Base tag changed independently; do not install." >&2; exit 4; }
printf 'Published Orbit image: %s\nPinned image: %s@%s\nUnchanged base digest: %s\n' "$target" "$repo" "$published" "$base_digest"
