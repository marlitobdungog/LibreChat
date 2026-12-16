# Scheduler variant release
Run `make release SCHEDULER_IMAGE_TAG=v0.8.12-scheduler.2` from the clean isolated branch. The script pins the published LibreChat base digest, adds scheduler files and dependencies to /opt/agent-scheduler, tests the Linux image, and pushes only the new tag. It does not change the default release path or publish a main appctl catalog installer.
Run `make release SCHEDULER_IMAGE_TAG=v0.8.12-scheduler.N` with a new numeric tag
from the clean isolated branch. This builds the app, frontend and scheduler
from the same committed source for linux/amd64, tests the image, and then
publishes only the separate tag. Set `SCHEDULER_BUILD_ONLY=1` to skip the push.
The script never changes the normal version, live manifest, or running server.


Do not point it at the live Bruno chat. Test one dummy run and cancellation on staging; the one-time trigger opens a new chat.
