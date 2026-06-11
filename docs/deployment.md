# Deployment

This project is deployed as a static Vite build plus a Fastify API on one Ubuntu
server.

## Current Target

- Host: `43.163.234.10`
- Domain: `vincentt.xyz`
- OS: Ubuntu Server 24.04 LTS
- Web root: `/var/www/ByteDanceOneDragon/apps/web/dist`
- API: `127.0.0.1:8787`
- Reverse proxy: nginx
- Service manager: systemd

## Server Runtime

Install these on the server:

```bash
sudo apt update
sudo apt install -y git curl ca-certificates nginx ffmpeg ufw snapd
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt install -y nodejs
sudo corepack enable
corepack prepare pnpm@11.3.0 --activate
```

Use a `deploy` user and keep the checked-out repository at:

```bash
/var/www/ByteDanceOneDragon
```

The API service uses `deploy/bytedance-api.service`. It intentionally starts the
API with `corepack pnpm --filter @bod/api start`, which runs `tsx src/server.ts`.
The repository still builds all packages for CI and static web output, but the
current Node ESM output is not used as the API runtime entry point.

## Environment

Keep the production `.env` on the server only:

```bash
PORT=8787
HOST=127.0.0.1
AI_PROVIDER=mock
OPENAI_COMPAT_BASE_URL=https://api.openai.com/v1
OPENAI_COMPAT_API_KEY=
OPENAI_COMPAT_TEXT_MODEL=gpt-4.1-mini
OPENAI_COMPAT_VISION_MODEL=gpt-4.1-mini
WEB_ORIGIN=https://vincentt.xyz
RENDER_OUTPUT_DIR=./renders
```

Do not commit `.env`, API keys, uploads, renders, or logs.

Admin AI settings (MiMo / DeepSeek / Seedance keys, base URLs, models, and
`PUBLIC_BASE_URL`) are persisted under `data/config/runtime-ai-config.json` by
default. The `data/` directory is gitignored, so CD deploys that run
`git reset --hard` keep this file on disk. Override the location with
`RUNTIME_CONFIG_DATA_DIR` if needed.

### Real AI pipeline (recommended production values)

Configure via Admin UI (persisted under `data/config/`) or server `.env`:

| Step | Provider | Admin / env |
|------|----------|-------------|
| Video understanding | MiMo | `MIMO_BASE_URL=https://api.xiaomimimo.com/v1`, `MIMO_MODEL=mimo-v2.5`, `MIMO_API_KEY` |
| Planning / creative | DeepSeek | `DEEPSEEK_BASE_URL=https://api.deepseek.com/v1`, `DEEPSEEK_MODEL=deepseek-chat`, `DEEPSEEK_API_KEY` |
| Video generation | Ark Seedance | `SEEDANCE_BASE_URL=https://ark.cn-beijing.volces.com/api/v3`, `SEEDANCE_MODEL=doubao-seedance-1-5-pro-251215`, `SEEDANCE_API_KEY` or `ARK_API_KEY` |

### PUBLIC_BASE_URL（公网媒体地址）

MiMo 与 Seedance 需要能通过 **公网 HTTP** 访问上传文件（`/media/{uuid}.mp4` 等）。有两种配置方式，**任选其一**即可：

**方式 A — Admin 页（推荐，无需 SSH）**

1. 打开 `https://vincentt.xyz/admin`，输入 `ADMIN_TOKEN` 解锁。
2. 在顶部 **「公网访问地址」** 卡片填写 `https://vincentt.xyz`（不要末尾 `/`）。
3. 点击 **保存配置**。值会写入 `data/config/runtime-ai-config.json`，部署后保留。

**方式 B — 服务器 `.env`（兜底 / 首次部署）**

```bash
sudo nano /var/www/ByteDanceOneDragon/.env
```

追加或修改：

```bash
PUBLIC_BASE_URL=https://vincentt.xyz
```

然后重启 API：

```bash
sudo systemctl restart bytedance-api
```

**读取优先级**：Admin 持久化配置 > `.env` > 未配置（仅返回相对路径 `/media/...`，外部 AI 无法拉取）。

**验证**

```bash
curl -s http://127.0.0.1:8787/health | jq .configured
# 期望包含 "publicBaseUrl": true
```

上传文件后，浏览器或 `curl` 应能访问 `https://vincentt.xyz/media/<filename>`（nginx 需将 `/media` 反代到 API）。

Seedance generation uses `doubao-seedance-1-5-pro-251215` through Ark task APIs.
This project only sends text plus an optional image URL to Seedance. Segment
duration is constrained to 4-12 seconds, and generated output is treated as
24fps MP4.

After deploy, verify `GET http://127.0.0.1:8787/health` returns `"configured": { "mimo": true, "deepseek": true, "seedance": true, "publicBaseUrl": true }`.

## GitHub Actions CD

The deploy workflow is `.github/workflows/deploy.yml`.

It runs in two cases:

- manually through `workflow_dispatch`
- after the `CI` workflow succeeds on `main`

Required GitHub repository secrets:

```text
DEPLOY_HOST=43.163.234.10
DEPLOY_PORT=22
DEPLOY_USER=deploy
DEPLOY_PATH=/var/www/ByteDanceOneDragon
DEPLOY_SSH_KEY=<private key authorized for the deploy user>
```

The workflow SSHes into the server, resets the checkout to `origin/main`,
installs dependencies, builds the workspace, restarts `bytedance-api`, reloads
nginx, and checks `http://127.0.0.1:8787/health`.

## Manual Deploy

If GitHub Actions is unavailable, run this on the server:

```bash
sudo -iu deploy bash <<'EOF'
set -euo pipefail
cd /var/www/ByteDanceOneDragon
git fetch origin main
git reset --hard origin/main
corepack pnpm install --frozen-lockfile
corepack pnpm build
EOF

sudo systemctl restart bytedance-api
sudo nginx -t
sudo systemctl reload nginx
curl -fsS http://127.0.0.1:8787/health
```

## HTTPS

HTTPS is managed by Certbot with nginx:

```bash
sudo certbot --nginx -d vincentt.xyz --redirect
sudo certbot renew --dry-run
```
