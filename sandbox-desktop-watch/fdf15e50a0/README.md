Real Gateway runs of head `fdf15e50a0`. The build label in the logs is `29ddc16`: the same code, one line of a unit test differs.

- `worker-late.txt`: no Host Desktop, a running sandbox browser. A worker starts to attach between the two status reads of the page. `slow-worker-plugin.js` is a test provider that waits 20 seconds, then fails. `worker-late-e56f6f419b.txt` is the same on an earlier head.
- `docker-slow-mounts.txt`: the Gateway runs in a container with the Docker socket, and Docker needs 7 seconds (`slow-docker.sh`) to identify that container. `docker-slow-mounts-e56f6f419b.txt` is the same on an earlier head.
- `flow.txt`: pane and pop-out, as in `../2724014e61/flow.txt`.
