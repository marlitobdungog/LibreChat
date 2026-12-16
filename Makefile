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
	sh extensions/agent-scheduler/release-image.sh "$(ORBIT_TAG)"
endif

release-packaging:
	appctl app release --path .
