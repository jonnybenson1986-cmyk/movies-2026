# StreamBox HLS gateway (Netlify)

StreamBox now includes a same-site HLS gateway as a Netlify Edge Function. It keeps the website and gateway on the existing Netlify site: no Render service, VPS, Cloudflare account or separate proxy host is required.

## How it works

- Netlify serves the StreamBox static app from `public/`.
- `netlify/edge-functions/hls.js` handles `/api/hls`.
- HLS playlists are rewritten so child playlists, segments and key URIs also pass through `/api/hls`.
- Video segment bodies are streamed through instead of being buffered in the app.
- The function forwards byte-range requests and optional User-Agent / Referer values used by some playlists.
- Private/local address literals, non-HTTP protocols and unsafe redirects are rejected.

The app selects `/api/hls` automatically by default. In StreamBox, open Settings → Stream proxy and use **Netlify gateway** if you need to restore that setting. The gateway health check is `/api/hls?health=1`.

## Deploy

Push the repository changes and let the existing Netlify site build and deploy from GitHub. The build publishes `public/` and Netlify automatically discovers the Edge Function in `netlify/edge-functions/`. No separate service creation or environment variables are required.

After deployment, open:

- `https://movies2026564.netlify.app/api/hls?health=1`

A successful deployment should return `ok`. This checks that the Edge Function is deployed; it does not prove that a particular channel is available or authorised.

## Important limits and playback notes

This avoids an extra hosting bill, but it is not an unlimited streaming relay. Netlify applies Edge Function execution and invocation limits; the function has a 50 ms CPU execution budget per request and a 40-second response-header timeout. The upstream wait is network time, not CPU time. Large or unusual streams, long upstream stalls, host-side blocking, geoblocking, DRM, and subscription restrictions can still prevent playback. See [Netlify Edge Function limits](https://docs.netlify.com/build/edge-functions/limits/).

The gateway only supports public HTTP(S) sources. It does not bypass DRM, paid subscriptions, region restrictions, or broadcaster access controls. Use only streams you are authorised to access. Private IP literals and local hostnames are blocked; as with any public URL-fetching gateway, do not treat it as a security boundary for untrusted users or arbitrary URLs.

## Local development

Use Netlify CLI to run the site and Edge Function locally:

```bash
npx netlify dev
```

Then open `http://localhost:8888/api/hls?health=1`.

The older standalone Node proxy in `proxy/server.mjs` remains available for self-hosting, but it is no longer required for the Netlify deployment.
