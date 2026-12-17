# Putting the walk-in company online

One small Linux server (4 GB of memory holds about 20 visitors at once) with Docker, and one DNS record.

1. Point `overthought.expanza.co.uk` at the server: an `A` record with the server's IP address.
2. Copy this repository to the server (for example to `/opt/overthought`).
3. Create `/opt/overthought/.env` with the three `OVERTHINK_VOICE_*` lines (see `.env.example`). Without it the characters use written replies.
4. From `/opt/overthought`: `docker compose -f deploy/compose.yml up -d --build`.

Caddy fetches the HTTPS certificate itself the first time someone visits. To update: copy the new code and run step 4 again.

Memory, measured on a Mac (not yet on Linux): about 320 MB for the first visitor's desk and 145 MB for each one after. The caps in the `Dockerfile` follow from that. For a 2 GB server use `--max-sandboxes 7`.
