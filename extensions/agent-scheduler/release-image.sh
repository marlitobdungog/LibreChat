#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
version=$(cat VERSION)
tag=$*
case "$tag" in
  "$version"-scheduler.*) ;;
  *) echo "A distinct $version-scheduler.N tag is required." >&2; exit 2;;
esac
number=$(printf '%s' "$tag" | sed 's/.*\.//')
case "$number" in ''|*[!0-9]*) echo "Invalid scheduler tag." >&2; exit 2;; esac
[ "$tag" = "$version-scheduler.$number" ] || exit 2
repo=asia-southeast1-docker.pkg.dev/myassistant-440206/docker-repo/librechat-api
base_tag="$repo:$version"
target="$repo:$tag"
if [ "$(git branch --show-current)" != atlas/bruno-schedule-tools ] || [ -n "$(git status --porcelain)" ]; then
  echo "Publish only from the clean isolated scheduler branch." >&2; exit 2
fi
docker version --format '{{.Server.Version}}' >/dev/null
base_digest=$(gcloud artifacts docker images describe "$base_tag" --format='value(image_summary.digest)' --quiet)
case "$base_digest" in sha256:*) ;; *) echo "Could not verify the published base digest." >&2; exit 3;; esac
context=$(mktemp -d)
err="$context/registry-error"
trap 'rm -rf "$context"' EXIT
trap 'exit 130' HUP INT TERM
if gcloud artifacts docker images describe "$target" --quiet > /dev/null 2>"$err"; then
  echo "The scheduler tag already exists. Choose a new tag; do not overwrite it." >&2; exit 3
elif ! grep -Eqi 'NOT_FOUND|not found|does not exist' "$err"; then
  cat "$err" >&2; exit 3
fi
# Build only committed source, never local mounts or cached frontend output.
git archive HEAD > "$context/source.tar"
mkdir "$context/source"
tar -xf "$context/source.tar" -C "$context/source"
docker build --platform linux/amd64 --target agent-scheduler \
  --build-arg "BUILD_COMMIT=$(git rev-parse HEAD)" --build-arg "BUILD_BRANCH=$tag" \
  --label "org.opencontainers.image.revision=$(git rev-parse HEAD)" \
  -f "$context/source/Dockerfile" -t "$target" "$context/source"
docker run --rm --platform linux/amd64 --network none --entrypoint node \
  -w /opt/agent-scheduler "$target" --test
docker run --rm --platform linux/amd64 --network none --entrypoint sh "$target" \
  -ec "test -s /app/client/dist/index.html && grep -q agent-scheduler /app/api/server/routes/schedules.js"
if [ "${SCHEDULER_BUILD_ONLY:-0}" = 1 ]; then
  printf 'Built and tested locally (not pushed): %s\n' "$target"
  exit 0
fi
docker push "$target"
published=$(gcloud artifacts docker images describe "$target" --format='value(image_summary.digest)' --quiet)
current_base=$(gcloud artifacts docker images describe "$base_tag" --format='value(image_summary.digest)' --quiet)
case "$published" in sha256:*) ;; *) echo "Push not verified in Artifact Registry." >&2; exit 4;; esac
[ "$base_digest" = "$current_base" ] || { echo "Base tag changed independently; do not install." >&2; exit 4; }
printf 'Published scheduler image: %s\nPinned image: %s@%s\nUnchanged base digest: %s\n' "$target" "$repo" "$published" "$base_digest"
