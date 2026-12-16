.PHONY: release release-packaging

ifeq ($(strip $(ORBIT_IMAGE_TAG)),)
release:
	./docker-push.sh
	appctl app release --path .
else
release:
	sh extensions/agent-scheduler/release-image.sh "$(ORBIT_IMAGE_TAG)"
endif

release-packaging:
	appctl app release --path .
