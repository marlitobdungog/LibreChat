.PHONY: release release-packaging

release:
	./docker-push.sh
	appctl app release --path .

release-packaging:
	appctl app release --path .
