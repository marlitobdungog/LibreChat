.PHONY: release release-packaging

VERSION := $(strip $(shell cat VERSION))
ORBIT_TAG := $(or $(strip $(ORBIT_IMAGE_TAG)),$(if $(findstring -orbit.,$(VERSION)),$(VERSION)))

ifneq ($(strip $(SCHEDULER_IMAGE_TAG)),)
$(error Use ORBIT_IMAGE_TAG instead of SCHEDULER_IMAGE_TAG)
endif

ifeq ($(ORBIT_TAG),)
release:
	./docker-push.sh
	appctl app release --path .
else
release:
	@test "$(ORBIT_TAG)" = "$(VERSION)" || { echo "Update VERSION and packaging/release.json together first." >&2; exit 2; }
	sh extensions/agent-scheduler/release-image.sh "$(ORBIT_TAG)"
	@if [ "$${ORBIT_BUILD_ONLY:-0}" != 1 ]; then appctl app release --path . --version "$(VERSION)"; fi
endif

release-packaging:
	appctl app release --path .
