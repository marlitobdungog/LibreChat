# Orbit release
Run `make release SCHEDULER_IMAGE_TAG=v0.8.12-scheduler.2` from the clean isolated branch. The script pins the published LibreChat base digest, adds scheduler files and dependencies to /opt/agent-scheduler, tests the Linux image, and pushes only the new tag. The image script itself only publishes the image. The Makefile subsequently publishes the AppCtl installers.
Set `VERSION` and `packaging/release.json` to the same new Orbit version
(e.g. `v0.8.12-orbit.1`) and commit them. Then run `make release` from the
clean isolated branch. This builds the app, frontend and scheduler
from the same committed source for linux/amd64, tests the image, and then
publishes the separate image tag, then the pinned and default AppCtl installers.
Set `ORBIT_BUILD_ONLY=1` to skip both publications.
The release publishes the version already committed locally. It never changes
the installed manifest or running server.


Do not point it at the live Bruno chat. Test one dummy run and cancellation on staging; the one-time trigger opens a new chat.
