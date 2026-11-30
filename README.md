# Dalga

<p align="center">
  <img src="promotion/dalga-readme-logo.png" alt="Dalğa logo" width="280">
</p>

Dalğa is an audio-reactive live wallpaper designed for GNOME Shell. Music brings
the wave to life, silence lets it drift, and track changes can bring in a new
palette. Use the Dalga button in the top bar to start or stop the animation.

[Version 1.1.0](https://github.com/kazz1mov/dalga/releases/tag/v1.1.0) adds frame
rate controls, Quiet mode, softer edge light, and a more responsive rhythm.

## Install

**Compatibility** · GNOME Shell 48. Tested on Debian 13. GNOME Shell is
available on several Linux distributions. Check your version with
`gnome-shell --version`.

### GNOME Extensions

Once Dalga is listed, search for **Dalga** in the
[GNOME Extensions catalog](https://extensions.gnome.org/) and select **Install**.
Enable Dalga in the **Extensions** app if prompted, then click its top-bar
button to start the wallpaper.

### GitHub download

1. Open the [latest GitHub release](https://github.com/kazz1mov/dalga/releases/latest)
   and select **Download Dalga (ZIP)**.
2. Install or upgrade Dalga with the downloaded ZIP. For the 1.1.0 file saved in
   **Downloads**, run:

   ```sh
   gnome-extensions install --force "$HOME/Downloads/dalga-1.1.0.shell-extension.zip"
   ```

3. Sign out and back in, then turn on **Dalga** in the **Extensions** app.
   Click the Dalga button in the top bar to start it.

### Audio support

Audio response uses GStreamer with PulseAudio support, including PipeWire's
PulseAudio service. The animation uses the default audio output. Music
players that provide MPRIS track information can trigger a palette change.
Audio samples are analyzed locally in memory.

If the Dalga button shows an audio support warning on Debian 13, install the
GStreamer components and restart the GNOME session:

```sh
sudo apt install gir1.2-gstreamer-1.0 gir1.2-gst-plugins-base-1.0 \
    gstreamer1.0-plugins-base gstreamer1.0-plugins-good
```

## Frame rate and Quiet mode

Right-click the **Dalga** button in the GNOME top bar to open the menu.

<p align="center">
  <img src="promotion/dalga-modes.png" alt="Dalga's GNOME top-bar menu with High, Normal, Power Saver, and Quiet mode" width="680">
</p>

| Frame rate mode | Target |
| --- | --- |
| High | Up to 120 FPS |
| Normal (default) | Up to 60 FPS |
| Power Saver | Up to 24 FPS |

The target is capped by the display's refresh rate. **Quiet mode** works with
any frame rate. The wave drifts at its own pace and gradually changes colors,
including while music is playing.

## Preview

A few examples of the colors Dalga can show while music is playing.
Click any screenshot to open it at full size.

| Orange and pink | Blue and violet | Teal and green |
| --- | --- | --- |
| [![Dalga in orange and pink](promotion/dalga-orange-pink.png)](promotion/dalga-orange-pink.png) | [![Dalga in blue and violet](promotion/dalga-blue-violet.png)](promotion/dalga-blue-violet.png) | [![Dalga in teal and green](promotion/dalga-teal-green.png)](promotion/dalga-teal-green.png) |

### Without audio

When audio goes quiet, the wave softens and keeps drifting.

<p align="center">
  <a href="promotion/dalga-quiet.png"><img src="promotion/dalga-quiet.png" alt="Dalga's softer wave without audio" width="400"></a>
</p>

## Source

- `dalga/extension.js` adds the top-bar switch and manages start and stop.
- `dalga/wallpaper.js` animates the wallpaper and Activities backgrounds.
- `dalga/audio.js` reads the default output and measures volume and frequency bands.
- `dalga/tracks.js` listens for track changes on the session bus.
- `dalga/wave.glsl` draws the wallpaper.

## Build a release

```sh
python3 pack.py dalga@kazz1mov.github.io https://github.com/kazz1mov/dalga \
    --output dalga.shell-extension.zip
```

Keep the same UUID for future uploads to GNOME Extensions. Test playback,
silence, track changes, Activities transitions, and stopping the wallpaper
before submitting each version.

Dalga is licensed under [GPL-2.0-or-later](dalga/COPYING).
