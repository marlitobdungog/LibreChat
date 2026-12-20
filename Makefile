.PHONY: release release-packaging check-docker-context

VERSION := $(strip $(shell cat VERSION))
ORBIT_TAG := $(or $(strip $(ORBIT_IMAGE_TAG)),$(if $(findstring -orbit.,$(VERSION)),$(VERSION)))
DOCKER_CONTEXT ?= pc-server
export DOCKER_CONTEXT

ifneq ($(strip $(SCHEDULER_IMAGE_TAG)),)
$(error Use ORBIT_IMAGE_TAG instead of SCHEDULER_IMAGE_TAG)
endif

ifeq ($(ORBIT_TAG),)
release: check-docker-context
	./docker-push.sh
	appctl app release --path .
else
release: check-docker-context
	@test "$(ORBIT_TAG)" = "$(VERSION)" || { echo "Update VERSION and packaging/release.json together first." >&2; exit 2; }
	sh extensions/agent-scheduler/release-image.sh "$(ORBIT_TAG)"
	@if [ "$${ORBIT_BUILD_ONLY:-0}" != 1 ]; then appctl app release --path . --version "$(VERSION)"; fi
endif

release-packaging: check-docker-context
	appctl app release --path .

check-docker-context:
	@docker context inspect "$(DOCKER_CONTEXT)" >/dev/null 2>&1 || { echo "Docker context '$(DOCKER_CONTEXT)' is not available. Create it with 'docker context create pc-server --docker host=ssh://zyke@100.109.80.99'." >&2; exit 2; }
	@docker version --format '{{.Server.Version}}' >/dev/null || { echo "Docker context '$(DOCKER_CONTEXT)' cannot reach the Ubuntu Docker daemon." >&2; exit 2; }
	@echo "Using Docker context: $(DOCKER_CONTEXT)"
