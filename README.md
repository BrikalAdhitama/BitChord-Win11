<div align="center">

<br/>

<img src="Logo.png" alt="BitChord app icon" width="144" />

# BitChord — Windows 11 Edition

### Custom Windows 11 Desktop YouTube Music Client by **[BrikalAdhitama](https://github.com/BrikalAdhitama)**

Built on top of official **[TeamBitChord/BitChord-PC](https://github.com/TeamBitChord/BitChord-PC)** (`v1.12.0` base → **Win11 & Linux Edition `v1.14.6`**)

<br/>

[![Latest release](https://img.shields.io/github/v/release/BrikalAdhitama/BitChord-Win11?style=for-the-badge&labelColor=0d1117)](https://github.com/BrikalAdhitama/BitChord-Win11/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/BrikalAdhitama/BitChord-Win11/total?style=for-the-badge&labelColor=0d1117)](https://github.com/BrikalAdhitama/BitChord-Win11/releases)
[![License](https://img.shields.io/github/license/BrikalAdhitama/BitChord-Win11?style=for-the-badge&labelColor=0d1117)](https://github.com/BrikalAdhitama/BitChord-Win11/blob/main/LICENSE)

<br/>

[**Preview**](#preview) · [**What's Custom**](#whats-custom-in-win11-edition) · [**Download**](#download--install) · [**Build from Source**](#build-from-source) · [**Credits**](#credits--upstream)

</div>

> [!IMPORTANT]
> This is a personal Windows 11 custom edition forked from [TeamBitChord/BitChord-PC](https://github.com/TeamBitChord/BitChord-PC) under **GNU GPL v3**. BitChord is not affiliated with, endorsed by, or connected to YouTube or Google in any way.

---

## Preview

<p align="center">
  <img src="docs/preview-home.png" alt="BitChord Windows 11 Edition — integrated top player bar, live accent sidebar, and spectrum visualizer" width="100%" />
</p>

---

## What's Custom in Win11 Edition

Everything from **BitChord PC v1.12.0** (Karaoke Mode, Automix DJ planner, BitChord Connect Mobile ↔ PC, Hi-Res Add-ons, Scrobbling, Discord RPC, Spotify integration, Listen Together), enhanced with:

- **Two Cohesive UI Styles — `Simple` (Matte) & `Glassy` (Liquid Glass)** — Switch cleanly between 100% solid matte Windows 11 surfaces and full-app translucent liquid glass across the sidebar, top player bar, LCD pill, settings, menus, cards, dialogs, lyrics, Full-Screen Player, and Floating Mini Player — polished for both Dark and Light themes.
- **Floating Always-on-Top Mini Player (`Ctrl+Shift+M`)** — Compact multitasking card with cover art, Explicit `(E)` badge, quick Favorite star (synced live with YouTube Music), Prev/Play-Pause/Next controls, vertical drag/scroll volume rail, interactive seek bar, true always-on-top Z-order over Windows apps & BitChord itself, remembered multi-monitor position, and optional **Auto-show When Minimized**.
- **10-Band Parametric Equalizer** — Studio-grade 10-band Web Audio equalizer (`32 Hz` – `16 kHz`) with Preamp, live SVG frequency response curve, curated presets (*Flat, Bass Boost, Vocal, Studio, Late Night, Electronic, Acoustic, Rock*), mouse-wheel fine-tuning (`±0.5 dB`), double-click reset, and a live active indicator dot in the top player bar.
- **Listening Stats & Local Wrapped (100% Private)** — Tracks your listening time, Top Songs (click to play), Top Artists, 24-hour listening rhythm, daily streaks, and exports a shareable high-DPI **Wrapped PNG poster** tinted with your active accent — stored 100% locally on your PC.
- **Multi-Account Profile Switcher** — Run 2+ completely isolated Google / YouTube Music, Spotify, and Discord profiles inside one app (separate Electron session partitions) with 1-click switching while sharing offline downloads & ONNX models.
- **Live Desktop Accent Sync (`Win 11 Auto` / `Desktop Auto`) & Adaptive Cover Art (`Cover Art`)** — Reads Windows 11's live Desktop Accent & Start tint (`Explorer\Accent`) or Linux KDE Plasma / XDG Desktop Portal live accent color, or extracts smooth GPU-crossfaded album palettes, dynamically re-rendering the taskbar & system tray icon to match.
- **Real-Time Audio Visualizer (`Off` / `Minimal` / `Expressive`)** — Post-EQ Web Audio FFT `AnalyserNode` driving minimalist 5-bar spectrum meters inside the top LCD bar, a bass-reactive ambient halo behind Full-Screen artwork, and a 32-band spectrum ribbon (0% idle CPU when paused or hidden).
- **Windows Taskbar Live Playback Progress & True Full-Screen (`F11`)** — Real-time playback progress on the Windows 11 taskbar icon (amber when paused) plus frameless full-screen that cleanly covers the taskbar.
- **YouTube Music Category Filters & Accurate Track Matching** — Instant **`All` · `Songs` · `Videos` · `Albums` · `Artists` · `Playlists`** search pills, plus fixed *Prefer Music Only* matching so songs never get swapped to uncredited remixes or wrong recordings.
- **In-App Offline Downloads & Dedicated Win11 Auto-Updater** — Offline tracks, synced lyrics, and animated covers stay cleanly inside `%APPDATA%\BitChord\offline`, and the built-in updater checks only **`BrikalAdhitama/BitChord-Win11`** releases with SHA-256 verification.

---

## Download & Install

Grab the latest Windows x64 NSIS installer from [**Releases**](https://github.com/BrikalAdhitama/BitChord-Win11/releases/latest):

- **Windows (x64):** `BitChord-Win11-1.14.6-win-x64.exe`
- **Linux (x64):** `BitChord-Win11-1.14.6-linux-x86_64.AppImage` / `BitChord-Win11-1.14.6-linux-amd64.deb`
- **Checksums:** `SHA256SUMS.txt`

> [!NOTE]
> The installer is not code-signed. If Windows SmartScreen appears, click **More info → Run anyway**.

---

## Build from Source

Requirements: **Node.js 22+**, **pnpm**.

```bash
pnpm install
# Optional: create app/.env.local with VITE_PARTY_SERVER_URL if using Listen Together
pnpm --filter @bitchord/desktop build:app
# Windows x64 NSIS installer:
pnpm --filter @bitchord/desktop exec electron-builder --win --x64 --publish never
# Linux x64 AppImage & .deb:
pnpm --filter @bitchord/desktop exec electron-builder --linux --x64 --publish never
```

The NSIS installer and unpacked app will be generated inside `desktop/release/`.

---

## Credits & Upstream

- **Original BitChord Desktop & Android:** [Kushagra Singh](https://github.com/kushagrasinghx) & [TeamBitChord Contributors](https://github.com/TeamBitChord/BitChord-PC/graphs/contributors)
- **Windows 11 Edition Mod:** [BrikalAdhitama](https://github.com/BrikalAdhitama)
- **License:** [GNU General Public License v3.0](LICENSE)
