# Deploy CodeCollab on Azure

The hosted demo uses a Linux x64 VM, Azure Database for PostgreSQL Flexible Server, and five Docker containers. The Azure override is a portable version of the server settings. It reads the database hostname from the environment. The live server uses manually deployed images. Pushing to GitHub runs checks and leaves the server unchanged.

## Prepare the infrastructure

1. Set up an Ubuntu 24.04 VM with Docker Engine and Compose 2.24.4 or newer. The demo uses two vCPUs, 1 GiB RAM and 2 GiB swap. Check subscription limits and pricing for compute, disks, public IPs, database storage and backups.
2. Assign a DNS name to the public IP. Allow TCP 80 and 443 for Caddy and restrict SSH to your own IP. Keep the API, Redis and database ports closed on the VM.
3. Create PostgreSQL 17 Flexible Server in the same region. Allow the VM's outbound IP in the database firewall. Create a database named `codecollab` and a dedicated login named `codecollab_app`. Grant it CONNECT on the database and USAGE and CREATE on the public schema in that database. The API initializes its tables at startup.
4. Clone the same Git revision on your build machine and VM. Keep SSH keys, database dumps and environment files outside Git.

## Build on a development machine

A frontend build can exceed the memory available on the small VM. With Docker running Linux x64 containers, build the images locally and transfer the archive over SSH. Use an existing local `.env.compose` or generate it once with `node infra/compose-env.mjs compose`.

```sh
docker compose -p codecollab-cloud --env-file .env.compose build api worker executor
docker image save -o codecollab-images.tar codecollab-cloud-api codecollab-cloud-worker codecollab-cloud-executor
scp codecollab-images.tar azureuser@YOUR-HOST:~/
```

## Configure on the VM

Run these commands in the checkout on the VM. Generate the secrets file only on the first deployment.

```sh
sudo docker image load -i ~/codecollab-images.tar
umask 077
sudo docker run --rm -u "$(id -u):$(id -g)" -v "$PWD:/app" -w /app node:22-bookworm-slim node infra/compose-env.mjs cloud
nano .env.cloud
```

- Add `AZURE_PG_HOST=YOUR-SERVER.postgres.database.azure.com`. Use the full hostname so TLS can verify the certificate. Set the database role's password to the generated hex value of `POSTGRES_PASSWORD` using a secure password prompt. Keep the admin credentials off the app server.
- Set `SITE_HOST` to your web hostname without a scheme or path. For Google sign-in, register your HTTPS origin and the exact redirect URI `https://YOUR-HOST/api/google/callback`. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` on the VM.
- Leave `SMTP_URL` and `MAIL_FROM` empty for Google-only registration. Email verification and password resets require an authorized SMTP sender. Keep Mailpit local.
- Preserve `.env.cloud` between releases. Back it up securely and limit access to its owner.

## Start and verify

```sh
cloud() {
  sudo docker compose --env-file .env.cloud -f compose.yaml -f compose.cloud.yaml -f compose.azure.yaml "$@"
}
cloud config --quiet
cloud up -d --no-build --wait
cloud ps
curl -fsS https://YOUR-HOST/health/ready
```

Expect `{"ready":true,"execution":"queue"}`. Verify Google sign-in, room invitations, live edits and a code run from two browsers. Check managed PostgreSQL backups before upgrades. For subsequent releases, load the new images and repeat the start and verification steps. Use `cloud stop` to stop the containers while retaining volumes.

## Other Linux hosts

For a self-hosted PostgreSQL container, omit `-f compose.azure.yaml` and use the generated database password. This creates a separate empty database on the host. A larger machine can build all services directly with `docker compose --env-file .env.cloud -f compose.yaml -f compose.cloud.yaml up -d --build --wait`.

## Local HTTPS rehearsal

Use a fresh preview file once, then reuse it. These commands require Docker, Node dependencies and Edge. The browser test accepts the self-signed certificate only in its disposable contexts.

```sh
node infra/compose-env.mjs preview
docker compose --env-file .env.preview -f compose.yaml -f compose.cloud.yaml -f compose.preview.yaml up -d --build --wait
node cloud-smoke.mjs
docker compose --env-file .env.preview -f compose.yaml -f compose.cloud.yaml -f compose.preview.yaml stop
```
