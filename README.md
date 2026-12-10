# StreamBox

A Netflix-style player for live TV, sports and movies. It's a static Progressive Web App (PWA), so it installs on iPhone, iPad and Android straight from the browser. You don't need an app store.

## What's inside

| Section | Source |
|---|---|
| **Live TV** (~19,600 channels) | [iptv-org](https://github.com/iptv-org/iptv) (`playlists/iptv-org.m3u`), [Free-TV](https://github.com/Free-TV/IPTV) (`free-tv.m3u`), Matt Huisman's lists ([i.mjh.nz](https://i.mjh.nz)): **Australia's free-to-air channels come only from his lists** — the Australian list (`https://i.mjh.nz/au/all/raw-tv.m3u8`, `mjh-au.m3u`) plus his **combined list** (`https://i.mjh.nz/all/raw-tv.m3u8`, `mjh-combined.m3u`: Australia, NZ Freeview and world news), which fills in anything the AU file misses — plus SKY Racing 1 and 2, and New Zealand comes from his NZ list (`mjh-nz.m3u`), the free ad-supported services Samsung TV Plus, Pluto TV, Roku and Tubi (`fast-*.m3u`, from [app-m3u-generator](https://github.com/BuddyChewChew/app-m3u-generator)) and your VLC playlist (`VLC_TV_IPTV.xspf`), merged into `public/data/channels.json` with logos, countries and TV-guide IDs |
| **Pay TV & Kayo** (91 channels) | Every Foxtel channel number, the Kayo live channels (Fox Sports, ESPN, Main Event, Racing.com), the beIN SPORTS channels added to Kayo Premium in November 2026 and Foxtel's entertainment, movie, news, kids and music channels, with the services that carry each one (`public/data/paytv-au.json`, built from `channel-sources/paytv-au.json`). These are subscription channels: each entry opens the provider's own app or website, never a stream |
| **Pay TV Astro** (67 channels) | Astro's subscription channels in Malaysia — movies, sports, documentaries, news and kids — with their Astro channel numbers, logos and the Astro Go streams from [faizalrozihan/astro-go](https://github.com/faizalrozihan/astro-go) where Astro publishes one (`public/data/paytv-astro.json`, built from `channel-sources/paytv-astro.json`; the guide is `/api/astro-guide`, which trims the XMLTV file that ships with that playlist) |
| **Movies** | Curated collections (MCU, Bond, Oscar contenders, Horror, Classics, Hallmark, …) from [KiduyuTv](https://github.com/kiduyu-klaus/KiduyuTv_final) lists — local catalog, Play buttons and switchable video sources |
| **Streaming** | Live movies, TV shows, anime and 4K catalog browsing, with Vidy embeds protected by the companion browser extension |
| **Sports** | SKY Racing 1 & 2 (from `playlists/Sports_App_2026.html`) plus every sports channel in the playlist |
| **My List / Continue Watching** | Saved on the device (channels and movies) |
| **Settings → Playlists** | Add any extra M3U playlist URL |

## Deploy to Netlify

1. Go to [app.netlify.com](https://app.netlify.com) → **Add new site → Import an existing project → GitHub**.
2. Pick this repo. `netlify.toml` fills in the settings automatically (publish directory `public`, no build command).
3. Click **Deploy**. You'll get a URL like `https://your-site.netlify.app`.

## TV guide ("Now / Next")

Settings → **TV guide (XMLTV)** → add the URL of an XMLTV guide (`.xml` or `.xml.gz`, https, and it must allow cross-origin requests). Channels then show "Now: …" on their card, and the player shows "Now … · Next 8:45 PM: …". Channels match a guide by their playlist `tvg-id`, or by name. If a playlist you add declares a guide in its `#EXTM3U url-tvg="…"` header, that guide is picked up automatically. Only the next ~36 hours are kept, and guide files over 80 MB are skipped.

## Backup & restore

Settings → **Backup & restore** → **Export backup** saves a `streambox-backup.json` with My List, watch history and your playlist and guide URLs. **Import backup** merges a backup into the current device. Imports are filtered, so only known item types with http(s) streams are kept.

## Accounts (username and password)

Everyone signs in with their own username and password. A Netlify edge function (`netlify/edge-functions/gate.js`) checks the sign-in on the server before **any** file is served, so it can't be skipped by editing the page. The sign-in is asked for again every time the app or page is closed. The accounts are `bb`, `jb`, `sb`, `tc`, `nn`, `bn`, `ja` and `jg`. Usernames aren't case sensitive.

**What each account keeps** (saved on Netlify, so it follows the person to any phone or tablet):
- **My List** and **Continue Watching**
- **Where they are up to in a video**, for videos StreamBox plays itself (My Library). Opening a video again resumes where it was left, and finishing it clears the place. Movies played inside third-party players run in a frame StreamBox can't see into, so only "recently watched" is remembered for those.

People never see each other's data. Signing out clears the lists from that device (they stay in the account), and the next person to sign in starts with their own.

**How it works:** `netlify/functions/me.mjs` (`/api/me`) stores each account's data in Netlify Blobs; `public/js/account.js` pulls it when the app opens or comes back to the screen and pushes changes a couple of seconds after they happen. Lists use the most recent change; video places use the most recent place per video. On a computer with no gate (`python3 -m http.server`) there are no accounts and everything is saved on the device only.

**Set your own passwords (recommended):** the built-in list stores only salted hashes, but 4 to 6 digit passwords can be guessed, so use longer ones. In Netlify go to *Site configuration → Environment variables* and add `USERS` with JSON like `{"bb":"a-long-password","jb":"another-one"}`, then redeploy. When `USERS` is set it **replaces** the built-in list, so include everyone. That is also how you add or remove people. Changing someone's password signs them out. Wrong guesses are slowed by 0.8 s.

**Tests:** `npm test` covers the sign-in (`tests/gate.test.mjs`), the stored data and sync (`tests/accounts.test.mjs`).

## Sign in with Face ID or a fingerprint

Each person can sign in with their face or fingerprint instead of typing their password, the way banking and other apps do. On the web this is a **passkey**: the device's own Face ID, Touch ID, fingerprint reader or Windows Hello.

- **Turning it on:** sign in with your password once. The app offers it a moment later (once per device), or use *Settings → Face ID / fingerprint sign-in → Set up on this device*. Settings lists each device you've set up, with a **Remove** button.
- **Signing in:** the sign-in screen shows **Sign in with Face ID or fingerprint**. On a device where it's set up it is the main button and opens by itself when you open the app (it doesn't pop back up right after you sign out). The password form is always still there.
- **What is stored:** your face or fingerprint never leaves the device. The device keeps a private key and proves it has it by signing a one-time challenge; the server keeps only the matching public key (Netlify Blobs, next to the account data). A passkey only works on the site address it was made for.
- **Sessions:** a Face ID sign-in gives the same session-only cookies as a password (asked again when the app is closed), but the cookie holds a signed token rather than the password. Set a `SESSION_SECRET` environment variable in Netlify (any long random text) to sign these with your own secret; without it the key is derived from the account list, so changing the `USERS` list signs passkey sessions out. Removing a person from the list stops their passkeys working.
- **Needs:** a device with a face or fingerprint lock set up and a recent browser (Safari 16+, Chrome, Edge, Firefox 122+), on `https`. Up to 10 passkeys per person.

The code: `netlify/lib/webauthn.mjs` (the checks), `netlify/functions/passkey.mjs` (`/api/passkey/*`), the button on the sign-in screen in `netlify/edge-functions/gate.js`, and `public/js/passkey.js` for Settings. `tests/passkey.test.mjs` runs the whole flow against a software "device" and checks that a wrong site, a stale or swapped challenge, an unverified face, a changed signature or someone else's key are all refused.

## Phones and tablets

`public/css/touch.css` (loaded last) and `public/js/touch.js` adapt the whole app for fingers:

- **Everything tappable is at least 44 × 44 points** (Apple's and Google's guidance): top-bar icons, chips, *See all*, buttons, hearts, the player and remote controls, window close buttons, and whole Settings rows (with bigger tick boxes). Taps respond at once (no double-tap-zoom delay) and buttons, cards and rows show a pressed state.
- **No zooming in on text boxes**: every search and settings box uses 16px text, which stops iPhones zooming when one is tapped.
- **Phones get a five-tab bar** (Home, Live TV, Movies, Music, **More**). More opens a sheet with Sports, TV Guide, Free Classics, Movy, My List, My Library, Search and Settings; swipe it down or tap outside to close. Tablets keep all eight tabs. Tapping the tab you're already on scrolls back to the top.
- **Page headers on phones** put the title first and the buttons in a tidy row underneath; while searching, the search box takes the logo's place instead of running off the screen.
- **Windows such as Settings are full screen on phones**, with the close button staying in reach while you scroll.
- Controls that only appeared on mouse hover (like the play button on music covers) are always shown on touch screens, and the last row of a page is never hidden behind the tab bar or the music player.

## Android TV, smart TVs and older TV browsers

`public/js/tv.js` and `public/css/tv.css` make the app work with a TV remote. TV browsers are recognised automatically (Settings → *TV & remote control* turns TV mode on or off; `?tv=1` forces it):

- **D-pad navigation** between cards, rows, the menu and windows, with a thick white focus ring. **Back** closes the player or window on top before it leaves a page, and the remote's **media keys** (play/pause, next/previous channel, fast-forward, rewind, stop) work.
- **Volume on a Fire TV Stick**: a Fire TV's HDMI output has a fixed volume, so its remote's volume keys now change StreamBox's own volume (the channel or film, the music, or a YouTube song), with a large bar on screen; the video volume is remembered. In the Android app, the volume keys go to StreamBox's volume on TV boxes, and to the phone's volume on phones and tablets. If your Fire TV remote is set to control the TV itself (infrared), its volume keys keep working the TV as before.
- **A 10-foot layout**: a 5% safe zone so overscan never cuts anything off, the menu across the top instead of the phone tab bar, bigger text and controls, and no blur effects (slow on TV graphics chips).

**Older TVs** (Android TV boxes whose Android System WebView hasn't been updated, back to Chromium 51 / about 2016) get the same app through three layers:

- **JavaScript**: `public/js/legacy/` holds every app script converted to older JavaScript (ES2015). The first script in `index.html` checks what the browser can read and loads `js/` or `js/legacy/` accordingly. Browsers older still see a page explaining how to update instead of a blank screen.
- **Missing browser features** (`Object.entries`, `AbortController`, `append()`, `scrollTo({ … })` and others) are filled in by `tv.js`, only where they are missing.
- **CSS**: at deploy, `scripts/build-legacy-css.mjs --write` writes old-browser fallbacks into the published stylesheets right in front of each modern declaration they stand in for. It covers `inset`, `clamp()`/`min()`/`max()`, `env()`, `dvh` units, `gap` in flex boxes, `place-items`, CSS grid, and `:focus-visible` in selector lists. Modern browsers ignore the fallbacks, and their layout is unchanged. To see the result: `node scripts/build-legacy-css.mjs --out /tmp/css-old`.

**After changing anything in `public/js`, run `node scripts/build-legacy-js.mjs` and commit `public/js/legacy`.** It uses TypeScript's compiler purely as a JavaScript converter, taken from `node_modules` or a global install (`npm i -g typescript`). `npm test` reports any converted copy that is out of date. The Netlify build re-converts when TypeScript is available there. If it isn't, the build keeps the committed copies and prints a warning naming any that are stale.

## Install on your phone

- **iPhone / iPad:** open the site in **Safari** → Share button → **Add to Home Screen**.
- **Android:** download the Android app (below), or open the site in **Chrome** → ⋮ menu → **Install app** (or **Add to Home screen**).

It then opens full-screen with its own icon, like a native app.

## Android app (APK): phones, tablets and Android TV

**Download:** `https://<your-site>/apk` (for this site, `https://movies2026564.netlify.app/apk`). This always gives the newest `StreamBox.apk` from this repository's GitHub releases. The app's Settings → *Download the app* and the header's download button link to it too.

- **Phone or tablet:** open the link and download the file. Open `StreamBox.apk` and tap **Install**. If Android asks, allow your browser to install apps (Settings → Apps → Special app access → *Install unknown apps*).
- **Android TV / Google TV / Fire TV:** install the free **Downloader** app (by AFTVnews) from the Play Store or Amazon Appstore. Allow it to install apps (TV Settings → Apps → Security & restrictions / *Install unknown apps*). Open Downloader, type the `/apk` address and choose **Install**. StreamBox then appears in the TV's apps row with its banner.

The app (`android/`) opens the website full screen, so **website changes reach it straight away; you don't need a new APK**. On top of the browser version it adds:
- the TV launcher entry;
- TV mode switched on automatically;
- the remote's D-pad, Back and media keys;
- full-screen video;
- the screen staying on while something plays;
- links to VLC and other apps opening those apps.

Back closes the player or window on top, then goes back a page, then leaves the app.

**Speed:** a few things keep the app quick on TV boxes and budget phones. `tests/speed.test.mjs` checks each of them:
- the home banner is a still picture, not a background video;
- the live-channel player (hls.js) loads after launch, not before;
- no animation repeats for ever on channel cards (hundreds of pulsing "LIVE" dots kept the screen redrawing non-stop);
- the channel and movie lists open from the copy saved on the device and refresh in the background;
- at deploy, scripts and styles get fingerprinted addresses (`scripts/version-assets.mjs`), so devices reuse their copies instead of re-checking ~30 files with the server on every launch.
- channel logos (about 200 KB each on average, some over 2 MB) are resized by Netlify's image service to the size they're shown. The allowed hosts are under `[images]` in `netlify.toml`; others load as they are;
- the web font loads without holding up the first screen;
- `channels.json` leaves out fields that hold their default value (about 12% smaller);
- the offline cache doesn't store resized logos or the app's server replies (including account data).

**Building:** `.github/workflows/android.yml` builds the APK on GitHub whenever `android/` changes, or by hand: GitHub → Actions → *Android app* → *Run workflow*, where you can also set a different site address. Each build is published as a release named `android-1.<build>`.

**Signing key (recommended, one-off):** without one, each build is signed with a throw-away key, and installing a newer APK means uninstalling the old app first. To sign every build with the same key, run this once on a computer with Java:

```sh
keytool -genkeypair -v -keystore streambox.jks -alias streambox -keyalg RSA -keysize 2048 -validity 10000
base64 -w0 streambox.jks   # (macOS: base64 -i streambox.jks)
```

Then add four repository secrets (GitHub → Settings → Secrets and variables → Actions):
- `ANDROID_KEYSTORE_BASE64`: the base64 text;
- `ANDROID_KEYSTORE_PASSWORD` and `ANDROID_KEY_PASSWORD`: the passwords you chose;
- `ANDROID_KEY_ALIAS`: `streambox`.

Keep `streambox.jks` safe and never commit it. Apps signed with a different key can't update each other.

## Updating channels

**Pay TV Australia** (Live TV → 📡 Pay TV Australia, `#paytv-live`; the full Foxtel directory with where to subscribe is `#paytv`): the channels in Foxtel's lineup (from Foxtel's guide at `i.mjh.nz/Foxtel/epg.xml`) that their owners also stream free, cross-referenced against all the lists above and kept in Foxtel's channel order, e.g. News24 (Sky News), CNN, BBC News, Al Jazeera, NHK World, SKY Racing and Racing.com. Each channel is only taken from the addresses allowed for it in `PAY_TV` (`scripts/build-channels.mjs`): the networks' own free streams, the channel's own servers, or Samsung TV Plus / Pluto / Roku / Tubi. Foxtel's own channels (FOX8, Fox Sports, Showcase, Lifestyle…) have no free stream; the copies of them in public lists are unlicensed and are never matched. The guide comes from the Australian guide plus `/api/paytv-guide` (`netlify/functions/paytv-guide.mjs`), which trims Samsung TV Plus's 14 MB guide to these channels.

**Pay TV Astro** (Live TV → 📡 Pay TV Astro, `#paytv-astro`; linked from the Pay TV directory as "📡 Astro · Malaysia"): Astro's subscription channels in Malaysia, taken from the [faizalrozihan/astro-go](https://github.com/faizalrozihan/astro-go) playlist (`astro.m3u`). The channels whose entries point at Astro's own linear CDN (`linearjitp-playback.astro.com.my`) or Astro Awani's own server play in the app and appear under Countries → Malaysia; Astro Citra, Astro Vellithirai, SuperSport 1–4 and SuperSport Plus have no stream in that playlist (the copies it carries are unlicensed restreams) and are listed on the page as subscription-only. The streams are DRM-protected and geo-locked to Malaysia; each one's clearkey licence rides along in the data file and is written into the VLC/Kodi export. The EPG comes from `/api/astro-guide` (`netlify/functions/astro-guide.mjs`), which trims the XMLTV guide published with that playlist (AqFad2811/myiptv's `astro.xml`, ~15 MB) to just these channels, using the guide ids in `channel-sources/paytv-astro.json` (`guide` where the guide's id differs from the playlist's `tvg-id`).

Every Netlify deploy runs `node scripts/build-channels.mjs --fetch`, which downloads the latest copy of every source (the `SOURCES` list at the top of the script: iptv-org, Free-TV, i.mjh.nz Australia, New Zealand and his combined list, Samsung TV Plus, Pluto TV, Roku, Tubi; Australian channels from any source but i.mjh.nz/au/all are left out) and rebuilds `public/data/channels.json`. A source that can't be reached falls back to its copy in `playlists/`. To add another source, add a line to `SOURCES` (and to `EXTRA` if its groups are countries). The same stream listed by two sources is kept once. To rebuild locally, or after adding `.m3u` / `.xspf` files to `playlists/`:

```bash
node scripts/build-channels.mjs          # use the playlists in the repo
node scripts/build-channels.mjs --fetch  # refresh every source first
node scripts/probe-streams.mjs           # re-check every stream (takes a while), then build again
node scripts/build-paytv.mjs             # rebuild the pay TV directory after editing channel-sources/paytv-au.json
node scripts/build-paytv-astro.mjs       # rebuild the Astro (Malaysia) directory after editing channel-sources/paytv-astro.json
```

## Browse by country

**Live TV opens this page.** The Live TV button (top bar and phone tab bar) goes straight to the country list, with Australia first; the old all-channels list is one tap away from the "All channels" chip.

Channels are bundled by **country / area of origin**, taken from the country code in each channel's iptv-org ID (for example `BBCOne.uk@SD` is the United Kingdom) or the country its source lists it under. That covers most of the 18,700 channels across roughly 175 countries. The rest appear under *International / Other*.

- **Countries** (top menu, or the 🌍 chip on Live TV, or the *Browse by country* row on Home): every country grouped by area (Americas, Europe, Asia, Middle East, Africa, Oceania, International), biggest first, with a find-a-country box.
- **A country's page** bundles all its channels, with category filters (News, Sports, Kids…) and **Play in VLC** to export the whole bundle as one playlist.
- Cards show the channel's flag, the player shows its country, and search understands country names (try `ukraine`).

## Apple TV look

Channels and movies use an Apple TV-style design (`public/css/apple.css`, loaded after `app.css`):
- Rounded artwork with the **title and details underneath**: 16:9 tiles for channels (logo on a soft plate, flag, LIVE tag) and 2:3 posters for movies and series.
- A floating pill navigation on desktop, a frosted tab bar on phones, a large-type hero, white pill buttons, and soft hover lift.
- Cards with the `apple` class use the new layout; older cards (personal library, link cards) keep their layout.

**Movie and series artwork.** The movie data has no artwork of its own, so posters (and the backdrop on the Movies hero) come from [TMDB](https://www.themoviedb.org) through `public/js/artwork.js`. It works on every device with no setup, using the TMDB API key built into that file. Posters load only for the cards on screen and are remembered on the device. To use your own key instead, open *Settings → Artwork for movies & series* and paste it there (it stays on that device).

The built-in key is visible to anyone who can load the app (or read the repository), which is normal for a read-only TMDB key. If it's ever misused, create a new key on TMDB and replace `BUILT_IN_KEY` in `artwork.js`. This product uses the TMDB API but is not endorsed or certified by TMDB.

## Back button

Every page except Home has a **Back** button at the left of the top bar. It goes to the previous page in the app (including after a reload), or to Home when there isn't one, for example when the app was opened straight on a page or from a shared link. The browser's own back button and swipe-back still work and keep it in step.

## The live player

Live channels play in StreamBox's own player (`live-mode` in `public/js/app.js`):

- **Full screen that works on phones, tablets and computers:** the whole player goes full screen, so the controls stay on screen (on Android it also locks to landscape; iPhone only allows the video itself, so it uses that). There's a full-screen button at the top and at the bottom of the player, and double-tap or double-click or `F` also work. On phones and tablets, **channels open straight into full screen** (Settings → *Full screen & AirPlay* turns this on or off, and it's off by default on computers). The top bar also has a button to take the whole app full screen on computers, Android and iPad (`F` does it too when no video is open). The player is sized to the visible screen (`100dvh`) and respects notches and the home bar, so the controls are never cut off.
- **AirPlay:** in Safari on iPhone, iPad and Mac an **AirPlay** button appears in the player when an Apple TV or AirPlay speaker is on the same Wi-Fi, and lights up while it's sending. Safari now plays channels with its own HLS player, which is what AirPlay needs (it also skips the CORS limit, so more channels work). Chrome and Edge can't AirPlay. Channels that go through your proxy, or that need VLC, can't be sent.
- **Skips channels that don't load:** if a channel won't start, the player moves on by itself to the next channel in the same country (in the direction you were going), and the banner says which ones it skipped. It gives up after 6 in a row and says so. Each attempt waits at most 10 seconds for a picture. A stream that drops after it was playing (a server hiccup, or a phone changing networks) reconnects once by itself. *Settings → When a channel won't load, go to the next one by itself* turns skipping off.
- **AirPlay for your own videos:** when a video from **My Library** is playing, an AirPlay button also appears at the top of the movie player (same rule: Safari, with an Apple TV or AirPlay speaker nearby). It can't be offered for a film that plays inside another site's frame (the Movies and Movy tabs), because the browser doesn't let StreamBox reach a video inside someone else's frame.
- **Easier AirPlay to an Apple TV:** while a video plays on the TV, the player shows *Playing on your TV* and its controls stay on screen, so the phone is the remote. Changing channel keeps the AirPlay connection, and the new channel plays on the TV. The lock screen, Control Center and the Apple TV remote show the channel and can pause it or change channel (next/previous); for films and your own videos they skip 10 seconds. The player waits up to 30 s for the TV to start a stream before counting the channel as failed. When an Apple TV is nearby, a big **Play on TV** button offers AirPlay for a few seconds when a Free Classic or one of your own videos starts (not on live TV, where it would cover the picture). The AirPlay button is always in the player on iPhone, iPad and Mac. Use these rather than Control Center's *Screen Mirroring*: they send just the video, so the Apple TV keeps playing when the phone is locked, while mirroring copies the whole screen and stops when the phone locks. AirPlay is an Apple feature, so it isn't available in the Android app or in Chrome. Films inside another site's player, VLC-only channels and a proxy on *This computer* can't be sent.
- **Controls:** play/pause (resumes at the live edge), mute and volume (remembered; iPhone/iPad use the hardware buttons), picture-in-picture where the browser supports it, channel up/down, and a buffering spinner.
- **Gestures and keys:** tap shows or hides the controls, double-tap or double-click is full screen, swipe down closes. On a computer: click or `Space`/`K` plays and pauses, `F` is full screen, `M` mutes, `Esc` closes (see the remote below for the channel keys).
- **Subtitles:** a **CC** button in the bottom bar (or `C`) switches subtitles and closed captions on and off. If a channel offers more than one (for example English and French), it opens a short menu. The button lights up while subtitles are showing, and your choice (on or off, and the language) is remembered for the next channel. It covers subtitle tracks listed in the stream's playlist and captions carried inside the stream; many channels have none, and then the button says so. Captions move up out of the way of the control bar. The logic is in `public/js/subtitles.js`.
- Movies and personal-library videos keep their own layout and are not affected.
- `node --test tests/*.test.mjs` covers the rest of the app; the player was checked in a real browser at phone, tablet and desktop sizes.

## Channel remote (zapping by country)

While a channel is playing it works like a TV remote. Channels are grouped by **country** (Australia first, then alphabetical, with "International / Other" last), and the logic is in `public/js/zapper.js` (tested in `tests/zapper.test.mjs`).

| Remote | Keyboard | What it does |
|---|---|---|
| **CH ▲ / ▼** (on-screen d-pad) | `↑` / `↓`, `Page Up` / `Page Down`, `Channel Up/Down` keys | Next / previous channel in the same country, wrapping round and skipping channels that failed |
| **◀ / ▶** | `←` / `→` | Previous / next country, landing on the channel you last watched there |
| **List (OK)** or the list button at the top | `Enter`, `G` | Opens the channel list: a strip of countries to pick from and every channel in that country, numbered, with the one playing highlighted. It stays open so you can keep changing channels; tap the picture, `×`, or `Esc` to put it away |
| digits | `0`-`9`, then `Enter` (or just wait) | Go straight to that channel number in the current country |
| | `Backspace` or `L` | Last channel (flip between the two most recent) |

Inside the list, `↑`/`↓` move through the channels, `←`/`→` browse other countries without changing what's playing, and `Enter` plays the highlighted one. A banner shows the channel's number, name, country and what's on now each time you change. On phones the list is a sheet from the bottom and the d-pad sits above the controls.

## TV Guide (Australia)

**Live TV → TV Guide** (`#guide`, also a chip on the Countries page and the Australia page) is a programme guide for Australian channels: one row per channel with what's **on now** (with a progress bar and finish time) and what's next, scrolling sideways. Tap a programme for its description and times; tap **Watch** to play the channel (the ones StreamBox has a stream for come first, and a chip narrows the list to only those). A search box finds a channel.

- **Data:** the free XMLTV guide from [i.mjh.nz](https://i.mjh.nz) (free-to-air and streaming channels, refreshed through the day), loaded straight in the browser with the app's existing XMLTV reader. It's about 0.8 MB compressed and is fetched when the app starts, so channel cards and the player also show **Now / Next** for the Australian channels that match. Times show in your device's time zone.
- **City:** the guide is per capital city (Sydney is the default). Change it on the guide page or in *Settings → TV guide*; **Off** turns the built-in guide off. State feeds the app lists separately (ABC TV VIC, Channel 9 Perth…) only get data when they match the chosen city.
- **Limits:** some channels have no programme data from this source (for example Sky Racing, Sky News and ausbiz), and some app channels have no guide channel; those simply show no Now / Next. The guide covers roughly the next 36 hours. The code is in `public/js/tv-guide.js` (tested in `tests/tv-guide.test.mjs`) and `public/css/guide.css`.
- Guides you add yourself in Settings still work and are merged in.

## Music

**Music** (`#music`) is a personal music system with **no subscription**: your own music and free, legal music platforms in one place, laid out the way Apple Music is.

- **Top Songs · Australia** leads Listen Now. It's one ranking that combines **Apple Music** (most played), **iTunes** (top downloads), **Shazam** (most Shazamed) and **Deezer** (Top Australia), so a song ranks higher the higher it is on each chart and the more charts list it. *See all* shows the numbered top 100 with each song's position on every chart. It refreshes hourly (`netlify/functions/music-charts.mjs`, `/api/music-charts`), and every song shows its official artwork. Tapping a song finds the official track on YouTube Music (OpenTune search, which skips karaoke and cover versions) and plays it in full in a player laid out like YouTube Music's (`public/js/music-yt-player.js`):
  - the video sits where the cover would be (YouTube's official embedded player, driven through its IFrame Player API, kept full size as YouTube's terms require);
  - below it are the title and artist with ♥, a scrubber, and **shuffle · previous · play/pause · next · repeat** (off, the list, one song), with **Up Next** below that, where any song can be tapped;
  - songs follow one another by themselves, a song YouTube won't play here is skipped, media keys and a TV remote work, and Back or Escape closes it.
  On the lock screen YouTube's player shows its own buttons (±10 seconds), so skipping is done from the player. ARIA and Spotify publish their charts only as web pages or behind a sign-in, so they aren't included.
- **Listen Now** then has what you played recently, your playlists, music you added recently, new albums on your server, then free music: playlists and trending songs from Audius, radio, new artists, top songs by genre, Creative Commons picks and live concerts.
- **Browse**: 22 genres, each gathering that genre from your music and every free source.
- **Radio**: SomaFM's commercial-free channels, Australian stations first, then stations by genre or name.
- **Library**: Playlists, Artists, Albums, Songs, Favourites and Recently Played. This is also where you add your own music and connect a music server.
- **Search**: one box searches your music (songs, albums, playlists, in any word order), your server, and every free source.
- **Every song** has ♥ (favourite) and ⋯: *Play Next*, *Add to a Playlist* (or start a new one), *Go to Album* and *Remove from This Device* for your own files, and *Move Up/Down* or *Remove* inside a playlist.
- **Play and Shuffle** on every list. In Now Playing, the shuffle button shuffles what's coming up without restarting the song playing.

**Where the music comes from** (all free and legal, no keys):

| Source | What it gives |
|---|---|
| **My Music** (this device) | Your own files: *Library → Add music files* (or *Add a folder* on computers). They're stored in the browser's own database (IndexedDB), play with no connection, and never leave the device. Song details come from the files' tags, read by [jsmediatags](https://github.com/aadsm/jsmediatags) (open source, BSD licence, loaded from cdnjs only while adding): title, artist, album artist, album, track and disc, year, genre and the embedded cover. Without tags, folder and file names are used (`Artist/Album/01 Title.mp3`, or `Artist - Title.mp3`). |
| **Your music server** (optional) | Your whole collection on every device: [Navidrome](https://www.navidrome.org) (recommended), [Gonic](https://github.com/sentriz/gonic), [Airsonic-Advanced](https://github.com/airsonic-advanced/airsonic-advanced) or anything else that speaks the open **Subsonic API**. *Library → Connect a Server* asks for its `https://` address, username and password. Only a signed token is kept (md5 of password and salt, as the API defines); the password isn't stored and is never sent. The server's artists, albums, newest and most-played albums, shuffle, search and cover art all show up in StreamBox. |
| [Audius](https://audius.co) | Songs, playlists and artists, published by the artists themselves |
| [Openverse](https://openverse.org) | Creative Commons songs (Jamendo's catalogue) |
| [Internet Archive](https://archive.org/details/etree) | Live concerts (the Live Music Archive) and netlabel albums |
| [SomaFM](https://somafm.com) and [Radio Browser](https://www.radio-browser.info) | Listener-supported and community-listed internet radio; only `https` streams are listed |

**Posters**: everything shows its artwork. Songs from the free sources use the cover their artist, label or station published. Your files use their embedded cover; an album without one gets its **official artwork**, looked up by artist and album in Apple's public catalogue search (`netlify/functions/music-art.mjs`, `/api/music-art`). That lookup returns only the picture's address, and it's saved with the songs so it happens once.

**What's kept, and where**:
- **Favourites** (`sb:music`) sync to the signed-in person's account. Your own files and server songs are kept by their id, never by an address, because a server song's address carries the sign-in token.
- **Playlists** (`sb:music-playlists`), **listening history** (`sb:music-recent`, last 100) and the **server connection** (`sb:music-server`) stay on the device.
- Signing out forgets the server connection.

**On a phone.** Swipe the mini player, or the cover in Now Playing, left or right to skip. The mini player shows Previous, Play/Pause and Next as 48-pixel buttons, and Now Playing's controls are larger on phones. **Play on speakers & TVs** in Now Playing opens AirPlay on iPhone, iPad and Mac (Apple TV, HomePod, AirPlay speakers) or Chromecast from Chrome on Android. Bluetooth speakers, headphones and cars are picked in the phone's settings; they show the song and cover art (sent in the sizes car and watch screens ask for) and their buttons pause and skip. Chart and YouTube Music songs play in YouTube's player, which stops when the screen locks (the player says so), so a queue that mixes them in skips them when the screen is off instead of stopping.

**Player.** One audio element plays everything, so music keeps going with the screen off. The lock screen, Control Center and headphones get the song, its poster and play/pause/next/previous/seek. A mini player stays above the tab bar; tap it for **Now Playing**, which has the poster, a scrubber, controls, ♥, ⋯ and Up Next. Your own files start inside the tap that asked for them, which phones require. Long sessions are fine: your files are read from the device one song at a time.

**How it fits together (for developers).**
- `public/js/music.js`: sources, the Subsonic client, favourites, playlists, history, organising by artist and album, and the player. Its first half is plain logic, tested on its own.
- `public/js/music-local.js`: My Music (IndexedDB stores `tracks`, `files` and `art`; importing; tags).
- `public/js/music-ui.js`: the pages, the ⋯ menu, the mini player and Now Playing.
- `public/css/music.css` and `netlify/functions/music-art.mjs`.
- Tests: `tests/music.test.mjs` and `tests/music-art.test.mjs`.

To add another free source, add an item builder (like `songItem`) and a `data.*` loader in `music.js`, then a shelf or section in `music-ui.js`.

## Why some channels don't play in the app (and what fixes each)

A browser is stricter than VLC. When a channel shows "Channel unavailable", the message now says why:

| Reason shown | Cause | Fix |
|---|---|---|
| `blocked or unreachable (likely CORS)` | the stream's server doesn't allow web pages to read it | the **stream proxy** (below). On Android Chrome and Safari the app also retries with the browser's own HLS player, which doesn't need CORS |
| `HTTP 403` / `HTTP 404` | region-locked, or the channel is offline | none from the app. The channel is hidden on that device for 12 hours; try another |
| `no video after 15s` / `media error` | wrong codec for the browser, or a dead stream | open in VLC |
| (VLC badge) | needs custom headers, or plain `http://` | the stream proxy, or open in VLC |

What the app does to help:
- **Hides what can't play.** The probe (`scripts/probe-streams.mjs`) classifies every channel: *verified* (loads fine), *needs a proxy* (live, but its server sends no CORS header), or *dead* (404). It also **rescues channels**: an `http://` stream whose server answers on `https://` too is switched to https (the app can only play https), and a channel listed with a special user agent or referrer is tried without them, so if it loads anyway it stops being VLC-only. The last run (November 2026) found 8,204 verified, 3,083 that need a proxy and 582 dead; it switched 142 streams to https and cleared 270 from VLC-only. Without a proxy, the Live TV lists show only channels that can play on your device and say how many more need VLC or a proxy. Dead channels are never listed. On phones (iOS/Android) the platform's own HLS player ignores CORS, so those "needs a proxy" channels are offered there.
- **Verified first**, plus a **Verified** chip on Live TV.
- **Playback fallback chain:** direct, then the browser's own HLS player, then your proxy, each only when needed. A CORS block now fails instantly with a plain explanation, a **Set up proxy** button and **Next working channel**.
- **Learns on your device:** channels that fail are hidden for 12 hours (Settings → show them again).
- **Stream proxy** (`proxy/`, see its README): the way to get *every* channel playing inside the app. On a desktop, `npm run proxy` and **Settings → Stream proxy → This computer** is the quickest way to try it.

For a native phone app, wrapping this site with [Capacitor](https://capacitorjs.com) lets it use the phone's own HTTP and HLS player, which ignore CORS entirely.

## Playing VLC-only channels

About 770 channels can't play in a browser: they use plain `http://`, or they need a custom user-agent/referrer. Browsers can't embed VLC or send those headers, so StreamBox hands them to the VLC app:

- **Open in VLC** (iPhone/Android): opens the channel straight in the VLC app. This is automatic when you tap one, unless you turn it off in Settings.
- **Open in VLC (.m3u file):** a playlist that carries each channel's required headers. It uses the share sheet on phones and downloads on a computer. Use it if the direct link fails or on Windows/Mac/Linux.
- **Play this list in VLC** (Live TV and My List pages): exports the current list (up to 3,000 channels) as one `.m3u`.
- **Try in browser anyway** for header-protected https channels that might work without the headers.
- The Live TV **VLC only** chip lists just these channels (turn on *Show channels that only play in VLC* in Settings).

## Notes and limits

- **Some channels only play in VLC.** About 770 channels use plain `http://` or need custom headers. Browsers block both on a secure (https) site. These channels are hidden by default. Turn on **Settings → Show channels that only play in VLC** to list them (see *Playing VLC-only channels*).
- **Geo-blocking:** SKY Racing only plays from Australia. Many other channels are region-locked too. If a stream fails, the player shows an error and offers the next channel.
- Free IPTV channels go up and down all the time. A channel that's offline today may work tomorrow.

## Run locally

```bash
cd public && python3 -m http.server 8080
# open http://localhost:8080
```

## Movies

The **Movies** tab includes 13 curated collections from [KiduyuTv](https://github.com/kiduyu-klaus/KiduyuTv_final), bundled in `public/data/movies.json`, plus 14 live TMDB catalogues: **Popular Movies**, **Now Playing in Cinemas** (Australian release region), **Coming Soon** (Australian release region), **Top Rated Movies**, **Australian Movies**, **British Cinema**, **Action & Adventure**, **Comedy Movies**, **Horror Movies**, **Science Fiction & Fantasy**, **Documentary Movies**, **Animation Movies**, **Family Movies**, and **Classic Cinema** (released before 1990, with a minimum vote-count filter). Each catalogue has its own **See all** page and page-by-page loading; each shelf caches locally for 15 minutes. Existing curated collections, search, My List, Continue Watching and playback cards remain unchanged. TMDB records map to the StreamBox movie shape (`id`, `name`, `overview`, `year`, `releaseDate`, `vote`, plus optional `genres` and `posterUrl`); a missing poster leaves the existing generated poster tile in place. TV entries and adult titles are excluded. This is a **$0-budget** integration: it uses your existing TMDB API key and free Netlify Functions allowance, with no paid catalogue subscriptions, paid hosting, or new infrastructure. Wikidata can be explored later as an optional free supplemental metadata source. TMDB metadata and artwork do not grant streaming rights; only existing authorised playback links are retained.

Open a movie and tap **Play** to load a video provider inside StreamBox. **Source** switches between VidLink, MoviesAPI, Videasy and VidNest, using the movie URL templates declared by KiduyuTv. Detected missing titles, video errors and stalled playback advance to the next untried source. **Try next source** lets you report an unavailable player manually; **Retry sources** appears after the list is exhausted. The updated companion helper (v1.1+) observes cross-origin native video failures and requests autoplay once when ready; browser policies may still require pressing Play. Paused/seeking videos are preserved. VidLink also supplies progress events directly; other providers require the helper for automatic detection. An unsupported nested player requires manual switching. **Playing** is shown only when video time advances. **Open source** opens the selected provider in another tab if it cannot be embedded. These are external services: availability varies by title, region and browser, and a catalog entry does not guarantee a working video. StreamBox does not host film files. Playback position inside a provider is controlled by that provider.

**TMDB setup.** In Netlify, open **Site configuration → Environment variables** and add `TMDB_API_KEY` with your TMDB API v3 read-access key, then redeploy. The key is read only by `netlify/functions/movies.mjs` and is not sent to browsers. The endpoint is `/api/movies?category=popular&page=1`; it also accepts `top_rated`, `now_playing` and `upcoming`. Responses are CDN-cached for one hour and browser-cached for 15 minutes. HTTP 429 responses include `Retry-After`; temporary errors do not replace the bundled or previously cached catalogue. Artwork continues to use the app's existing TMDB artwork client and its Settings key.

To regenerate the catalog, run `npm run build:movies`. The importer fetches the pinned upstream revision recorded in the script and catalog; normal site builds use the bundled catalog. For a local checkout of that revision, run `node scripts/build-movies.mjs --source /path/to/KiduyuTv_final`.

## Free Classics

**Movies → Free Classics** (`#classics`, a banner at the top of the Movies page) adds hundreds of complete feature films that are in the **public domain**, from the [Internet Archive](https://archive.org/details/feature_films): shelves for Most Watched, Comedy, Film Noir & Crime, Sci-Fi & Horror, Silent Films, Westerns, Adventure, and Mystery & Thrillers (each "See all" shows up to 120), plus search. A film's page has its poster, year, length and description.

- **Only public domain:** every search asks the Archive for films it marks with a public-domain licence, so nothing else is listed. Old adult exploitation reels are left out.
- **Plays in StreamBox's own player** (not someone else's embedded player): resume where you left off, full screen and the AirPlay button all work. Each film offers the full-quality file and a smaller one that saves mobile data.
- The code is `public/js/classics.js` and `public/css/classics.css`, with tests in `tests/classics.test.mjs`. No key is needed.

## Automatic movie updates

StreamBox checks for new movies whenever it opens and every 24 hours while it stays open. Returning to the app checks whether an update is due; reconnecting retries immediately. **Settings → Movie updates → Check for new movies** runs a manual check and shows the result.

Updates check the latest KiduyuTv revision and fetch its 13 collections from that exact revision. Unchanged lists are downloaded at most once per UTC day, so newly released entries can appear even without a new upstream commit. The existing Movy metadata service supplies up to 60 recently released films per check, shown in **New Movies** on Home and in Movies. This collection retains up to 1,000 titles; the Movy tab still provides its full paginated catalog.

The catalog is cached on the device for offline browsing. Existing curated titles and saved movie bookmarks are retained. Failed sources retry after an hour without discarding the available catalog; if device storage is unavailable, updates remain available for that session. Offline browsing does not make external videos available offline, and new catalog entries still depend on provider playback availability.

The app cannot reliably check while it is closed. Opening it again catches up; no redeploy is required for these device updates.

## Where to Stream

**Browse by Streaming Service** on Home is a scrollable row of service logos (Netflix, Prime Video, Disney+, Apple TV+, Max, Hulu, plus the extra services listed in `CUSTOM` in `public/js/watch-providers.js`, such as Paramount+, Peacock, Stan, BINGE, Crunchyroll, BritBox and Tubi). Only services that operate in the chosen region are shown. Tapping one opens the Movy catalog filtered to that service, with Stream / Rent / Buy chips; the same logo row appears above the Movy Movies and TV Shows catalogs.

Every Movy movie and show page has an **Available on Movy’s Partner Services** card. Offers are grouped as Stream (subscription), Free, With ads, Rent and Buy, each with the service’s logo, an access badge, a picture-quality badge (the best the service offers) and a **Watch Now** link that opens the service. A price badge appears when the data includes a price; TMDB’s provider data does not, so it is normally hidden. The card also links to the in-app Movy Browser box.

The region picker (on Home and on the card) starts at the browser’s locale and is remembered. Data comes from the TMDB-compatible service Movy already uses (`/watch/providers`, powered by JustWatch).

When a title is on no tracked service in the region, the card shows a **Notify Me When Available** toggle. Alerts are kept on the device and, when signed in, saved to the account (`/api/watch-alerts`, Netlify Blobs). Home checks them every few hours and shows a notice that opens the title once it arrives.

## Movy and protected Vidy playback

The **Movy** tab brings the public Movy catalogs into StreamBox: movies, TV shows, anime and the 4K library. Search, genres, sorting and pagination fetch live metadata; details include TV seasons and anime episodes. Titles can be saved to My List. The 4K search filters the current page; movie/TV APIs limit browsing to 500 pages. Anime starts with trending/airing titles and offers search and genres. Two upstream anime genres with unavailable endpoints are omitted.

Catalog pages use StreamBox controls and local title artwork, without loading Movy's page scripts. Metadata comes from Movy's public services (including TMDB-compatible identifiers), with AniList used to map anime playback IDs. Film files are streamed by external providers, not copied into this repository. Availability and successful playback depend on those providers.

Movy catalog and title pages offer a direct **Download playback helper** ZIP link and installation instructions. The installation page also provides the supplied v1.0 manifest, rules and README as individual reference downloads; the complete v1.1+ ZIP includes all required scripts.

**Browser box (no helper needed).** The Movy section embeds an in-app browser panel — address bar, back/forward/reload/home, a **Find a working server** button and a **Fullscreen** button — restricted to Movy and its playback providers (movy.sx, vidy.st, vidlink.pro, moviesapi.to, videasy.net, vidnest.fun). Open it from any Movy catalog or title page ("Open in Browser box"), or from the player when protection is missing. When you open or navigate to a title page, the box automatically searches the playback servers (Vidy, VidLink, Vidnest, Videasy, MoviesAPI) for one that actually plays the video before it plays; it skips servers that report unavailable and stops at the first working one ("server found" in the toolbar). Fullscreen expands the whole box using the browser's Fullscreen API and exits with the same button or Esc. The box forwards playback-state messages from the helper when installed, so the toolbar shows Playing/Paused/Ready like the main player.

**Automatic helper setup.** "Set up helper & auto-play" on Movy pages (and on the player's protection message) opens a wizard: one-click helper download, copy/open of `chrome://extensions` or `edge://extensions`, Developer mode and Load unpacked steps, then a live detection loop that polls every couple of seconds. When the helper is detected, the page flips to **Playback protection active** and the picked movie or episode starts by itself — no reload. Title pages also keep checking in the background, so a helper installed while browsing activates without a reload. Browsers do not allow a web page to install extensions unattended, so the three manual steps remain, but everything after them is automated.

**Vidy Play requires the companion Chrome/Edge desktop extension (v1.1+).** In the app, open **Download & install playback protection**, download and extract the archive, enable Developer mode in `chrome://extensions` or `edge://extensions`, and choose **Load unpacked**. Select the extracted folder containing `manifest.json`, then reload StreamBox. See [extension instructions](browser-extension/README.md) for custom domains and supported browsers.

The extension blocks known advertising hosts, popups and top-level diversions originating from Movy/Vidy and the four movie providers while allowing playback API/media/subtitle traffic. Its observer reports playback state locally to help find a working source. Movy movies try Vidy followed by those four movie sources; TV/anime retain their Vidy embeds. Vidy rejects iframe sandboxing. The app therefore checks the extension before enabling Play and again before opening a player. These bounded rules cannot guarantee blocking every future ad or an ad embedded in a video. Desktop Chrome/Edge is supported; mobile browsers without extension support can browse the catalog but cannot use protected Vidy playback.

Run `npm test` for catalog validation, stale-request cancellation and protection component checks. These checks do not prove external video playback or replace installing and testing the extension in a supported browser.

After editing the extension, run `npm run build:extension` (Python 3 standard library) to refresh the downloadable ZIP served by the app.

## Australian channel directory

**Home → Australia** or **Live TV → Australia** lists all 391 entries from [WebGrab+Plus’s OzTiVo configuration](https://github.com/awiouy/webgrabplus/blob/master/config/siteini.pack/Australia/oztivo.net.channels.xml), including regional feeds and historical names. Search by name, region or guide ID and download the imported directory.

This source contains channel names and guide IDs, with no video URLs or programme schedules. Entries display **Stream not supplied** until a bundled or added playlist has a stream with an exact matching `tvg-id` (the entry’s guide ID or site ID). The app does not infer regional streams from similar names. Add M3U playlists and a separate XMLTV schedule through Settings. Existing stream/proxy/VLC handling applies to matched streams.

The source XML is bundled in `channel-sources/`, pinned to upstream commit `30c4f48f5b92d699d189133fcc8de4f4db952177`. Run `npm run build:australia` (Python 3 standard library) to regenerate `public/data/australia.json`; site builds retain this bundled directory.

## Pay TV & Kayo

**Pay TV** in the top bar (or **Live TV → Australia → Pay TV**) lists Australia's subscription channels with the numbers they have on a Foxtel iQ box:

**Featured Foxtel** groups Comedy, Lifestyle, Showcase, FOX8, Fox Sports 501–507, ESPN and ESPN2 without duplicating their directory entries. Search accepts labels like “Fox Sports 501” and “ESPN 2” as well as the channel names shown in the directory.

- **Foxtel**: 101–151 entertainment, 400–415 movies, 500–591 sport (Fox Sports 500–507, ESPN 509–510, Main Event 521, Sky Racing 522–528, Racing.com 529, Fox Sports Ultra HD 591), 103–658 news, 717 kids, 801–816 music.
- **Kayo**: the 14 live channels Kayo carries — Fox Sports News, Fox Cricket, Fox League, Fox Sports 503/506/507, Fox Footy, ESPN, ESPN2, Main Event, Racing.com and beIN SPORTS 1–3. Fox Sports 505 is Foxtel-only, so it has no Kayo badge.
- **beIN SPORTS 1–3**: on Kayo Premium since 25 November 2026, and on Foxtel Sports from 8 December 2026.
- **BINGE, Stan Sport and Fetch** appear as services: BINGE carries 40+ live Foxtel channels, Stan Sport is live events with no linear channels, Fetch has 30+ included channels.

These channels are encrypted and subscription-only. Every entry links to the provider's own app or website — **StreamBox stores no stream addresses for them, and does not link to unauthorised restreams**. That is deliberate: a restream of Foxtel or Kayo is piracy, the addresses die constantly, and they would put the site (and everyone signed in to it) at risk. The directory is the useful part — knowing which service has which channel, and which number it is on.

Data: `channel-sources/paytv-au.json` (hand-maintained, with the date it was last checked) is validated and copied to `public/data/paytv-au.json` by `npm run build:paytv`. The build fails on a duplicate channel number, an unknown category or provider, or a provider link that is not `https`. `tests/paytv.test.mjs` checks the same rules plus the Kayo channel list, and that no stream address can appear in the file.

Channel numbers change when Foxtel reshuffles its line-up. Update the source JSON (and the `updated` date) when they do; nothing else needs to change.
