# busybar-mpris

A **Linux now-playing widget** for the [BUSY Bar](https://busy.bar) device, adapted from the [busybar-webos](https://github.com/axelmarciano/busybar-webos) `now-playing` widget.

Reads whatever is currently playing on your Linux machine via **MPRIS** (the standard D-Bus media player protocol), and renders it on the BUSY Bar's 72×16 px front display with the source logo, a scrolling title/artist line, progress bar, and optional animated EQ bars.

## Features

- Works with any MPRIS-compatible player: Spotify, Firefox, Chromium, VLC, rhythmbox, mpv, and more
- Source logo when the player is recognized (Spotify, YouTube, VLC, TIDAL, Deezer, SoundCloud, Twitch, browsers)
- Scrolling title and artist lines
- 1 px progress bar at the bottom of the display (accent colour per source)
- Optional 4-bar animated EQ visualizer
- Button press → play/pause toggle
- Encoder wheel → system volume (via `pactl` / `amixer` fallback)
- Falls back from `playerctl` to raw `gdbus` D-Bus calls when playerctl is not installed

## Requirements

- Linux with a D-Bus session bus (any modern desktop)
- `playerctl` (**recommended**) — covers every MPRIS player:
  ```sh
  sudo apt install playerctl        # Debian/Ubuntu
  sudo dnf install playerctl        # Fedora
  sudo pacman -S playerctl          # Arch
  ```
- Without `playerctl`, the widget falls back to `gdbus` (usually available on any GNOME/GTK desktop)
- Volume control: `pactl` (PipeWire / PulseAudio) or `amixer` (ALSA) as fallback
- [transliteration](https://www.npmjs.com/package/transliteration) peer dependency (already included in busybar-webos)

## Installation

This widget is designed to be dropped into a [busybar-webos](https://github.com/axelmarciano/busybar-webos) installation:

```sh
# From inside busybar-webos/
git clone https://github.com/tomasdev/busybar-mpris widgets/busybar-mpris
```

The widget will appear as **"Now Playing (Linux)"** in the portal.

## Configuration

| Option | Type | Default | Description |
|---|---|---|---|
| `visualizer` | boolean | `false` | Show animated EQ bars at the right edge |
| `priority` | number | `95` | Draw priority (1–100); 90+ shows over a running BUSY session |

## How it works

Every 3 seconds the widget calls `playerctl status` + `playerctl metadata` (or falls back to `gdbus` D-Bus property calls) to get the current playback state. It then builds a compact element list for the device:

```
┌────────────────────────────────────────────────────────────────────────┐
│[icon]  Title (scrolling)                              [EQ bars]        │
│        Artist (scrolling)                                              │
│████████████████░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░│ ← progress bar
└────────────────────────────────────────────────────────────────────────┘
 ↑ 16×16px                                              ↑ x=60 (optional)
```

- The icon + text redraw only when the content changes; the progress bar updates independently so scrolling is not interrupted.
- Elements are never `clear()`-ed — idle elements are parked at `y: -30` off-screen. This avoids briefly handing control of the display back to the firmware.

## Platform support

| Platform | Status |
|---|---|
| Linux | ✅ Supported (this widget) |
| macOS | ✅ Use the original [busybar-webos](https://github.com/axelmarciano/busybar-webos) widget |
| Windows | ✅ Use the original [busybar-webos](https://github.com/axelmarciano/busybar-webos) widget |

## Standalone type-checking

The `src/` directory contains minimal TypeScript stubs for the busybar-webos core types (`Widget`, `DisplayElement`, `DeviceInputEvent`). This lets you run `tsc --noEmit` outside of the monorepo:

```sh
npm install
npx tsc --noEmit
```

## Credits

Based on the [now-playing widget](https://github.com/axelmarciano/busybar-webos/tree/main/widgets/now-playing) by [@axelmarciano](https://github.com/axelmarciano).

## License

MIT
