#!/bin/sh
set -eu

PROJECT="myassistant-440206"
REGION="asia-southeast1"
REPOSITORY="docker-repo"
APP_NAME="librechat"
SERVICE="api"

SCRIPT_DIR="$(CDPATH= cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR"

VERSION="$(cat VERSION)"
IMAGE="${REGION}-docker.pkg.dev/${PROJECT}/${REPOSITORY}/${APP_NAME}-${SERVICE}:${VERSION}"

if ! gcloud auth print-identity-token >/dev/null 2>&1; then
  gcloud auth login
fi

gcloud auth configure-docker "${REGION}-docker.pkg.dev"

echo "Building LibreChat from source for linux/amd64..."
docker build --platform linux/amd64 -f Dockerfile -t "$IMAGE" .

echo "Pushing $IMAGE..."
docker push "$IMAGE"
