# Orbit release

Merge the changes selected for release into Orbit's `main`. Set `VERSION` and
`packaging/release.json` to the same new Orbit version, including the API image
tag, as part of the reviewed changes.

After approval of the release commit, run `make release` from that commit on a
clean `main` checkout on Ubuntu. The command builds and tests the Linux amd64
image, publishes its versioned tag, and registers the release with AppCtl.
It never changes the installed manifest or running server.

Set `ORBIT_BUILD_ONLY=1` on `main` or `atlas/orbit-per-agent-alpha` to build and
test locally without publishing.

Do not point it at the live Bruno chat. Test one dummy run and cancellation on staging; the one-time trigger opens a new chat.
