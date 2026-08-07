import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);

/**
 * Linux now-playing source — reads and controls whatever the OS reports as
 * playing via MPRIS (Media Player Remote Interfacing Specification) over
 * D-Bus.
 *
 * Primary path: `playerctl` CLI — covers every MPRIS-compliant player
 * (Spotify, VLC, Firefox, Chromium, rhythmbox, clementine, mpv…).
 *
 * Fallback (if playerctl is not installed): raw `dbus-send` / `gdbus` calls
 * against `org.mpris.MediaPlayer2.*` — reads the first active player found.
 *
 * Volume: uses `pactl` (PulseAudio / PipeWire) to adjust sink volume.
 */

export interface NowPlayingState {
  state: 'playing' | 'paused' | 'idle';
  title?: string;
  artist?: string;
  /** Seconds into the track; absent when the source does not report it */
  position?: number;
  /** Track length in seconds; absent when unknown */
  duration?: number;
  /** Lowercased player identity string */
  sourceId?: string;
}

export function platformSupported(): boolean {
  return process.platform === 'linux';
}

/** playerctl is not installed. */
export class PlayerctlMissingError extends Error {}

/** No MPRIS players are currently registered on D-Bus. */
export class NoMprisPlayerError extends Error {}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/** Returns true when the `playerctl` binary is available. */
export async function hasPlayerctl(): Promise<boolean> {
  return (await playerctlPath()) !== null;
}

/** Reads whatever the system reports as now playing. */
export async function readNowPlaying(): Promise<NowPlayingState> {
  const pc = await playerctlPath();
  if (pc) return readViaPlayerctl(pc);
  return readViaDBus();
}

/** Toggles play/pause on the current system media session. */
export async function togglePlayPause(sourceId?: string): Promise<void> {
  const pc = await playerctlPath();
  if (pc) {
    const args: string[] = [];
    if (sourceId) args.push('--player', sourceId);
    args.push('play-pause');
    await run(pc, args).catch(() => {});
    return;
  }
  await dbusToggle(sourceId);
}

/**
 * Changes the system sink volume by `delta` percent (positive = louder).
 * Uses `pactl` (PulseAudio / PipeWire compatible).
 */
export async function adjustVolume(delta: number, _sourceId?: string): Promise<void> {
  if (delta === 0) return;
  const sign = delta > 0 ? '+' : '-';
  const pct = `${sign}${Math.abs(Math.round(delta))}%`;
  try {
    await run('pactl', ['set-sink-volume', '@DEFAULT_SINK@', pct]);
  } catch {
    // pactl not available — try amixer as fallback
    try {
      const amixerSign = delta > 0 ? '+' : '-';
      await run('amixer', ['-q', 'sset', 'Master', `${Math.abs(Math.round(delta))}%${amixerSign}`]);
    } catch {
      // Both failed — silently ignore; volume adjustment is best-effort
    }
  }
}

// ---------------------------------------------------------------------------
// playerctl path resolution (cached, like media-control on macOS)
// ---------------------------------------------------------------------------

let _playerctlPath: string | null | undefined;

async function playerctlPath(): Promise<string | null> {
  if (_playerctlPath !== undefined) return _playerctlPath;
  for (const bin of ['playerctl', '/usr/bin/playerctl', '/usr/local/bin/playerctl']) {
    try {
      await run(bin, ['--version']);
      _playerctlPath = bin;
      return bin;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
        // Binary exists but errored (e.g. permission issue) — still use it
        _playerctlPath = bin;
        return bin;
      }
    }
  }
  _playerctlPath = null;
  return null;
}

// ---------------------------------------------------------------------------
// playerctl implementation
// ---------------------------------------------------------------------------

/**
 * Known MPRIS player name substrings → icon/accent mapping hint (returned as
 * `sourceId` so the caller in index.ts can pick the right logo).
 */
const MPRIS_SOURCE_IDS: { match: RegExp; id: string }[] = [
  { match: /spotify/i, id: 'spotify' },
  { match: /firefox|mozilla/i, id: 'firefox' },
  { match: /chromium|chrome/i, id: 'chrome' },
  { match: /vlc/i, id: 'vlc' },
  { match: /rhythmbox/i, id: 'rhythmbox' },
  { match: /clementine/i, id: 'clementine' },
  { match: /lollypop/i, id: 'lollypop' },
  { match: /elisa/i, id: 'elisa' },
  { match: /mpv/i, id: 'mpv' },
  { match: /strawberry/i, id: 'strawberry' },
  { match: /tidal/i, id: 'tidal' },
  { match: /deezer/i, id: 'deezer' },
  { match: /youtube.?music|ytmusic/i, id: 'youtube' },
];

function normalizeSourceId(player: string): string {
  const lower = player.toLowerCase();
  return MPRIS_SOURCE_IDS.find((s) => s.match.test(lower))?.id ?? lower;
}

async function readViaPlayerctl(pc: string): Promise<NowPlayingState> {
  // Get the status of the most relevant player (highest priority active one)
  let status: string;
  try {
    const { stdout } = await run(pc, ['status'], { timeout: 2000 });
    status = stdout.trim().toLowerCase();
  } catch {
    return { state: 'idle' };
  }

  if (status !== 'playing' && status !== 'paused') {
    return { state: 'idle' };
  }

  // Get metadata in a single call using a format template
  let title = '';
  let artist = '';
  let positionUs = 0;
  let lengthUs = 0;
  let playerName = '';

  try {
    const { stdout: metaOut } = await run(
      pc,
      [
        'metadata',
        '--format',
        '{{title}}\n{{artist}}\n{{position}}\n{{mpris:length}}\n{{playerName}}',
      ],
      { timeout: 2000 }
    );
    const lines = metaOut.split('\n');
    title = lines[0]?.trim() ?? '';
    artist = lines[1]?.trim() ?? '';
    positionUs = parseInt(lines[2]?.trim() ?? '0', 10) || 0;
    lengthUs = parseInt(lines[3]?.trim() ?? '0', 10) || 0;
    playerName = lines[4]?.trim() ?? '';
  } catch {
    // Metadata fetch failed — return status-only state
    return { state: status as 'playing' | 'paused' };
  }

  const sourceId = playerName ? normalizeSourceId(playerName) : undefined;

  return {
    state: status as 'playing' | 'paused',
    title: title || undefined,
    artist: artist || undefined,
    // MPRIS reports microseconds; convert to seconds
    position: positionUs > 0 ? positionUs / 1_000_000 : undefined,
    duration: lengthUs > 0 ? lengthUs / 1_000_000 : undefined,
    sourceId,
  };
}

// ---------------------------------------------------------------------------
// D-Bus fallback (gdbus / dbus-send)
// ---------------------------------------------------------------------------

/**
 * Lists MPRIS players currently registered on the session D-Bus.
 * Returns names like "org.mpris.MediaPlayer2.spotify".
 */
async function listMprisPlayers(): Promise<string[]> {
  try {
    const { stdout } = await run(
      'gdbus',
      ['call', '--session', '--dest', 'org.freedesktop.DBus',
       '--object-path', '/org/freedesktop/DBus',
       '--method', 'org.freedesktop.DBus.ListNames'],
      { timeout: 3000 }
    );
    // Output: (['name1', 'name2', ...],)
    const match = stdout.match(/\[([^\]]*)\]/);
    if (!match) return [];
    return match[1]
      .split(',')
      .map((s) => s.trim().replace(/^'|'$/g, '').replace(/^"|"$/g, ''))
      .filter((s) => s.startsWith('org.mpris.MediaPlayer2.'));
  } catch {
    return [];
  }
}

async function getDbusProperty(
  dest: string,
  iface: string,
  prop: string
): Promise<string> {
  const { stdout } = await run(
    'gdbus',
    [
      'call', '--session',
      '--dest', dest,
      '--object-path', '/org/mpris/MediaPlayer2',
      '--method', 'org.freedesktop.DBus.Properties.Get',
      iface, prop,
    ],
    { timeout: 2000 }
  );
  return stdout.trim();
}

function extractStringFromVariant(raw: string): string {
  // gdbus outputs variants like: (<'value'>,) or  (<"value">,)
  const m = raw.match(/<['"](.*?)['"]>/s);
  return m ? m[1] : '';
}

function extractDictValue(raw: string, key: string): string {
  // Look for 'key': <value> in the metadata dict output
  const re = new RegExp(`'${key}':\\s*<([^>]*)>`);
  const m = raw.match(re);
  return m ? m[1].replace(/^['"]|['"]$/g, '').trim() : '';
}

function extractInt64FromVariant(raw: string): number {
  const m = raw.match(/<int64\s+(\d+)>|<(\d+)>/);
  if (m) return parseInt(m[1] ?? m[2], 10);
  const numM = raw.match(/(\d{6,})/); // microseconds are large numbers
  return numM ? parseInt(numM[1], 10) : 0;
}

async function readViaDBus(): Promise<NowPlayingState> {
  const players = await listMprisPlayers();
  if (players.length === 0) return { state: 'idle' };

  for (const dest of players) {
    try {
      const statusRaw = await getDbusProperty(dest, 'org.mpris.MediaPlayer2.Player', 'PlaybackStatus');
      const status = extractStringFromVariant(statusRaw).toLowerCase();
      if (status !== 'playing' && status !== 'paused') continue;

      const metaRaw = await getDbusProperty(dest, 'org.mpris.MediaPlayer2.Player', 'Metadata');

      const title = extractDictValue(metaRaw, 'xesam:title');
      const artistRaw = extractDictValue(metaRaw, 'xesam:artist');
      const artist = artistRaw.replace(/[\[\]']/g, '').trim();
      const lengthRaw = extractDictValue(metaRaw, 'mpris:length');
      const duration = lengthRaw ? parseInt(lengthRaw, 10) / 1_000_000 : undefined;

      // Position is a separate property (not in metadata)
      let position: number | undefined;
      try {
        const posRaw = await getDbusProperty(dest, 'org.mpris.MediaPlayer2.Player', 'Position');
        const posUs = extractInt64FromVariant(posRaw);
        position = posUs > 0 ? posUs / 1_000_000 : undefined;
      } catch {
        // Position not available
      }

      const playerName = dest.replace('org.mpris.MediaPlayer2.', '');
      const sourceId = normalizeSourceId(playerName);

      return {
        state: status as 'playing' | 'paused',
        title: title || undefined,
        artist: artist || undefined,
        position,
        duration,
        sourceId,
      };
    } catch {
      continue;
    }
  }

  return { state: 'idle' };
}

async function dbusToggle(sourceId?: string): Promise<void> {
  const players = await listMprisPlayers();
  // If we know the source, try to match the player
  const target =
    sourceId
      ? players.find((p) => p.toLowerCase().includes(sourceId.toLowerCase())) ?? players[0]
      : players[0];
  if (!target) return;
  try {
    await run(
      'gdbus',
      [
        'call', '--session',
        '--dest', target,
        '--object-path', '/org/mpris/MediaPlayer2',
        '--method', 'org.mpris.MediaPlayer2.Player.PlayPause',
      ],
      { timeout: 2000 }
    );
  } catch {
    // Best-effort
  }
}
