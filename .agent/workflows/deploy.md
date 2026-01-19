---
description: How to deploy the application to a custom server with Nginx (Subdirectory Support)
---

This guide steps you through deploying the app from your **Local PC (Windows)** to your **Linux Server**, serving it under a subdirectory like `/games/infinite-novel`.

## 1. Configure Next.js for Subdirectory (Local PC)

Modify `next.config.ts` to set the `basePath` so the app knows it lives in a subdirectory.

```typescript
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Add this line. Matches the URL path: mametaro-world.com/games/infinite-novel
  basePath: "/games/infinite-novel", 
};

export default nextConfig;
```

> [!NOTE]
> After this change, local `npm run dev` will be at `http://localhost:3000/games/infinite-novel`.

## 2. Package and Transfer Files (Local PC)

Since the code is on your PC, zip the necessary files (excluding heavy folders like `node_modules`) and transfer them using `scp`.

Run these commands in **PowerShell** in the `infinite_novel_2` folder:

```powershell
# 1. Zip necessary files (exclude node_modules, .next, .git)
Compress-Archive -Path src, public, package.json, next.config.ts, tsconfig.json, .env.local, tailwind.config.ts, postcss.config.mjs -DestinationPath deploy.zip -Force

# 2. Send to server (Replace user@ip with your login)
# Assumes /home/user/ is a temporary upload spot
scp deploy.zip user@192.168.1.223:~/deploy.zip
```

## 3. Server Setup (On Server)

SSH into your server:
```bash
ssh user@192.168.1.223
```

Prepare the directory and unzip:

```bash
# 1. Create target directory
mkdir -p /path/to/games/infinite-novel
# (Example: /var/www/MAMETARO-WORLD.COM/games/infinite-novel)

# 2. Unzip files
unzip -o ~/deploy.zip -d /path/to/games/infinite-novel

# 3. Go to directory
cd /path/to/games/infinite-novel

# 4. Install dependencies and Build
npm install
npm run build
```

## 4. Run with PM2 (On Server)

Start the app on a unique port (e.g., 3001).

```bash
# Start with name "infinite-novel" on port 3001
pm2 start npm --name "infinite-novel" -- start -- --port 3001

# Save PM2 list so it restarts on reboot
pm2 save
```

## 5. Nginx Configuration (On Server)

Add a location block to your Nginx config to proxy the subdirectory to port 3001.

```nginx
server {
    # ... existing config ...

    location /games/infinite-novel {
        proxy_pass http://localhost:3001;
        
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
    }
}
```

Reload Nginx:
```bash
sudo systemctl reload nginx
```
