/**
 * Assert-based smoke test: no browser, no Host. Run with
 * `node test/smoke.mjs` from the package directory.
 */
import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import { EventEmitter } from 'node:events';
import { copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mock } from 'node:test';
import { pathToFileURL } from 'node:url';

// ---------------------------------------------------------------- Host half
const fixtureDir = mkdtempSync(join(tmpdir(), 'youth-mode-smoke-'));
process.once('exit', () => rmSync(fixtureDir, { recursive: true, force: true }));
const audioDir = join(fixtureDir, 'audio');
const hostPath = join(fixtureDir, 'index.mjs');
const trackName = 'test-track.wav';
const track = Buffer.from('524946462600000057415645666d74201000000001000100401f0000803e00000200100064617461020000000000', 'hex');
mkdirSync(audioDir);
copyFileSync(new URL('../index.js', import.meta.url), hostPath);
writeFileSync(join(audioDir, trackName), track);
const routes = new Map();
const hostCtx = {
  effect: (factory) => factory(),
  connection: {
    fetch: {
      register: (route) => {
        routes.set(route.path, route);
        return () => {};
      },
    },
  },
};

const host = await import(pathToFileURL(hostPath));
host.apply(hostCtx, {
  tracks: [trackName],
  inChars: 24,
  outChars: 120,
  volume: 0.45,
  mode: 'auto',
});

const route = routes.get('/api/youth-mode-bgm');
assert.ok(route, 'host registers the BGM route');
assert.deepEqual(route.methods, ['GET', 'HEAD']);

const configResponse = await route.fetch(new Request('http://127.0.0.1/api/youth-mode-bgm?config=1'));
assert.equal(configResponse.status, 200);
const config = await configResponse.json();
assert.equal(config.tracks.length, 1, 'one configured track');
assert.equal(config.tracks[0].name, trackName);
assert.equal(config.tracks[0].path, undefined, 'track paths never reach the browser');
assert.equal(config.inChars, 24);

const audioResponse = await route.fetch(new Request('http://127.0.0.1/api/youth-mode-bgm?track=0'));
assert.equal(audioResponse.status, 200);
assert.equal(audioResponse.headers.get('content-type'), 'audio/wav');
const body = Buffer.from(await audioResponse.arrayBuffer());
assert.deepEqual(body, track, 'streams the complete file');

const missing = await route.fetch(new Request('http://127.0.0.1/api/youth-mode-bgm?track=9'));
assert.equal(missing.status, 404);

host.apply(hostCtx, { tracks: ['missing.wav', trackName] });
const reordered = routes.get('/api/youth-mode-bgm');
const stableUrl = new URL('http://127.0.0.1/api/youth-mode-bgm');
stableUrl.searchParams.set('key', config.tracks[0].key);
const stable = await reordered.fetch(new Request(stableUrl, { method: 'HEAD' }));
assert.equal(stable.status, 200);
assert.equal(stable.headers.get('content-length'), String(track.length), 'the same key selects the same file after reordering');
assert.equal((await reordered.fetch(new Request('http://127.0.0.1/api/youth-mode-bgm'))).status, 404);

// The directory marker stays in fresh checkouts and must be ignored by the scanner.
writeFileSync(join(audioDir, '.gitkeep'), '');
host.apply(hostCtx, {});
const scanned = routes.get('/api/youth-mode-bgm');
const scannedConfig = await (await scanned.fetch(new Request('http://127.0.0.1/api/youth-mode-bgm?config=1'))).json();
assert.deepEqual(scannedConfig.tracks.map(({ name }) => name), [trackName], 'empty tracks scans audio files only');

const folderRoute = routes.get('/api/youth-mode-bgm/open-folder');
assert.deepEqual(folderRoute.methods, ['POST']);
const opener = mock.method(childProcess, 'spawn', () => {
  const child = new EventEmitter();
  child.unref = () => {};
  queueMicrotask(() => child.emit('spawn'));
  return child;
});
syncBuiltinESMExports();
try {
  // DSH checks the real Origin before dispatching with a synthetic request URL.
  const origin = 'http://127.0.0.1:54306';
  const request = (headers) => new Request(`http://dsh.internal${folderRoute.path}?path=/other`, { method: 'POST', headers });
  const action = { 'x-youth-mode-action': 'open-folder' };
  assert.equal((await folderRoute.fetch(request({ origin }))).status, 403);
  assert.equal(opener.mock.callCount(), 0);
  const supported = ['darwin', 'linux', 'win32'].includes(process.platform);
  assert.equal((await folderRoute.fetch(request({ ...action, origin }))).status, supported ? 204 : 501);
  if (supported) {
    assert.deepEqual(opener.mock.calls[0].arguments[1], [realpathSync(audioDir)], 'the browser cannot choose a different path');
    assert.equal((await folderRoute.fetch(request(action))).status, 204, 'the desktop proxy omits Origin');
  }
} finally {
  opener.mock.restore();
  syncBuiltinESMExports();
}

// -------------------------------------------------------------- Client half
let registered;
globalThis.window = {
  __ModuleLoader__: {
    load: (module) => {
      registered = module;
    },
  },
};
globalThis.localStorage = { getItem: () => null, setItem: () => {} };

await import('../client.js');
assert.equal(registered.id, '@local/youth-mode');
assert.equal(typeof registered.factory, 'function');

const React = {
  createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
  Fragment: Symbol('fragment'),
  useCallback: (fn) => fn,
  useEffect: () => {},
  useId: () => 'youth-playlist-test',
  useMemo: (fn) => fn(),
  useRef: (value) => ({ current: value }),
  useState: (value) => [typeof value === 'function' ? value() : value, () => {}],
  useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot(),
};
const require = (id) => {
  if (id === 'react') return React;
  throw new Error(`unexpected module ${id}`);
};

const client = registered.factory(require);
assert.ok(client.inject.includes('slots'));

const slotRegistrations = [];
const clientSource = { getSnapshot: () => ({ entries: [] }), subscribe: () => () => {} };
const clientCtx = {
  effect: (factory) => factory(),
  locale: {
    register: () => () => {},
    bind: () => (key) => key,
  },
  slots: {
    inject: (owner, factory) => factory(),
    register: (options, component) => {
      slotRegistrations.push({ options, component });
      return () => {};
    },
  },
  sessions: {
    binding: () => ({ eventSource: clientSource }),
  },
};
client.apply(clientCtx);

const { summarize, playbackActivity, updateMeterBand, spectrumTarget, shellFlights, shellCommands, shellLabel, formatTrackTime, nextTrack } = client.__test;
assert.equal(formatTrackTime(0), '0:00');
assert.equal(formatTrackTime(57.99), '0:57');
assert.equal(formatTrackTime(274), '4:34');
assert.equal(formatTrackTime(3605), '1:00:05');
const playlist = [{ id: 0, key: 'first' }, { id: 1, key: 'second' }];
assert.equal(nextTrack([], null), undefined);
assert.equal(nextTrack(playlist, null), playlist[0]);
assert.equal(nextTrack(playlist, 'first'), playlist[1]);
assert.equal(nextTrack(playlist, 'second'), playlist[0]);

const band = { level: 0, peak: 0, holdUntil: 0 };
updateMeterBand(band, 12, 0, 40);
assert.deepEqual(band, { level: 12, peak: 12, holdUntil: 120 }, 'a hit lifts the bar and cap immediately');
updateMeterBand(band, 2, 100, 100);
assert.ok(band.level < 5 && band.peak === 12, 'the bar falls promptly while the cap holds');
updateMeterBand(band, 2, 220, 120);
assert.ok(band.level === 2 && band.peak < 11 && band.peak > 9, 'the cap starts falling after 120 ms');
updateMeterBand(band, 14, 240, 20);
assert.ok(band.level === 14 && band.peak === 14 && band.holdUntil === 360, 'a louder hit resets the cap');

const bassBand = { level: 0, peak: 0, holdUntil: 0 };
let meterTime = 0;
function sampleBass(decibels) {
  meterTime += 20;
  updateMeterBand(bassBand, spectrumTarget(bassBand, decibels, 0, 20), meterTime, 20);
  return bassBand.level;
}
assert.equal(sampleBass(-Infinity), 0, 'silent FFT bins stay unlit');
for (let frame = 0; frame < 100; frame += 1) sampleBass(-24);
for (let beat = 0; beat < 8; beat += 1) {
  const before = sampleBass(-24);
  const hit = sampleBass(-18);
  assert.ok(hit - before >= 7, 'each kick clears seven segments even over loud sustained bass');
  for (let frame = 0; frame < 12; frame += 1) sampleBass(-24);
  assert.ok(bassBand.level <= 4, 'the bar drops before the next kick');
}

assert.equal(shellLabel(JSON.stringify({ command: 'git status' })), '$ git status');
assert.equal(shellLabel({ command: '  npm test --private-value' }), '$ npm test');
assert.equal(shellLabel({ command: 'curl https://example.com/private' }), '$ curl');
assert.equal(shellLabel({ command: 'ls -la /private' }), '$ ls -la');
assert.equal(shellLabel({ command: 'set -euo pipefail\nnpm run build' }), '$ npm run build');
assert.equal(shellLabel({ command: 'npm run internal-secret' }), '$ npm run');
assert.equal(shellLabel({ command: 'git\nstatus' }), '$ git');
assert.equal(shellLabel({ command: '<script>unknown</script>' }), '$ bash');
assert.equal(shellLabel('{invalid'), '$ bash');
assert.equal(shellLabel({ command: 'git add -- client.js package.json' }), '$ git add client.js package.json');
assert.equal(shellLabel({ command: 'git add ./private-client.js' }), '$ git add');
assert.equal(shellLabel({ command: 'git diff -- package.json --check' }), '$ git diff package.json');
assert.equal(shellLabel({ command: 'git branch status' }), '$ git branch');
assert.equal(shellLabel({ command: 'npm view test' }), '$ npm view');
assert.equal(shellLabel({ command: 'gh api release' }), '$ gh api');
assert.equal(shellLabel({ command: 'gh run view 1234' }), '$ gh run view');
assert.equal(shellLabel({ command: 'git diff --check' }), '$ git diff --check');
assert.equal(shellLabel({ command: 'git status -sb' }), '$ git status -sb');
assert.equal(shellLabel({ command: 'set -euo pipefail; node --check client.js' }), '$ node --check client.js');
assert.equal(shellLabel({ command: 'npm run pack:release' }), '$ npm run pack:release');
assert.equal(shellLabel({ command: 'ACCESS_TOKEN=private git status -sb' }), '$ git status -sb');
assert.equal(shellLabel({ command: "python3 - <<'PY'\nsecret = 123\nPY" }), '$ python3 -');
assert.equal(shellLabel({ command: 'curl -fsSL -H "Authorization: Bearer private" https://example.com/private' }), '$ curl -fsSL');
const shellCall = (name, command) => ({ type: 'event', event: { type: 'tool/call', data: { name, arguments: JSON.stringify({ command }) } } });
const calls = ['pwd', 'ls', 'npm test', 'git status'].map((command) => shellCall('bash', command));
assert.deepEqual(shellCommands([]), []);
assert.deepEqual(shellCommands([...calls, shellCall('read', 'cat')]), ['$ ls', '$ npm test', '$ git status']);
assert.deepEqual(shellCommands([...calls, shellCall('read', 'cat')], 1), ['$ git status']);

assert.deepEqual(shellFlights([shellCall('read', 'private')]), []);
assert.deepEqual(shellFlights([shellCall('bash', 'pwd')]), Array(5).fill('$ pwd'));
assert.deepEqual(shellFlights(calls), ['$ git status', '$ npm test', '$ ls', '$ pwd', '$ git status']);

const turnStart = { type: 'event', event: { type: 'turn/start' } };
const turnEnd = { type: 'event', event: { type: 'turn/end' } };
const liveText = { type: 'transient', event: { type: 'assistant/live-chunk', data: { chunk: { type: 'text-delta', text: 'hello' } } } };
const liveTool = { type: 'transient', event: { type: 'assistant/live-chunk', data: { chunk: { type: 'tool-call-delta' } } } };
const toolCall = { type: 'event', event: { type: 'tool/call' } };
assert.deepEqual(summarize([turnStart, liveText]), { running: true, turnText: 5, sawTool: false });
assert.deepEqual(summarize([turnStart, liveTool]), { running: true, turnText: 0, sawTool: true });
assert.deepEqual(summarize([turnStart, toolCall, turnEnd]), { running: false, turnText: 0, sawTool: true });
assert.deepEqual(summarize([turnStart, toolCall, liveText, turnEnd, turnStart]), { running: true, turnText: 0, sawTool: false });

const thresholds = { inChars: 8, outChars: 5 };
let activity = null;
function act({ auto = true, draft = '', sending = false, running = false, sawTool = false, turnText = 0, playing = false } = {}) {
  activity = playbackActivity(activity, { auto, draft, sending, running, sawTool, turnText }, thresholds, playing);
  return activity.action;
}
assert.equal(act(), null, 'opening an idle conversation does not start Auto');
assert.equal(act({ draft: 'short' }), null);
assert.equal(act({ draft: 'long draft' }), 'draft');
assert.equal(act({ draft: 'long draft', sending: true }), null);
assert.equal(act(), null, 'an accepted send clears the draft before the turn starts');
assert.equal(act({ running: true }), 'turn', 'a qualifying draft carries playback into the submitted turn');
assert.equal(act(), 'stop');
assert.equal(act({ auto: false, draft: 'manual input', running: true, sawTool: true }), null);
assert.equal(act({ auto: false, playing: true }), null, 'a finished turn leaves manual playback alone');
assert.equal(act({ playing: true }), 'stop', 'returning to Auto while idle fades manual playback');
assert.equal(act({ running: true, turnText: 4 }), null);
assert.equal(act({ running: true, turnText: 5 }), 'turn');
assert.equal(act({ running: true }), 'turn', 'gaps in model output do not fade a qualifying turn');
assert.equal(act({ auto: false, running: true }), null, 'manual pause releases the current turn');
assert.equal(act({ auto: false, running: true, sawTool: true }), null, 'tool activity respects manual pause');
assert.equal(act({ running: true, sawTool: true }), 'turn', 'turning Auto back on can rejoin the current turn');
assert.equal(act(), 'stop');

assert.equal(slotRegistrations.length, 1, 'registers only the music dock');
const [dock] = slotRegistrations;
assert.equal(dock.options.name, 'conversation.input.dock');
assert.ok(dock.options.order < 0, 'music sits above the built-in task dock');
assert.equal(dock.options.inject('session').source, clientSource);

// Render once with stub hooks: a component that throws blanks the slot entry.
function collect(node, output) {
  if (node === null || node === undefined || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const child of node) collect(child, output);
    return;
  }
  if (node.type === React.Fragment) {
    collect(node.children, output);
    return;
  }
  output.push(node);
  collect(node.children, output);
}
const dockNodes = [];
collect(dock.component({ ...dock.options.inject('session'), useInput: (select) => select({ draft: 'x'.repeat(30) }) }), dockNodes);
const player = dockNodes.find((node) => node.props.className === 'ym-player');
assert.equal(player.children[0].children[0], 'Auto');
assert.equal(player.children[0].props['aria-pressed'], true);
assert.equal(player.children[1].props['aria-label'], 'bgm.openFolder');
assert.equal(player.children[2].props.className, 'ym-playback');
const trackTrigger = dockNodes.find((node) => node.props.className === 'ym-track');
const mode = dockNodes.find((node) => node.props.className === 'ym-track-mode');
assert.equal(trackTrigger.props['aria-describedby'], mode.props.id);
assert.equal(mode.children[0], 'Auto');
assert.equal(dockNodes.find((node) => node.props.className === 'ym-track-time').props.hidden, true);
assert.equal(dockNodes.find((node) => node.type === 'progress').props['aria-label'], 'bgm.progress');
const slider = dockNodes.find((node) => node.type === 'input' && node.props.type === 'range');
assert.ok(slider, 'playlist contains a native volume slider');
assert.equal(slider.props.value, 45, 'volume starts at the default before config arrives');
assert.ok(dockNodes.some((node) => node.type === 'label' && node.props.htmlFor === slider.props.id));
const shellField = dockNodes.find((node) => node.props.className === 'ym-shell-trail');
assert.equal(shellField.type, 'div');
assert.equal(shellField.props['aria-hidden'], true);
assert.equal(shellField.children[0].children[0], '$ _');

const useState = React.useState;
const getItem = localStorage.getItem;
try {
  localStorage.getItem = (key) => key === 'youth-mode.bgm.mode' ? 'off' : null;
  let firstState = true;
  const pausedClient = registered.factory((id) => ({
    ...require(id),
    useState: (value) => {
      if (!firstState) return useState(value);
      firstState = false;
      return [{ tracks: playlist.map((item) => ({ ...item, name: `${item.key}.wav` })) }, () => {}];
    },
  }));
  pausedClient.apply(clientCtx);
  const pausedDock = slotRegistrations.at(-1);
  const pausedNodes = [];
  const pausedProps = pausedDock.options.inject('session');
  const pausedSource = { ...pausedProps.source, getSnapshot: () => ({ entries: calls }) };
  collect(pausedDock.component({ ...pausedProps, source: pausedSource }), pausedNodes);
  assert.equal(pausedNodes.find((node) => node.props.className === 'ym-auto').props['aria-pressed'], false);
  assert.equal(pausedNodes.find((node) => node.props.className === 'ym-track-mode').children[0], 'bgm.manual');
  const playButton = pausedNodes.find((node) => node.props.className === 'ym-meter-play');
  assert.equal(playButton.type, 'button');
  assert.equal(playButton.props['aria-label'], 'bgm.play');
  assert.equal(typeof playButton.props.onClick, 'function');
  const meterLayers = pausedNodes.find((node) => node.props.className === 'ym-meter').children;
  assert.deepEqual(meterLayers.map(({ props }) => props.className), ['ym-spectrum', 'ym-shell-trail', 'ym-meter-state']);
  assert.equal(meterLayers[1].props['data-flight'], undefined);
  assert.equal(pausedNodes.filter(({ props }) => props.className === 'ym-shell-command').length, 5);
} finally {
  localStorage.getItem = getItem;
}

console.log('smoke: ok');
