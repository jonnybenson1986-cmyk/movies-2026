#!/usr/bin/env node
/**
 * Probe secure, playable channels embedded in public/js/paytv.js.
 * Checks playlist reachability and one media segment per channel; HTTP and unavailable entries are reported as skipped.
 * Run: npm run test:paytv
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const input = path.join(root, 'public/js/paytv.js');
const timeoutMs = Number(process.env.PAYTV_TIMEOUT_MS || 15000);
const concurrency = Math.max(1, Number(process.env.PAYTV_CONCURRENCY || 8));

const source = await fs.readFile(input, 'utf8');
const start = source.indexOf('const channels = ') + 'const channels = '.length;
const end = source.indexOf('];\\n  // Secure pages', start) + 1;
if (start < 'const channels = '.length || end <= start) {
  throw new Error('Could not find the embedded Pay TV channel list in ' + input);
}
const allChannels = JSON.parse(source.slice(start, end));
const channels = allChannels.filter(c => !c.unavailable && typeof c.url === 'string' && c.url.startsWith('https://'));
const skipped = allChannels.length - channels.length;
if (!channels.length) {
  console.error('No secure playable channels found in', input);
  process.exit(1);
}

async function request(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      redirect: 'follow',
      signal: controller.signal,
      headers: { 'User-Agent': 'StreamBox-PayTV-Stream-Tester/1.0', ...(options.headers || {}) },
      ...options,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function probe(channel) {
  const result = {
    name: channel.name,
    url: channel.url,
    playlistStatus: 'FAIL',
    segmentStatus: 'NOT_TESTED',
    httpStatus: null,
    segmentHttpStatus: null,
    detail: '',
  };

  try {
    const response = await request(channel.url);
    result.httpStatus = response.status;
    if (!response.ok) {
      result.detail = `Playlist HTTP ${response.status}`;
      await response.body?.cancel();
      return result;
    }

    const text = await response.text();
    if (!text.includes('#EXTM3U')) {
      result.detail = 'Response is not an M3U8 playlist';
      return result;
    }
    result.playlistStatus = 'PASS';

    // Resolve a variant playlist first if this is a master playlist.
    const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    let mediaPlaylistUrl = channel.url;
    const variantLine = lines.find((line, index) =>
      line.startsWith('#EXT-X-STREAM-INF') && lines.slice(index + 1).find(x => !x.startsWith('#'))
    );
    if (variantLine) {
      const index = lines.indexOf(variantLine);
      const variantPath = lines.slice(index + 1).find(x => !x.startsWith('#'));
      if (variantPath) {
        const variantUrl = new URL(variantPath, channel.url).href;
        const variantResponse = await request(variantUrl);
        if (!variantResponse.ok) {
          result.detail = `Master playlist loaded; variant HTTP ${variantResponse.status}`;
          await variantResponse.body?.cancel();
          return result;
        }
        const variantText = await variantResponse.text();
        if (!variantText.includes('#EXTM3U')) {
          result.detail = 'Variant URL did not return an M3U8 playlist';
          return result;
        }
        mediaPlaylistUrl = variantUrl;
        result.detail = 'Master and variant playlists loaded';
        var mediaText = variantText;
      }
    }

    const playlistText = typeof mediaText === 'string' ? mediaText : text;
    const segmentPath = playlistText.split(/\r?\n/)
      .map(line => line.trim())
      .find(line => line && !line.startsWith('#') && !/^https?:\/\//i.test(line) ? true : line && /^https?:\/\//i.test(line));
    if (!segmentPath) {
      result.detail = result.detail || 'Playlist loaded but contains no media segment URL';
      return result;
    }

    const segmentUrl = new URL(segmentPath, mediaPlaylistUrl).href;
    const segmentResponse = await request(segmentUrl, {
      headers: { Range: 'bytes=0-1023' },
    });
    result.segmentHttpStatus = segmentResponse.status;
    await segmentResponse.body?.cancel();

    if (segmentResponse.ok || segmentResponse.status === 206) {
      result.segmentStatus = 'PASS';
      result.detail = result.detail || 'Playlist and first media segment responded';
    } else {
      result.detail = `Playlist loaded; media segment HTTP ${segmentResponse.status}`;
    }
  } catch (error) {
    result.detail = error?.name === 'AbortError'
      ? `Timed out after ${timeoutMs}ms`
      : String(error?.cause?.code || error?.message || error);
  }
  return result;
}

const results = new Array(channels.length);
let next = 0;
async function worker() {
  while (true) {
    const index = next++;
    if (index >= channels.length) return;
    results[index] = await probe(channels[index]);
    const r = results[index];
    console.log(`[${index + 1}/${channels.length}] ${r.playlistStatus === 'PASS' && r.segmentStatus === 'PASS' ? 'PASS' : 'FAIL'}  ${r.name} — ${r.detail}`);
  }
}

await Promise.all(Array.from({ length: Math.min(concurrency, channels.length) }, worker));

const passed = results.filter(r => r.playlistStatus === 'PASS' && r.segmentStatus === 'PASS').length;
const playlistOnly = results.filter(r => r.playlistStatus === 'PASS' && r.segmentStatus !== 'PASS').length;
const failed = results.length - passed - playlistOnly;
const report = {
  testedAt: new Date().toISOString(),
  total: results.length,
  passed,
  playlistOnly,
  failed,
  results,
};
const reportPath = process.env.PAYTV_REPORT || path.join(root, 'paytv-stream-test-results.json');
await fs.writeFile(reportPath, JSON.stringify(report, null, 2) + '\\n');
console.log('\\nPay TV stream test summary');
console.log(`Tested: ${report.total} | Skipped (HTTP/unavailable): ${skipped} | Full pass: ${passed} | Playlist only: ${playlistOnly} | Failed: ${failed}`);
console.log(`Detailed report: ${path.relative(root, reportPath)}`);
if (failed > 0 || playlistOnly > 0) process.exitCode = 1;
