# StreamBox Phase 1 performance and playback audit

## Run locally
1. Use Node.js 20 or newer.
2. Install the existing project dependencies with `npm ci`.
3. Install the browser test dependency: `npm install --no-save @playwright/test`.
4. Install Chromium: `npx playwright install chromium`.
5. Run existing unit tests: `npm test`.
6. Run viewport tests: `npx playwright test`.
7. Open the report: `npx playwright show-report`.

## Viewports
- Mobile: 375 × 812
- Tablet: 768 × 1024
- Desktop: 1440 × 900
- 4K television: 3840 × 2160

## Core Web Vitals
Measure on representative real devices and repeat with a cold cache:
- LCP: target ≤ 2.5 seconds at the 75th percentile.
- CLS: target ≤ 0.1 at the 75th percentile.
- INP: target ≤ 200 milliseconds at the 75th percentile.
- FID is retired; use INP for current responsiveness assessment.

Record mobile and desktop separately. Browser automation observations are diagnostic, not a substitute for field data from real users.

## Asset and rendering checks
- Identify largest poster and backdrop files; record transfer size and dimensions.
- Use 2:3 poster and 16:9 backdrop dimensions to reserve layout space.
- Confirm below-the-fold artwork is lazy-loaded.
- Confirm responsive image sizes are served where supported.
- Check image format support and avoid converting remote sources unless rights and origin support are clear.
- Check render-blocking CSS/JS, duplicate requests and long main-thread tasks.
- Confirm carousels do not create document-level horizontal overflow.
- Check cache headers and service-worker update behavior after a deploy.

## Playback checks (manual/device matrix)
- Initialise an authorised test stream and record time to first frame.
- Test HLS and DASH only where the source and player support them.
- Simulate offline, slow network, request timeout, HTTP 404/5xx and media decode failure.
- Confirm loading, retry and actionable error states.
- Verify seek, pause/resume, fullscreen, volume/mute, keyboard controls and Picture-in-Picture where supported.
- Confirm playback position persistence and resume behavior.
- Test AirPlay separately on a real Apple device; browser emulation cannot validate receiver behavior.
- Test TV remote/D-pad navigation on a real TV browser or representative device.

## Release gates
- Existing Node test suite passes.
- Playwright layout and navigation tests pass at all four viewport sizes.
- Any touch-target failures are fixed or explicitly documented with an accessible alternative.
- No secrets are placed in client-side code or test fixtures.
- No existing catalogue, route, playback binding or service-worker behavior is changed by the audit-only phase.
