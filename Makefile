.PHONY: release

release:
	./docker-push.sh
	appctl app release --path .

release-packaging:
	appctl app release --path .
