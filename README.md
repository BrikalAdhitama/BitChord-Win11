<div align="center">

<br/>
<br/>

<img src="Logo.png" alt="BitChord app icon" width="180" />

# BitChord — Windows 11 Edition

### Custom Matte Windows 11 Desktop YouTube Music Client by **[BrikalAdhitama](https://github.com/BrikalAdhitama)**

Built on top of official **[TeamBitChord/BitChord-PC](https://github.com/TeamBitChord/BitChord-PC)** (`v1.12.0` base → **Win11 Edition `v1.14.1`**)

<br/>

[![Latest release](https://img.shields.io/github/v/release/BrikalAdhitama/BitChord-Win11?style=for-the-badge&labelColor=0d1117)](https://github.com/BrikalAdhitama/BitChord-Win11/releases)
[![License](https://img.shields.io/github/license/BrikalAdhitama/BitChord-Win11?style=for-the-badge&labelColor=0d1117)](https://github.com/BrikalAdhitama/BitChord-Win11/blob/main/LICENSE)
[![Downloads](https://img.shields.io/github/downloads/BrikalAdhitama/BitChord-Win11/total?style=for-the-badge&labelColor=0d1117)](https://github.com/BrikalAdhitama/BitChord-Win11/releases)

<br/>

[**What's Custom**](#whats-custom-in-win11-edition) · [**Download**](#download--install) · [**Build from Source**](#build-from-source) · [**Credits**](#credits--upstream)

</div>

> [!IMPORTANT]
> This is a personal Windows 11 custom edition forked from [TeamBitChord/BitChord-PC](https://github.com/TeamBitChord/BitChord-PC) under **GNU GPL v3**. BitChord is not affiliated with, endorsed by, or connected to YouTube or Google in any way.

---

## What's Custom in Win11 Edition

Everything from **BitChord PC v1.12.0** (Karaoke Mode for every song, Automix DJ planner, BitChord Connect Mobile ↔ PC, Hi-Res Add-ons, Scrobbling, Discord RPC, Spotify integration, Listen Together), enhanced with:

- **Floating Always-on-Top Mini Player (`Ctrl+Shift+M`)** — Compact matte floating card designed for multitasking: cover art, song info, Prev/Play-Pause/Next controls, vertical drag/scroll volume rail, interactive seek bar with live timestamps, live theme sync (`Win 11 Auto` / `Cover Art` / `Dark` / `Light`), remembered screen position, Always-on-Top pin, and optional **Auto-show When Minimized** in Settings → Desktop.
- **10-Band Parametric Equalizer** — Clean studio-grade 10-band Web Audio equalizer (`32 Hz` – `16 kHz`) with Preamp, live SVG frequency response curve, curated presets (*Flat, Bass Boost, Vocal, Studio, Late Night, Electronic, Acoustic, Rock*), and quick access straight from the top player bar or Settings → Playback.
- **Listening Stats & Local Wrapped (100% Private)** — Tracks your listening time, Top Songs (click to play), Top Artists, 24-hour listening rhythm, daily streaks, and exports a shareable high-DPI **Wrapped PNG poster** tinted with your active accent — stored 100% locally on your PC.
- **Multi-Account Profile Switcher** — Run 2+ completely isolated Google / YouTube Music, Spotify, and Discord profiles inside one app (using separate Electron session partitions) with 1-click profile switching while sharing offline downloads & ONNX models.
- **Windows Taskbar Live Playback Progress** — Displays real-time song progress directly on the BitChord icon in the Windows 11 taskbar (amber when paused, toggleable in Settings → Desktop).
- **Live Windows 11 Desktop Accent Sync (`Win 11 Auto`)** — Automatically reads Windows 11's live Desktop Accent & Start tint (`Explorer\Accent`) to tint the matte UI, sidebar, top player bar, and dynamically re-renders the Windows taskbar & system tray icon.
- **Adaptive Cover Art Theme (`Cover Art`)** — Smooth GPU-composited color crossfade matching the playing album cover (keeping everything calm, matte, and legible — zero heavy glass glare) plus live taskbar/tray icon color adaptation.
- **Real-Time Audio Visualizer (`Off` / `Minimal` / `Expressive`)** — Post-EQ Web Audio FFT `AnalyserNode` driving minimalist 5-bar spectrum meters inside the top LCD bar, a warm bass-reactive ambient halo behind the Full-Screen artwork, and a crisp 32-band spectrum ribbon below the cover (0% idle CPU when paused or hidden).
- **Windows 11 Integrated Layout** — 52px integrated top player bar with overlap-free 2-column compact LCD, inline volume slider, tinted left sidebar with rounded inner content sheet, and a signature 2-column Full-Screen Player with hover controls & frosted bottom dock.
- **True Full-Screen Over Taskbar + `F11`** — Fixes Windows frameless maximized-to-fullscreen taskbar overlap and adds global `F11` toggle.
- **YouTube Music Category Filters** — Instant **`All` · `Songs` · `Videos` · `Albums` · `Artists` · `Playlists`** filter pills in Search with `Songs` prioritized right below Top Results while preserving covers/MVs.
- **In-App Offline Downloads Only** — Offline songs, synced lyrics, and animated cover art stay cleanly inside `%APPDATA%\BitChord\offline` instead of cluttering your `Music` folder.
- **Dedicated Win11 Edition Auto-Updater** — Automatically checks only **`BrikalAdhitama/BitChord-Win11`** GitHub Releases with SHA-256 verification, so you get official Win11 Edition updates without ever being overwritten by upstream vanilla builds.

---

## Download & Install

Grab the latest Windows x64 NSIS installer from [**Releases**](https://github.com/BrikalAdhitama/BitChord-Win11/releases):

- **Windows (x64):** `BitChord-Win11-1.14.1-win-x64.exe`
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
pnpm --filter @bitchord/desktop exec electron-builder --win --x64 --publish never
```

The NSIS installer and unpacked app will be generated inside `desktop/release/`.

---

## Credits & Upstream

- **Original BitChord Desktop & Android:** [Kushagra Singh](https://github.com/kushagrasinghx) & [TeamBitChord Contributors](https://github.com/TeamBitChord/BitChord-PC/graphs/contributors)
- **Windows 11 Edition Mod:** [BrikalAdhitama](https://github.com/BrikalAdhitama)
- **License:** [GNU General Public License v3.0](LICENSE)
