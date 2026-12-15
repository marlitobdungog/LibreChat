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
err=$(mktemp)
trap 'rm -f "$err"' EXIT HUP INT TERM
if gcloud artifacts docker images describe "$target" --quiet > /dev/null 2>"$err"; then
  echo "The scheduler tag already exists. Choose a new tag; do not overwrite it." >&2; exit 3
elif ! grep -Eqi 'NOT_FOUND|not found|does not exist' "$err"; then
  cat "$err" >&2; exit 3
fi
docker build --platform linux/amd64 --build-arg "LIBRECHAT_BASE=$repo@$base_digest" \
  --label "org.opencontainers.image.revision=$(git rev-parse HEAD)" \
  -f extensions/agent-scheduler/Dockerfile.scheduler -t "$target" extensions/agent-scheduler
docker run --rm --platform linux/amd64 --network none --entrypoint node "$target" \
  --test /opt/agent-scheduler/scheduler.test.mjs /opt/agent-scheduler/mcp.test.mjs
docker push "$target"
published=$(gcloud artifacts docker images describe "$target" --format='value(image_summary.digest)' --quiet)
current_base=$(gcloud artifacts docker images describe "$base_tag" --format='value(image_summary.digest)' --quiet)
case "$published" in sha256:*) ;; *) echo "Push not verified in Artifact Registry." >&2; exit 4;; esac
[ "$base_digest" = "$current_base" ] || { echo "Base tag changed independently; do not install." >&2; exit 4; }
printf 'Published scheduler image: %s\nPinned image: %s@%s\nUnchanged base digest: %s\n' "$target" "$repo" "$published" "$base_digest"
