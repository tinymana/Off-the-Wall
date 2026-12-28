# Deployment

## The game: GitHub Pages
`.github/workflows/deploy.yml` tests, builds and publishes every push to `main`.

One-time setup: in the repository on GitHub, **Settings > Pages > Source: GitHub Actions**. Then open the Actions tab and re-run "Deploy to GitHub Pages" if the first run failed.

All paths are relative, so it works at `https://<name>.github.io/<repo>/` or on a custom domain. `dist/` can also be uploaded to any static host.

## The online server
Needs a host that runs Node and allows WebSockets (Render, Railway, Fly.io, a VPS).

```
npm install
ALLOWED_ORIGINS=https://<your site> PORT=8787 npm run server
```

It must be reached over `wss://` when the game is served over https; most hosts add that for you. Mount a disk at `DATA_DIR` to keep rankings between deploys. Players enter the address under Online. To make one server the default for everyone, set `serverUrl` in `src/settings.ts`.
