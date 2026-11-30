# Dalğa

Dalğa is a live wallpaper for GNOME Shell that moves with your sound. It settles
when playback goes quiet and blends into a new palette when a media player
announces a track change. Select the Dalğa button in the top bar to turn the
animation on or off.

## Requirements

The initial release targets GNOME Shell 48. Audio analysis uses GStreamer
through the PulseAudio plugin, which works with PulseAudio and with the
PipeWire PulseAudio service. The capture device is the default output monitor.
Audio samples are measured in memory and are never recorded or sent over the
network. Players that publish MPRIS metadata can trigger a palette change.

On Debian 13:

```sh
sudo apt install gir1.2-gstreamer-1.0 gir1.2-gst-plugins-base-1.0 \
    gstreamer1.0-plugins-base gstreamer1.0-plugins-good
```

If audio support is unavailable, Dalğa displays the quiet animation and a
warning icon appears in the top bar.

## Source

- `extension.js` adds the top-bar switch and manages start and stop.
- `wallpaper.js` animates the wallpaper and Activities backgrounds.
- `audio.js` reads the default output and measures volume and frequency bands.
- `tracks.js` listens for track changes on the session bus.
- `wave.glsl` draws the wallpaper.

## Build a release

Build the ZIP with Dalğa's permanent extension UUID and source URL.

```sh
python3 pack.py dalga@kazz1mov.github.io https://github.com/kazz1mov/dalga \
    --output dalga.shell-extension.zip
```

To test a package, install it in a GNOME 48 session, sign out and back in, and
enable it in the Extensions app. Click the top-bar button and test playback,
silence, track changes, Activities transitions, and turning off audio capture.

```sh
gnome-extensions install dalga.shell-extension.zip
```

Upload the release ZIP on the GNOME Extensions website. Use the same UUID for
later uploads so that they appear as versions of the same extension. List
additional GNOME Shell versions after checking them.

Dalğa uses the GPL-2.0-or-later license. See
`dalga/COPYING`.
