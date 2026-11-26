.PHONY: release

release:
	./docker-push.sh
	appctl app release --path .
