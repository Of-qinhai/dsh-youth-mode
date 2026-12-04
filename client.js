/**
 * Browser half of the youth-mode bundle.
 *
 * Adds a music player above the conversation composer with activity-driven BGM.
 */
window.__ModuleLoader__.load({
  id: '@local/youth-mode',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } = React;

    const NS = 'youth-mode';
    const API = '/api/youth-mode-bgm';
    const MODE_KEY = 'youth-mode.bgm.mode';
    const VOLUME_KEY = 'youth-mode.bgm.volume';
    const SHELL_TRAIL_MS = 3900;
    const SHELL_LANES = [0.09, 0.68, 0.38];
    // Keep the audio element and track position across dock remounts.
    const bgm = { audio: null, graph: null, loaded: false, trackName: '', trackId: null };
    const PLAYLIST_REFRESH_MS = 10000;
    const SPECTRUM_BANDS = 28;
    const SPECTRUM_LEVELS = 14;
    const BASS_BANDS = 7;
    const SPECTRUM_FLOOR_DB = -78;
    const PEAK_HOLD_MS = 120;
    const PEAK_FALL_PER_SECOND = 18;
    const BAR_FALL_PER_SECOND = 112;
    const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';
    const EMPTY_SNAPSHOT = Object.freeze({ entries: [], revision: 0, change: { kind: 'replace', entries: [] }, hasMore: false });
    const EMPTY_SOURCE = {
      getSnapshot: () => EMPTY_SNAPSHOT,
      subscribe: () => () => {},
    };

    const ZH = {
      'bgm.progress': '歌曲播放进度',
      'bgm.standby': '待机',
      'bgm.manual': '手动',
      'bgm.muted': '已静音',
      'bgm.choose': '选择曲目',
      'bgm.auto': 'Auto · 随会话自动播放',
      'bgm.autoHint': '随输入和会话活动播放，回合结束后淡出。手动控制后可点此恢复。',
      'bgm.next': '下一首',
      'bgm.play': '播放',
      'bgm.pause': '暂停',
      'bgm.openFolder': '打开音乐目录',
      'bgm.openFolderError': '无法打开音乐目录。',
      'bgm.playlist': '歌单',
      'bgm.volume': '音量',
      'bgm.loading': '正在读取曲目…',
      'bgm.empty': '曲库为空。可将音乐放进 audio/ 目录。',
    };
    const EN = {
      'bgm.progress': 'Track playback progress',
      'bgm.standby': 'Standby',
      'bgm.manual': 'Manual',
      'bgm.muted': 'Muted',
      'bgm.choose': 'Choose a track',
      'bgm.auto': 'Auto · Play with conversation activity',
      'bgm.autoHint': 'Play with typing and conversation activity, then fade at the end of the turn. Click here to return to Auto after manual playback.',
      'bgm.next': 'Next track',
      'bgm.play': 'Play',
      'bgm.pause': 'Pause',
      'bgm.openFolder': 'Open music folder',
      'bgm.openFolderError': 'Could not open the music folder.',
      'bgm.playlist': 'Playlist',
      'bgm.volume': 'Volume',
      'bgm.loading': 'Loading tracks…',
      'bgm.empty': 'No tracks. Add music to the audio/ folder.',
    };

    const CSS = `
/* Match the built-in Tasks card on the same composer sizing axis. */
.ym-music{--ym-accent:#8ff8be;--ym-muted:#92a3ad;--ym-dock-inset:var(--dsh-composer-dock-inset,8px);box-sizing:border-box;inline-size:max(0px,calc(100% - 2 * var(--dsh-composer-side-clearance,16px) - 4 * var(--ym-dock-inset)));max-inline-size:calc(var(--dsh-composer-card-max-width,852px) - 4 * var(--ym-dock-inset));min-inline-size:0;margin-inline:auto;container:ym-music / inline-size;color:#e5edf3;color-scheme:dark;font-family:system-ui,sans-serif;--ym-mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.ym-foot{display:grid;grid-template-columns:minmax(0,1fr);align-items:stretch;gap:8px;padding:7px;border:1px solid #304349;border-radius:12px;background:linear-gradient(160deg,#162529,#0e161a 72%);box-shadow:0 3px 9px #08141720,inset 0 1px #d6fffa0b;font-size:12px}
.ym-meter{position:relative;min-inline-size:0;border-radius:7px;background:#0a1317}
.ym-spectrum{position:relative;box-sizing:border-box;display:block;inline-size:100%;block-size:48px;min-inline-size:0;padding:6px 10px;border:1px solid #2b4247;border-radius:7px;background:none;contain:paint}
.ym-shell-trail{position:absolute;inset:7px 11px;inline-size:calc(100% - 22px);block-size:calc(100% - 14px);pointer-events:none}
.ym-meter-state{position:absolute;inset:0;display:grid;place-items:center;pointer-events:none}
.ym-meter-badge{padding:4px 9px;border:1px solid #3b5056;border-radius:6px;background:#0d1a20;color:#becfd3;font-size:11px;font-weight:600;line-height:1.3}
.ym-meter[data-state=standby] .ym-meter-badge{border-color:#3d6378;color:#a9dff4}
.ym-meter-play{pointer-events:auto;display:grid;place-items:center;inline-size:44px;block-size:36px;padding:0;border:1px solid #607ca0;border-radius:5px;background:#172635;color:#c4ddff;font:inherit;font-size:15px;cursor:pointer}
.ym-meter-play:hover{background:#243a51;border-color:#96bde5}
.ym-meter-play:focus-visible{outline:2px solid #a9d4ff;outline-offset:3px}
.ym-transport{position:relative;display:flex;min-inline-size:0;border-radius:7px;background:#0c171a}
.ym-track-progress{position:absolute;inset:1px;inline-size:calc(100% - 2px);block-size:calc(100% - 2px);appearance:none;border:0 solid;border-radius:6px;overflow:clip;background:transparent;pointer-events:none;--ym-progress-fill:linear-gradient(90deg,#123636,#215249)}
.ym-track-progress::-webkit-progress-bar{background:transparent}
.ym-track-progress::-webkit-progress-value{background:var(--ym-progress-fill);border-inline-end:1px solid #8ff8be90}
.ym-track-progress::-moz-progress-bar{background:var(--ym-progress-fill);border-inline-end:1px solid #8ff8be90}
.ym-player{display:flex;align-items:center;gap:5px}
.ym-player button{display:grid;place-items:center;min-block-size:30px;min-inline-size:30px;padding:0;border:1px solid #455961;border-radius:4px;background:#18252c;color:#d4e2ea;font:inherit;cursor:pointer}
.ym-player button:hover:not(:disabled){background:#263b42;border-color:#8aadb3}
.ym-player button:disabled{opacity:.45;cursor:default}
.ym-player button:focus-visible,.ym-track:focus-visible{outline:2px solid var(--ym-accent);outline-offset:2px}
.ym-player .ym-playback{color:#10221b;background:var(--ym-accent);border-color:var(--ym-accent)}
.ym-player .ym-playback:hover:not(:disabled){background:#b4ffd6;border-color:#b4ffd6}
.ym-player .ym-auto{display:flex;align-items:center;gap:5px;padding-inline:8px;font:inherit;font-weight:650}
.ym-auto::before{content:"";box-sizing:border-box;inline-size:6px;block-size:6px;border:1px solid currentColor;border-radius:50%}
.ym-auto[aria-pressed=true]::before{background:currentColor}
.ym-player button[aria-pressed=true]{background:#1b303c;border-color:#4d819f;color:#a1dcf7}
.ym-icon-pause{box-sizing:border-box;width:9px;height:10px;border-inline:3px solid currentColor}
.ym-icon-folder{position:relative;box-sizing:border-box;width:14px;height:10px;margin-block-start:3px;border:1.5px solid currentColor;border-radius:2px}
.ym-icon-folder::before{content:"";position:absolute;inset-block-start:-4px;inset-inline-start:-1.5px;box-sizing:border-box;width:7px;height:4px;border:1.5px solid currentColor;border-block-end:0;border-radius:2px 2px 0 0}
.ym-track{position:relative;box-sizing:border-box;display:flex;flex:1;align-items:center;gap:13px;min-inline-size:0;min-block-size:48px;padding:6px 13px 6px 12px;border:1px solid #2d4449;border-radius:7px;background:transparent;color:#edf8f6;font:inherit;text-align:start;cursor:pointer;list-style:none}
.ym-track-copy{display:grid;grid-template-columns:minmax(0,1fr);flex:1;gap:3px;min-inline-size:0}
.ym-track-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px;font-weight:620;line-height:1.3}
.ym-track-meta{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:3px 8px;min-inline-size:0;color:#bfd2d8;font:11px/1.2 var(--ym-mono);font-variant-numeric:tabular-nums}
.ym-track-mode{display:flex;align-items:center;gap:5px;white-space:nowrap}
.ym-track-mode::before{content:"";box-sizing:border-box;inline-size:6px;block-size:6px;border:1px solid currentColor;border-radius:50%}
.ym-track-mode[data-auto]{color:#a4e4cf}
.ym-track-mode[data-auto]::before{background:currentColor}
.ym-track-time{margin-inline-start:auto;white-space:nowrap}
.ym-track::after{content:"";flex:none;width:6px;height:6px;border:solid #afcfc7;border-width:1px 1px 0 0;transform:translateY(2px) rotate(-45deg)}
.ym-playlist-fallback>.ym-track::-webkit-details-marker{display:none}
.ym-track:hover,.ym-track:has(+ :popover-open),.ym-playlist-fallback[open]>.ym-track{background:#8be4d30d;border-color:#597b7d}
.ym-playlist-panel{box-sizing:border-box;inline-size:min(360px,calc(100vw - 24px));max-block-size:min(360px,calc(100dvh - 24px));overflow:hidden;padding:0;border:1px solid #3c575c;border-radius:12px;background:linear-gradient(145deg,#18282c,#101a1e 55%);color:#e5edf3;box-shadow:0 12px 32px #05080b8c;color-scheme:dark;font:inherit;font-size:12px}
.ym-playlist-panel:is(:popover-open),.ym-playlist-fallback[open]>.ym-playlist-panel{display:flex;flex-direction:column}
.ym-playlist-panel[popover]:not(:popover-open){display:none}
@supports (position-area:block-start){.ym-playlist-panel[popover]{inset:auto;margin:8px 0;position-area:block-start span-inline-start;position-try-fallbacks:flip-block,flip-inline,flip-block flip-inline}}
.ym-playlist-head{flex:none;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 12px;border-block-end:1px solid #2b4045}
.ym-playlist-title{margin:0;font-size:12px;font-weight:650}
.ym-playlist-list{list-style:none;margin:0;padding:5px 7px;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#52666e transparent}
.ym-playlist-song{display:flex;align-items:center;gap:9px;text-align:start;inline-size:100%;min-block-size:38px;padding:6px 8px;border:1px solid transparent;border-radius:6px;background:transparent;color:#e1edf2;font:inherit;cursor:pointer;overflow-wrap:anywhere}
.ym-playlist-song:hover{background:#24383e}
.ym-playlist-song[aria-current=true]{border-color:#406854;background:#1b352b;color:#b2f8cf}
.ym-playlist-song:focus-visible,.ym-volume input:focus-visible{outline:2px solid var(--ym-accent);outline-offset:-2px}
.ym-song-icon{inline-size:13px;flex:none;color:#94acb2}
.ym-playlist-song[aria-current=true] .ym-song-icon{color:var(--ym-accent)}
.ym-playlist-empty{margin:0;padding:16px 14px;color:var(--ym-muted)}
.ym-folder-status:not(:empty){padding:8px 14px;color:#fca5a5}
.ym-volume{flex:none;display:grid;grid-template-columns:auto minmax(0,1fr) 4ch;align-items:center;gap:10px;padding:8px 14px;border-block-start:1px solid #34474e}
.ym-volume input{inline-size:100%;min-block-size:30px;margin:0;accent-color:var(--ym-accent);cursor:pointer}
@supports not (accent-color:auto){
  .ym-volume input{-webkit-appearance:none;appearance:none;background:transparent}
  .ym-volume input::-webkit-slider-runnable-track{height:6px;border-radius:3px;background:linear-gradient(to right,var(--ym-accent) var(--ym-volume),#435961 var(--ym-volume))}
  .ym-volume input::-webkit-slider-thumb{-webkit-appearance:none;appearance:none;width:14px;height:14px;margin-top:-4px;border-radius:50%;background:var(--ym-accent)}
}
.ym-volume-value{text-align:end;color:var(--ym-accent);font-variant-numeric:tabular-nums}
.ym-playlist-fallback{position:relative;display:grid;flex:1;min-inline-size:0}
.ym-playlist-fallback>.ym-playlist-panel{position:absolute;inset-block-end:calc(100% + 8px);inset-inline-end:0;max-inline-size:min(360px,65vw);max-block-size:40dvh;z-index:1}
@container ym-music (min-width:510px){.ym-foot{grid-template-columns:minmax(0,1fr) minmax(198px,39%);gap:9px}.ym-spectrum{block-size:64px}.ym-track-name{font-size:14px}}
@container ym-music (max-width:240px){.ym-track{gap:8px;padding-inline:8px}.ym-track-meta{column-gap:5px}.ym-track-time{margin-inline-start:0}}
@container ym-music (max-width:509px){
  .ym-playlist-fallback>.ym-playlist-panel{max-inline-size:max(0px,calc(100cqi - 16px))}
  .ym-playlist-fallback .ym-playlist-head,.ym-playlist-fallback .ym-player{flex-wrap:wrap}
}
@media (pointer:coarse){.ym-player button{min-block-size:40px;min-inline-size:40px}}
`;

    function textLengthOf(content) {
      if (!Array.isArray(content)) return 0;
      let length = 0;
      for (const block of content) {
        if (block && block.type === 'text' && typeof block.text === 'string') length += block.text.length;
      }
      return length;
    }

    function entryEvent(entry) {
      return entry && entry.event ? entry.event : undefined;
    }

    /** Read activity signals from the session without inspecting tool arguments. */
    function summarize(entries) {
      let running = false;
      let turnText = 0;
      let sawTool = false;
      for (const entry of entries) {
        const event = entryEvent(entry);
        if (event === undefined) continue;
        if (event.type === 'turn/start') {
          running = true;
          turnText = 0;
          sawTool = false;
        } else if (event.type === 'turn/end') {
          running = false;
        } else if (event.type === 'tool/call') {
          sawTool = true;
        } else if (event.type === 'assistant/live-chunk') {
          const chunk = event.data && event.data.chunk;
          if (chunk === undefined) continue;
          if (chunk.type === 'text-delta' && typeof chunk.text === 'string') turnText += chunk.text.length;
          if (chunk.type === 'tool-call-delta' || (chunk.type === 'block-end' && chunk.block && chunk.block.type === 'tool-call')) sawTool = true;
        } else if (event.type === 'assistant/message') {
          const message = event.data && event.data.message;
          turnText = Math.max(turnText, textLengthOf(message && message.content));
        }
      }
      return { running, turnText, sawTool };
    }

    function playbackActivity(previous, { auto, draft, sending, running, sawTool, turnText }, config, playing) {
      const next = { auto, draft, sending, running, armed: false, typing: false, followTurn: false, action: null };
      if (!auto) return next;

      const longDraft = draft.length >= (Number(config.inChars) || 24);
      if (!previous) {
        next.armed = longDraft;
        return next;
      }
      if (!running && (previous.running || !previous.auto)) {
        next.armed = longDraft;
        next.action = 'stop';
        return next;
      }
      if (running) {
        const textReady = turnText > 0 && turnText >= (Number(config.outChars) || 0);
        const continuing = previous.running && previous.auto ? previous.followTurn : playing || previous.armed;
        next.followTurn = continuing || sawTool || textReady;
        if (next.followTurn) {
          next.action = 'turn';
          return next;
        }
      }

      next.typing = draft.length > 0 && previous.typing;
      // An accepted send can clear the editor before the turn reaches the browser.
      next.armed = !running && previous.armed && (draft.length > 0 || !previous.draft || previous.sending || sending);
      if (draft !== previous.draft && (longDraft || next.typing)) {
        next.typing = true;
        next.armed = longDraft || next.armed;
        next.action = 'draft';
      }
      return next;
    }

    function connectSpectrum(audio) {
      // Keep the element on its native output until Web Audio is allowed to run.
      if (!window.AudioContext || window.navigator.userActivation?.hasBeenActive === false) return;
      try {
        bgm.graph ??= { context: new window.AudioContext(), analyser: null };
      } catch {
        return;
      }
      const graph = bgm.graph;
      const { context } = graph;
      if (graph.analyser && context.state === 'running') return;
      context.resume().then(() => {
        if (bgm.graph !== graph || graph.analyser) return;
        const analyser = context.createAnalyser();
        analyser.fftSize = 4096;
        analyser.smoothingTimeConstant = 0.12;
        analyser.connect(context.destination);
        context.createMediaElementSource(audio).connect(analyser);
        graph.analyser = analyser;
        graph.spectrum = new Float32Array(analyser.frequencyBinCount);
        const hzPerBin = context.sampleRate / analyser.fftSize;
        const highHz = Math.min(12000, context.sampleRate / 2);
        graph.edges = Array.from({ length: SPECTRUM_BANDS + 1 }, (_, index) =>
          Math.round(45 * (highHz / 45) ** (index / SPECTRUM_BANDS) / hzPerBin),
        );
      }).catch(() => {
        // The element can still play when analysis cannot be initialized.
      });
    }

    function updateMeterBand(band, target, now, elapsed) {
      band.level = Math.max(target, band.level - BAR_FALL_PER_SECOND * elapsed / 1000);
      if (target >= band.peak) {
        band.peak = target;
        band.holdUntil = now + PEAK_HOLD_MS;
      } else {
        const fallTime = Math.max(0, Math.min(elapsed, now - band.holdUntil));
        band.peak = Math.max(band.level, band.peak - PEAK_FALL_PER_SECOND * fallTime / 1000);
      }
    }

    function spectrumTarget(band, decibels, index, elapsed) {
      const compensated = Math.max(SPECTRUM_FLOOR_DB, decibels + 7 * index / (SPECTRUM_BANDS - 1));
      const average = band.average ?? compensated;
      band.average = Math.max(compensated - 12, average + (compensated - average) * (1 - Math.exp(-elapsed / 650)));
      const strength = Math.min(1, (compensated - SPECTRUM_FLOOR_DB) / 52);
      const bassWeight = Math.max(0, 1 - index / BASS_BANDS);
      // Keep headroom for hits even when the sustained part is already loud.
      const body = strength ** 1.2 * (9 - 5 * bassWeight);
      const transient = Math.max(0, compensated - average - 0.5) * strength * (0.7 + 1.25 * bassWeight);
      return Math.min(SPECTRUM_LEVELS, body + transient);
    }

    const METER_COLORS = ['#27694f', '#3fa782', '#62d7ab', '#93e6be', '#c1e6a8', '#e7be79'];
    const BASS_COLORS = ['#205663', '#2e8999', '#55bdc4', '#85ddda', '#e7be79', '#ffd998'];

    const SHELL_PROGRAMS = new Set('awk bash bun cargo chmod cmp cp curl diff docker du echo file find gh git go head jq ls mkdir mv node npm pnpm printf pwd python python3 rg sed sh sort tail tar test tsc uv wc xargs yarn'.split(' '));
    const SHELL_SUBCOMMANDS = {
      cargo: ['build', 'check', 'test'], gh: ['api', 'run'],
      git: ['add', 'branch', 'commit', 'diff', 'fetch', 'log', 'pull', 'push', 'show', 'status'],
      go: ['build', 'test'], node: ['--check', '--version'],
      npm: ['install', 'pack', 'run', 'test', 'view'], pnpm: ['install', 'run', 'test'],
    };

    function shellLabel(args) {
      try {
        const { command } = typeof args === 'string' ? JSON.parse(args) : args ?? {};
        if (typeof command !== 'string') return '$ bash …';
        const body = command.trim().replace(/^set -[euox]+(?: pipefail)?[ \t]*\r?\n/, '').trimStart();
        const firstLine = body.split(/\r?\n/, 1)[0].trimEnd();
        const [program, subcommand, extra, remaining] = firstLine.split(/[ \t]+/, 4);
        // Only copy recognized executable, subcommand, and fixed flag names into the decoration.
        if (!SHELL_PROGRAMS.has(program)) return '$ bash …';
        const known = SHELL_SUBCOMMANDS[program]?.includes(subcommand) || (program === 'ls' && /^-[alh]{1,3}$/.test(subcommand));
        const commonScript = (program === 'npm' || program === 'pnpm') && subcommand === 'run' && ['build', 'lint', 'test', 'dev'].includes(extra);
        const abbreviated = body !== firstLine || (subcommand && (!known || (commonScript ? remaining : extra)));
        const suffix = abbreviated ? ' …' : '';
        return `$ ${program}${known ? ` ${subcommand}` : ''}${commonScript ? ` ${extra}` : ''}${suffix}`;
      } catch {
        return '$ bash …';
      }
    }

    function shellCommands(entries, limit = 3) {
      const commands = [];
      for (let index = entries.length - 1; index >= 0 && commands.length < limit; index -= 1) {
        const event = entryEvent(entries[index]);
        if (event?.type === 'tool/call' && event.data?.name === 'bash') {
          commands.unshift(shellLabel(event.data.arguments));
        }
      }
      return commands;
    }

    function paintShellTrail(context, width, height, trails, elapsed, reducedMotion, latest) {
      context.clearRect(0, 0, width, height);
      context.fillStyle = '#a8f7cd';
      context.textBaseline = 'middle';
      context.shadowColor = '#071414';
      context.shadowBlur = 4;
      const still = reducedMotion || trails.length === 0;
      const visible = still ? [{ command: latest || '$ _', start: 0, lane: 0.09 }]
        : width < 360 ? trails.slice(-1) : trails;
      for (const { command, start, lane } of visible) {
        const progress = still ? 0.64 : (elapsed - start) / SHELL_TRAIL_MS;
        if (progress <= 0 || progress >= 1) continue;
        const scale = 1 / (1 - progress * 0.5);
        const size = 9 + 5 * scale;
        const edgeFade = Math.min(1, progress * 5, (1 - progress) * 4);
        const x = width * (visible.length === 1 ? 0.09 : lane) - width * progress * 0.05;
        const y = height - size / 2 - (height - size) * progress;
        context.globalAlpha = (still ? (latest ? 0.62 : 0.42) : 0.88) * edgeFade;
        context.font = `600 ${still ? 13 : size}px ui-monospace, monospace`;
        const budget = visible.length === 1 ? width - x - 6 : width * 0.26;
        let label = command;
        while (label.length > 1 && context.measureText(label).width > budget) {
          label = `${label.replace(/…$/, '').slice(0, -1).trimEnd()}…`;
        }
        if (context.measureText(label).width <= budget) context.fillText(label, x, y);
      }
      context.globalAlpha = 1;
    }

    function paintSpectrum(context, bands, restingColor = null) {
      const { width, height } = context.canvas;
      const column = width / SPECTRUM_BANDS;
      const row = height / SPECTRUM_LEVELS;
      const blockWidth = Math.round(column * 0.72);
      const emptyColor = '#17242986';
      context.clearRect(0, 0, width, height);
      for (let index = 0; index < bands.length; index += 1) {
        const { level, peak } = bands[index];
        const x = Math.round(index * column + (column - blockWidth) / 2);
        const lit = Math.round(level);
        const colors = index < BASS_BANDS ? BASS_COLORS : METER_COLORS;
        const restingRows = restingColor ? 1 + Math.floor(4 * (1 - Math.abs((index + 0.5) * 2 / bands.length - 1))) : 0;
        for (let step = 0; step < SPECTRUM_LEVELS; step += 1) {
          const color = colors[Math.floor(step * colors.length / SPECTRUM_LEVELS)];
          context.fillStyle = step < restingRows ? restingColor : step < lit ? `${color}e0` : emptyColor;
          context.fillRect(x, height - (step + 1) * row + 2, blockWidth, row - 2);
        }
        const peakStep = Math.round(peak);
        if (peakStep > lit) {
          context.fillStyle = peakStep >= 11 ? '#ffdc9b' : '#c3f7d7';
          context.fillRect(x, height - peakStep * row + 2, blockWidth, 3);
        }
      }
    }

    function useEventWindow(source) {
      const subscribe = useCallback((listener) => source.subscribe(listener), [source]);
      const snapshot = useCallback(() => source.getSnapshot(), [source]);
      return useSyncExternalStore(subscribe, snapshot, snapshot);
    }

    function readMode() {
      try {
        const mode = localStorage.getItem(MODE_KEY);
        if (mode === 'off' || mode === 'auto') return mode;
      } catch {
        // The host determines the default when browser storage is unavailable.
      }
      return null;
    }

    function readVolume() {
      try {
        const saved = localStorage.getItem(VOLUME_KEY);
        const value = Number(saved);
        if (saved && value >= 0 && value <= 1) return value;
      } catch {
        // The host default applies when browser storage is unavailable.
      }
      return null;
    }

    function writePreference(key, value) {
      try {
        localStorage.setItem(key, String(value));
      } catch {
        // A blocked storage area only loses the preference, never playback.
      }
    }

    function formatTrackTime(seconds) {
      const whole = Math.floor(seconds);
      const minutes = Math.floor(whole / 60);
      const remainder = String(whole % 60).padStart(2, '0');
      if (minutes < 60) return `${minutes}:${remainder}`;
      return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}:${remainder}`;
    }

    function trackTitle(name) {
      return name.replace(/\.[^.]+$/, '') || name;
    }

    function nextTrack(tracks, currentId) {
      const index = tracks.findIndex((track) => (track.key ?? track.id) === currentId);
      return tracks[index + 1] ?? tracks[0];
    }

    function useReducedMotion() {
      const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia?.(REDUCED_MOTION).matches ?? false);

      useEffect(() => {
        const preference = window.matchMedia?.(REDUCED_MOTION);
        const update = () => setReducedMotion(preference.matches);
        preference?.addEventListener('change', update);
        return () => preference?.removeEventListener('change', update);
      }, []);
      return reducedMotion;
    }

    function MusicDock(props) {
      const source = props.source || EMPTY_SOURCE;
      const t = typeof props.t === 'function' ? props.t : (key) => key;
      const window_ = useEventWindow(source);
      const entries = window_.entries || [];
      const summary = useMemo(() => summarize(entries), [window_]);
      const draft = typeof props.useInput === 'function' ? props.useInput((state) => state?.draft ?? '') : '';
      const sending = typeof props.useInput === 'function' && props.useInput((state) => state?.phase === 'sending');

      const [config, setConfig] = useState(null);
      const [savedMode, setMode] = useState(readMode);
      const auto = (savedMode ?? config?.mode ?? 'auto') === 'auto';
      const [track, setTrack] = useState(() => ({ id: bgm.trackId, name: bgm.trackName }));
      const [active, setActive] = useState(false);
      const [folderStatus, setFolderStatus] = useState('idle');
      const [savedVolume, setSavedVolume] = useState(readVolume);
      const beatRef = useRef(-Infinity);
      const volume = savedVolume ?? config?.volume ?? 0.45;
      const volumeRef = useRef(volume);
      const fadeLevelRef = useRef(0);
      const playlistId = useId();
      const playingRef = useRef(false);
      const playTokenRef = useRef(0);
      const pendingRef = useRef(false);
      const activityRef = useRef(null);
      const idleTimerRef = useRef(null);
      const fadeTimerRef = useRef(null);
      const canvasRef = useRef(null);
      const shellCanvasRef = useRef(null);
      const progressRef = useRef(null);
      const trackTimeRef = useRef(null);
      const trackTriggerRef = useRef(null);
      const meterPlayRef = useRef(null);
      const reducedMotion = useReducedMotion();

      useEffect(() => {
        const controller = new AbortController();
        let pending = false;
        let previous;
        async function refresh() {
          if (pending || document.hidden) return;
          pending = true;
          try {
            const response = await fetch(`${API}?config=1`, { credentials: 'same-origin', signal: controller.signal });
            if (!response.ok) return;
            const body = await response.text();
            if (controller.signal.aborted || body === previous) return;
            const value = JSON.parse(body);
            setConfig(value);
            previous = body;
          } catch {
            // Keep the last good playlist during a temporary disconnect.
          } finally {
            pending = false;
          }
        }
        void refresh();
        const timer = setInterval(refresh, PLAYLIST_REFRESH_MS);
        document.addEventListener('visibilitychange', refresh);
        window.addEventListener('focus', refresh);
        return () => {
          controller.abort();
          clearInterval(timer);
          document.removeEventListener('visibilitychange', refresh);
          window.removeEventListener('focus', refresh);
        };
      }, []);

      const fadeValue = (value, fallback) => {
        const number = Number(value);
        return Number.isFinite(number) && number > 0 ? number : fallback;
      };

      useEffect(() => {
        volumeRef.current = volume;
        if (bgm.audio) bgm.audio.volume = volume * fadeLevelRef.current;
      }, [volume]);

      const cancelIdle = useCallback(() => {
        if (idleTimerRef.current === null) return;
        clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }, []);

      const cancelFade = useCallback(() => {
        if (fadeTimerRef.current === null) return;
        clearInterval(fadeTimerRef.current);
        fadeTimerRef.current = null;
      }, []);

      // Keep the fade separate so a slider change takes effect even mid-fade.
      const fadeTo = useCallback((target, duration, onDone) => {
        const audio = bgm.audio;
        if (audio === null) return;
        cancelFade();
        const from = fadeLevelRef.current;
        const startedAt = performance.now();
        fadeTimerRef.current = setInterval(() => {
          const progress = Math.min(1, (performance.now() - startedAt) / duration);
          const level = from + (target - from) * progress;
          fadeLevelRef.current = level;
          audio.volume = volumeRef.current * level;
          if (progress < 1) return;
          cancelFade();
          onDone?.();
        }, 30);
      }, [cancelFade]);

      const stop = useCallback((immediate = false) => {
        cancelIdle();
        const audio = bgm.audio;
        playTokenRef.current += 1;
        pendingRef.current = false;
        playingRef.current = false;
        if (immediate || audio === null || audio.paused) {
          cancelFade();
          audio?.pause();
          setActive(false);
          return;
        }
        const fadeOutMs = fadeValue(config?.fadeOutMs, 10000);
        fadeTo(0, fadeOutMs, () => {
          audio.pause();
          setActive(false);
        });
      }, [cancelFade, cancelIdle, config, fadeTo]);

      const play = useCallback((selected = null) => {
        if (config === null) return;
        if (selected === null && (!auto || playingRef.current || pendingRef.current)) return;
        const tracks = config.tracks ?? [];
        const track = selected ?? tracks.find((item) => (item.key ?? item.id) === bgm.trackId) ?? tracks[0];
        if (!track) return;
        let audio = bgm.audio;
        if (audio === null) {
          audio = bgm.audio = new Audio();
          audio.loop = true;
        }
        audio.onerror = () => {
          bgm.loaded = false;
          playingRef.current = false;
          setActive(false);
        };
        cancelFade();
        // Resume a fade from its current level unless the element is paused.
        if (audio.paused) {
          fadeLevelRef.current = 0;
          audio.volume = 0;
        }
        const id = track.key ?? track.id;
        if (!bgm.loaded || id !== bgm.trackId) {
          const query = new URLSearchParams({ t: String(Date.now()) });
          if (track.key) query.set('key', track.key);
          else query.set('track', String(track.id));
          audio.src = `${API}?${query}`;
          setActive(false);
          bgm.loaded = true;
          bgm.trackId = id;
          bgm.trackName = track.name || '';
          setTrack({ id: bgm.trackId, name: bgm.trackName });
        }
        const token = ++playTokenRef.current;
        pendingRef.current = false;
        playingRef.current = true;
        const started = audio.play();
        const fadeInMs = selected === null ? Math.max(10000, fadeValue(config.fadeInMs, 10000)) : 350;
        // Ramp only once playback actually started; during buffering the fade
        // would otherwise finish before the first audible sample.
        const begin = () => {
          if (playTokenRef.current !== token || !playingRef.current) return;
          if (!reducedMotion) connectSpectrum(audio);
          if (meterPlayRef.current && document.activeElement === meterPlayRef.current) trackTriggerRef.current?.focus();
          setActive(true);
          fadeTo(1, fadeInMs);
        };
        if (started && typeof started.then === 'function') {
          started.then(begin).catch((error) => {
            if (playTokenRef.current !== token) return;
            playingRef.current = false;
            pendingRef.current = error.name === 'NotAllowedError';
            setActive(false);
          });
        } else begin();
      }, [auto, cancelFade, config, fadeTo, reducedMotion]);

      // One typing beat: start if silent, then fade out after a short silence.
      const kick = useCallback(() => {
        if (!auto || config === null) return;
        play();
        cancelIdle();
        idleTimerRef.current = setTimeout(() => {
          idleTimerRef.current = null;
          activityRef.current.typing = false;
          stop();
        }, Math.max(400, Number(config.idleMs) || 1500));
      }, [auto, cancelIdle, config, play, stop]);

      const setAuto = (enabled) => {
        const mode = enabled ? 'auto' : 'off';
        setMode(mode);
        writePreference(MODE_KEY, mode);
      };

      const switchTrack = (selected) => {
        if (!selected) return;
        setAuto(false);
        cancelIdle();
        playTokenRef.current += 1;
        const audio = bgm.audio;
        if (!audio || audio.paused || (selected.key ?? selected.id) === bgm.trackId) {
          play(selected);
        } else {
          playingRef.current = true;
          fadeTo(0, 180, () => play(selected));
        }
      };

      useEffect(() => {
        const unlock = () => {
          if (!reducedMotion && bgm.audio && (!bgm.audio.paused || pendingRef.current)) {
            connectSpectrum(bgm.audio);
          }
          if (!auto || !pendingRef.current) return;
          pendingRef.current = false;
          if (idleTimerRef.current !== null && !activityRef.current?.followTurn) kick();
          else play();
        };
        window.addEventListener('click', unlock, true);
        window.addEventListener('keydown', unlock, true);
        return () => {
          window.removeEventListener('click', unlock, true);
          window.removeEventListener('keydown', unlock, true);
        };
      }, [auto, kick, play, reducedMotion]);

      const tracks = config?.tracks ?? [];
      const isPlaying = active;
      let meterState;
      if (isPlaying && volume === 0) meterState = 'muted';
      else if (!isPlaying && tracks.length > 0) meterState = auto ? 'standby' : 'paused';

      useEffect(() => {
        const canvas = shellCanvasRef.current;
        const context = canvas?.getContext('2d');
        if (!context) return;
        let trails = [];
        let pending = [];
        let count = 0;
        let elapsed = 0;
        let nextLine = 0;
        let last = 0;
        let frame = null;
        const initial = source.getSnapshot();
        let revision = initial.revision;
        let latest = shellCommands(initial.entries, 1)[0];
        const paint = () => {
          const width = canvas.clientWidth;
          const height = canvas.clientHeight;
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          const pixelsWide = Math.round(width * dpr);
          const pixelsHigh = Math.round(height * dpr);
          if (canvas.width !== pixelsWide || canvas.height !== pixelsHigh) {
            canvas.width = pixelsWide;
            canvas.height = pixelsHigh;
          }
          context.setTransform(dpr, 0, 0, dpr, 0, 0);
          paintShellTrail(context, width, height, trails, elapsed, reducedMotion, latest);
        };
        const addLine = (command) => {
          trails = [...trails, { command, start: elapsed, lane: SHELL_LANES[count++ % SHELL_LANES.length] }].slice(-3);
        };
        const update = (now) => {
          frame = null;
          const boost = 0.85 * Math.max(0, 1 - (now - beatRef.current) / 180);
          const delta = Math.max(0, now - last);
          elapsed += delta + Math.min(delta, 32) * boost;
          last = now;
          trails = trails.filter(({ start }) => elapsed - start < SHELL_TRAIL_MS);
          if (pending.length && elapsed >= nextLine) {
            addLine(pending.shift());
            nextLine = elapsed + (canvas.clientWidth < 360 ? 1450 : 900);
          }
          paint();
          if (trails.length || pending.length) frame = requestAnimationFrame(update);
        };
        const unsubscribe = source.subscribe(() => {
          const snapshot = source.getSnapshot();
          if (snapshot.revision === revision) return;
          revision = snapshot.revision;
          const change = snapshot.change;
          if (change?.kind === 'append') {
            const commands = shellCommands(change.entries);
            if (!commands.length) return;
            latest = commands.at(-1);
            if (reducedMotion) {
              paint();
              return;
            }
            pending = [...pending, ...commands].slice(-3);
            if (frame === null) {
              last = performance.now();
              frame = requestAnimationFrame(update);
            }
          } else if (!change || change.kind === 'replace' || (change.kind === 'prepend' && !latest)) {
            latest = shellCommands(snapshot.entries, 1)[0];
            trails = [];
            pending = [];
            nextLine = elapsed;
            paint();
          }
        });
        paint();
        const sizes = new ResizeObserver(paint);
        sizes.observe(canvas);
        return () => {
          unsubscribe();
          sizes.disconnect();
          if (frame !== null) cancelAnimationFrame(frame);
          context.clearRect(0, 0, canvas.width, canvas.height);
        };
      }, [reducedMotion, source]);

      useEffect(() => {
        const context = canvasRef.current?.getContext('2d');
        if (!context) return;
        const bands = Array.from({ length: SPECTRUM_BANDS }, () => ({ level: 0, peak: 0, holdUntil: 0 }));
        if (meterState === 'paused' || meterState === 'standby') {
          const rgb = meterState === 'paused' ? '120, 167, 231' : '87, 187, 223';
          paintSpectrum(context, bands, `rgba(${rgb}, 0.48)`);
          if (reducedMotion) return;
          const started = performance.now();
          let last = started;
          let frame;
          const breathe = (now) => {
            frame = requestAnimationFrame(breathe);
            if (now - last < 40) return;
            last = now;
            const light = 0.34 + 0.22 * (1 - Math.cos((now - started) * 2 * Math.PI / 4800));
            paintSpectrum(context, bands, `rgba(${rgb}, ${light})`);
          };
          frame = requestAnimationFrame(breathe);
          return () => cancelAnimationFrame(frame);
        }
        paintSpectrum(context, bands);
        if (!isPlaying || meterState === 'muted' || reducedMotion) return;
        if (bgm.audio && !bgm.audio.paused) connectSpectrum(bgm.audio);

        let lastFrame = performance.now();
        let frame;
        const update = (now) => {
          frame = requestAnimationFrame(update);
          const elapsed = now - lastFrame;
          if (elapsed < 16) return;
          lastFrame = now;
          const graph = bgm.graph;
          if (!graph?.analyser || graph.context.state !== 'running' || bgm.audio.paused || bgm.audio.volume < 0.008) {
            if (bands.some(({ peak }) => peak > 0)) {
              for (const band of bands) updateMeterBand(band, 0, now, elapsed);
              paintSpectrum(context, bands);
            }
            return;
          }
          const { analyser, spectrum, edges } = graph;
          analyser.getFloatFrequencyData(spectrum);

          for (let band = 0; band < SPECTRUM_BANDS; band += 1) {
            const start = edges[band];
            const end = Math.max(start + 1, edges[band + 1]);
            let peak = -Infinity;
            for (let bin = start; bin < end; bin += 1) peak = Math.max(peak, spectrum[bin]);
            const meter = bands[band];
            const target = spectrumTarget(meter, peak, band, elapsed);
            if (band < BASS_BANDS && target - meter.level >= 4 && now - beatRef.current > 220) beatRef.current = now;
            updateMeterBand(meter, target, now, elapsed);
          }
          paintSpectrum(context, bands);
        };
        frame = requestAnimationFrame(update);
        return () => cancelAnimationFrame(frame);
      }, [isPlaying, meterState, reducedMotion, track.id]);

      useEffect(
        () => () => {
          cancelIdle();
          cancelFade();
          playTokenRef.current += 1;
          // Pause only: the element and its position survive a remount.
          playingRef.current = false;
          if (bgm.audio !== null) {
            bgm.audio.onerror = null;
            bgm.audio.pause();
          }
        },
        [cancelFade, cancelIdle],
      );

      useEffect(() => {
        if (config === null) return;
        const activity = playbackActivity(activityRef.current, { auto, draft, sending, ...summary }, config, playingRef.current);
        activityRef.current = activity;
        if (activity.action === 'stop') stop();
        else if (activity.action === 'turn') {
          cancelIdle();
          play();
        } else if (activity.action === 'draft') kick();
      }, [auto, cancelIdle, config, draft, kick, play, sending, stop, summary]);

      const toggleAuto = () => {
        setAuto(!auto);
        if (auto) stop(true);
      };

      const selected = tracks.find((song) => (song.key ?? song.id) === track.id) ?? tracks[0];
      const selectedId = isPlaying ? track.id : (selected?.key ?? selected?.id);
      const trackName = isPlaying ? track.name : selected?.name ?? track.name;
      const trackLabel = trackName ? trackTitle(trackName) : t('bgm.choose');
      useEffect(() => {
        const progress = progressRef.current;
        const time = trackTimeRef.current;
        const audio = bgm.audio;
        const sync = () => {
          const duration = audio?.duration;
          const current = audio?.currentTime;
          const ready = audio && bgm.trackId === selectedId && !audio.error &&
            audio.readyState >= audio.HAVE_METADATA && Number.isFinite(duration) && duration > 0 && Number.isFinite(current);
          progress.hidden = !ready;
          time.hidden = !ready;
          if (!ready) return;
          const elapsed = Math.min(duration, Math.max(0, current));
          progress.max = duration;
          progress.value = elapsed;
          const total = duration < 1 ? '<0:01' : formatTrackTime(duration);
          const label = `${formatTrackTime(elapsed)} / ${total}`;
          if (time.textContent !== label) {
            time.textContent = label;
            progress.setAttribute('aria-valuetext', label);
          }
        };
        sync();
        if (!audio) return;
        const events = ['loadedmetadata', 'durationchange', 'timeupdate', 'pause', 'emptied', 'error'];
        for (const event of events) audio.addEventListener(event, sync);
        return () => {
          for (const event of events) audio.removeEventListener(event, sync);
        };
      }, [selectedId, track]);
      const playbackLabel = t(isPlaying ? 'bgm.pause' : 'bgm.play');
      const openFolderLabel = t('bgm.openFolder');
      const openFolder = async () => {
        setFolderStatus('opening');
        try {
          const response = await fetch(`${API}/open-folder`, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'x-youth-mode-action': 'open-folder' },
          });
          setFolderStatus(response.status === 204 ? 'idle' : 'error');
        } catch {
          setFolderStatus('error');
        }
      };
      const togglePlayback = () => {
        if (!isPlaying) {
          switchTrack(selected);
          return;
        }
        setAuto(false);
        stop(true);
      };
      const nativePopover = window.HTMLElement && 'popover' in window.HTMLElement.prototype;
      const trackTrigger = h(nativePopover ? 'button' : 'summary', {
        className: 'ym-track',
        ref: trackTriggerRef,
        type: nativePopover ? 'button' : undefined,
        popoverTarget: nativePopover ? playlistId : undefined,
        title: trackLabel,
        'aria-label': `${trackLabel} · ${t('bgm.playlist')}`,
        'aria-describedby': `${playlistId}-mode`,
      }, h('span', { className: 'ym-track-copy' },
        h('span', { className: 'ym-track-name' }, trackLabel),
        h('span', { className: 'ym-track-meta' },
          h('span', { id: `${playlistId}-mode`, className: 'ym-track-mode', 'data-auto': auto ? '' : undefined }, auto ? 'Auto' : t('bgm.manual')),
          h('span', { className: 'ym-track-time', ref: trackTimeRef, hidden: true, 'aria-hidden': true, dir: 'ltr' }),
        ),
      ));
      const volumePercent = Math.round(volume * 100);
      const playlist = h(
        'section',
        { id: playlistId, className: 'ym-playlist-panel', popover: nativePopover ? 'auto' : undefined, 'aria-labelledby': `${playlistId}-title` },
        h(
          'div',
          { className: 'ym-playlist-head' },
          h('h2', { id: `${playlistId}-title`, className: 'ym-playlist-title' }, t('bgm.playlist')),
          h(
            'div',
            { className: 'ym-player' },
            h('button', {
              type: 'button',
              className: 'ym-auto',
              onClick: toggleAuto,
              title: t('bgm.autoHint'),
              'aria-label': t('bgm.auto'),
              'aria-pressed': auto,
            }, 'Auto'),
            h('button', {
              type: 'button',
              onClick: openFolder,
              disabled: folderStatus === 'opening',
              title: openFolderLabel,
              'aria-label': openFolderLabel,
            }, h('span', { className: 'ym-icon-folder', 'aria-hidden': true })),
            h('button', {
              type: 'button',
              className: 'ym-playback',
              onClick: togglePlayback,
              disabled: !selected && !isPlaying,
              title: playbackLabel,
              'aria-label': playbackLabel,
            }, isPlaying ? h('span', { className: 'ym-icon-pause', 'aria-hidden': true }) : '▶'),
            h('button', {
              type: 'button',
              onClick: () => switchTrack(nextTrack(tracks, track.id)),
              disabled: tracks.length < 2,
              title: t('bgm.next'),
              'aria-label': t('bgm.next'),
            }, '⏭\uFE0E'),
          ),
        ),
        tracks.length > 0
          ? h('ul', { className: 'ym-playlist-list', role: 'list' }, tracks.map((song) => {
              const id = song.key ?? song.id;
              const current = id === selectedId;
              return h('li', { key: id }, h(
                'button',
                {
                  type: 'button',
                  className: 'ym-playlist-song',
                  'aria-current': current || undefined,
                  title: song.name,
                  onClick: (event) => {
                    switchTrack(song);
                    const panel = event.currentTarget.closest('.ym-playlist-panel');
                    if (nativePopover) panel.hidePopover();
                    else panel.parentElement.open = false;
                    panel.previousElementSibling.focus();
                  },
                },
                h('span', { className: 'ym-song-icon', 'aria-hidden': true }, current && isPlaying ? '▶' : '♪'),
                h('span', null, trackTitle(song.name)),
              ));
            }))
          : h('p', { className: 'ym-playlist-empty' }, t(config === null ? 'bgm.loading' : 'bgm.empty')),
        h('div', { className: 'ym-folder-status', role: 'status' }, folderStatus === 'error' ? t('bgm.openFolderError') : ''),
        h(
          'div',
          { className: 'ym-volume' },
          h('label', { htmlFor: `${playlistId}-volume` }, t('bgm.volume')),
          h('input', {
            id: `${playlistId}-volume`,
            type: 'range',
            min: 0,
            max: 100,
            value: volumePercent,
            style: { '--ym-volume': `${volumePercent}%` },
            'aria-valuetext': `${volumePercent}%`,
            onChange: (event) => {
              const value = event.currentTarget.valueAsNumber / 100;
              setSavedVolume(value);
              writePreference(VOLUME_KEY, value);
            },
          }),
          h('span', { className: 'ym-volume-value', 'aria-hidden': true }, `${volumePercent}%`),
        ),
      );

      return h(
        'div',
        { className: 'ym-music' },
        h('style', null, CSS),
        h(
          'div',
          { className: 'ym-foot' },
          h('div', { className: 'ym-meter', 'data-state': meterState },
            h('canvas', { className: 'ym-spectrum', ref: canvasRef, width: SPECTRUM_BANDS * 42, height: 112, 'aria-hidden': true }),
            h('canvas', { className: 'ym-shell-trail', ref: shellCanvasRef, 'aria-hidden': true }),
            meterState && h('div', { className: 'ym-meter-state' },
              meterState === 'paused'
                ? h('button', {
                    type: 'button',
                    className: 'ym-meter-play',
                    ref: meterPlayRef,
                    title: playbackLabel,
                    'aria-label': playbackLabel,
                    onClick: togglePlayback,
                  }, '▶')
                : h('span', { className: 'ym-meter-badge' }, t(`bgm.${meterState}`)),
            ),
          ),
          h(
            'div',
            { className: 'ym-transport' },
            h('progress', { className: 'ym-track-progress', ref: progressRef, hidden: true, value: 0, 'aria-label': t('bgm.progress') }),
            nativePopover
              ? h(React.Fragment, null, trackTrigger, playlist)
              : h('details', {
                  className: 'ym-playlist-fallback',
                  onKeyDown: (event) => {
                    if (event.key !== 'Escape' || !event.currentTarget.open) return;
                    event.stopPropagation();
                    event.currentTarget.open = false;
                    trackTriggerRef.current?.focus();
                  },
                }, trackTrigger, playlist),
          ),
        ),
      );
    }

    return {
      inject: ['slots', 'sessions', 'locale'],
      // Exposed for the offline smoke test; the Loader ignores extra fields.
      __test: { summarize, playbackActivity, updateMeterBand, spectrumTarget, paintShellTrail, shellCommands, shellLabel, formatTrackTime, nextTrack },
      apply(ctx) {
        ctx.effect(() => () => {
          bgm.audio?.pause();
          void bgm.graph?.context.close().catch(() => {});
          Object.assign(bgm, { audio: null, graph: null, loaded: false, trackName: '', trackId: null });
        }, 'youth-mode: BGM cleanup');
        ctx.effect(() => ctx.locale.register(NS, { zh: ZH, en: EN }), 'youth-mode: dictionaries');
        ctx.slots.inject('conversation.input.dock', () =>
          ctx.slots.register({
            name: 'conversation.input.dock',
            id: 'youth-mode-music',
            order: -10,
            locale: NS,
            inject: (sessionId) => ({
              source: ctx.sessions.binding(sessionId)?.eventSource ?? EMPTY_SOURCE,
              t: (key) => ctx.locale.bind(NS)(key),
            }),
          }, MusicDock),
        );
      },
    };
  },
});
