# Growth For AI

Static marketing site for Growth For AI, hosted on Cloudflare Pages.

## Local development

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
```

The production output is written to `dist/`.

## Cloudflare Pages settings

Connect this repository in Cloudflare Pages:

- Repository: `DanielJohnsonXYZ/growthforai`
- Production branch: `main`
- Build command: `npm run build`
- Build output directory: `dist`
- Project name: `growthforai`

After the GitHub integration is connected, every push to `main` will trigger a Cloudflare Pages production deploy.
