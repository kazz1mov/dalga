// SPDX-License-Identifier: GPL-2.0-or-later

import Cogl from 'gi://Cogl';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {SoundMonitor} from './audio.js';
import {TrackWatcher} from './tracks.js';

const AUDIO_READ_INTERVAL_US = 33_000;
const AUDIBLE_LEVEL = 0.0018;
const QUIET_COLOR_CYCLE_SECONDS = 72;

function wrapHue(hue) {
    return hue - Math.floor(hue);
}

function hueDifference(from, to) {
    return wrapHue(to - from + 0.5) - 0.5;
}

function hueColor(hue, saturation, value) {
    return [5, 3, 1].map(offset => {
        const sector = (offset + wrapHue(hue) * 6) % 6;
        const channel = Math.max(0, Math.min(sector, 4 - sector, 1));
        return value * (1 - saturation * channel);
    });
}

function paletteForHue(hue) {
    return [
        hueColor(hue, 0.91, 0.98),
        hueColor(hue - 0.13, 0.93, 0.77),
        hueColor(hue + 0.12, 0.89, 0.91),
    ];
}

function follow(value, target, dt, seconds) {
    return value + (target - value) * (1 - Math.exp(-dt / seconds));
}

function meter(value, gain) {
    return Math.min(1, 1 - Math.exp(-Math.max(0, value) * gain));
}

function trackHash(track) {
    let hash = 2166136261;
    for (const char of track)
        hash = Math.imul(hash ^ char.codePointAt(0), 16777619);
    return hash >>> 0;
}

let shaderSource;
const WaveEffect = GObject.registerClass({GTypeName: 'DalgaWallpaperEffect'},
class WaveEffect extends Shell.GLSLEffect {
    vfunc_build_pipeline() {
        this.add_glsl_snippet((Cogl.SnippetHook ?? Shell.SnippetHook).FRAGMENT, shaderSource,
            'cogl_color_out.rgb = waveColor(cogl_tex_coord_in[0].st) * cogl_color_out.a;', false);
    }

    update(motion, geometry, colors, pulse, queueRepaint) {
        this._uniforms ??= ['dalgaMotion', 'dalgaGeometry', 'dalgaCore', 'dalgaMist', 'dalgaEdge', 'dalgaPulse']
            .map(name => this.get_uniform_location(name));
        const values = [motion, geometry, ...colors, [pulse]];
        for (const [index, value] of values.entries())
            this.set_uniform_float(this._uniforms[index], value.length, value);
        if (queueRepaint)
            this.queue_repaint();
    }
});

export class Wallpaper {
    constructor(path, onState, frameRate, quiet) {
        const [, bytes] = GLib.file_get_contents(GLib.build_filenamev([path, 'wave.glsl']));
        shaderSource = new TextDecoder().decode(bytes);
        this._backgroundEffects = new Map();
        this._paintId = 0;
        this._frame = null;
        this._sound = null;
        this._trackWatcher = null;
        this._onState = onState;
        this._timer = 0;
        this._time = Math.random() * 13;
        this._seed = Math.random() * 83 + 1;
        this._lastTick = GLib.get_monotonic_time();
        this._nextAudioRead = 0;
        this._lastAudio = 0;
        this._lastAudible = 0;
        this._measure = {level: 0, bass: 0, mid: 0, high: 0};
        this._drive = this._bass = this._treble = 0;
        this._pulse = 0;
        this._pulseTarget = 0;
        this._track = '';
        this._hasPlayingPlayer = false;
        this._hue = this._targetHue = this._soundHue = 0.66;
        this._spectralMix = 0;
        try {
            this._tick();
            this._paintId = global.stage.connect('before-paint', () => {
                if (this._frame)
                    this._syncBackgrounds(...this._frame, false);
            });
            this.setQuiet(quiet);
            this.setFrameRate(frameRate);
        } catch (error) {
            this.destroy();
            throw error;
        }
    }

    setQuiet(quiet) {
        if (this._quiet === quiet)
            return;
        this._quiet = quiet;
        if (quiet) {
            this._stopAudioTracking();
            this._onState('quiet');
        } else {
            this._nextAudioRead = 0;
            this._targetHue = this._hue;
            this._spectralMix = 0;
            this._sound = new SoundMonitor(this._onState);
            this._trackWatcher = new TrackWatcher((track, playing) => {
                this._hasPlayingPlayer = playing;
                if (track)
                    this._setTrack(track);
            });
        }
    }

    _stopAudioTracking() {
        this._sound?.destroy();
        this._trackWatcher?.destroy();
        this._sound = this._trackWatcher = null;
        this._lastAudio = this._lastAudible = 0;
        this._hasPlayingPlayer = false;
        this._track = '';
    }

    setFrameRate(frameRate) {
        const interval = Math.ceil(1000 / frameRate);
        if (this._timer && this._frameInterval === interval)
            return;
        if (this._timer)
            GLib.source_remove(this._timer);
        this._frameInterval = interval;
        this._timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, interval, () => {
            this._tick();
            return GLib.SOURCE_CONTINUE;
        });
    }

    _setTrack(track) {
        if (track === this._track)
            return;
        let hue = trackHash(track) / 0x100000000;
        if (Math.abs(hueDifference(this._targetHue, hue)) < 0.19)
            hue = wrapHue(hue + 0.5);
        this._targetHue = hue;
        this._track = track;
    }

    _syncBackgrounds(motion, colors, pulse, queueRepaint) {
        const pending = [
            Main.layoutManager._backgroundGroup,
            Main.layoutManager.overviewGroup,
        ];
        while (pending.length) {
            const actor = pending.pop();
            if (!(actor instanceof Meta.BackgroundActor)) {
                pending.push(...actor.get_children());
                continue;
            }
            const [width, height] = actor.get_size();
            const monitor = Main.layoutManager.primaryMonitor;
            const aspect = width > 0 && height > 0
                ? width / height
                : (monitor ? monitor.width / monitor.height : 1.6);
            if (!this._backgroundEffects.has(actor)) {
                const effect = new WaveEffect();
                actor.add_effect(effect);
                const destroyId = actor.connect('destroy', () => this._backgroundEffects.delete(actor));
                this._backgroundEffects.set(actor, {effect, destroyId});
            }
            this._backgroundEffects.get(actor).effect.update(
                motion, [aspect, this._seed], colors, pulse, queueRepaint && actor.mapped);
        }
    }

    _tick() {
        const now = GLib.get_monotonic_time();
        const dt = Math.max(0.001, Math.min((now - this._lastTick) / 1e6, 0.10));
        this._lastTick = now;
        this._pulseTarget *= Math.exp(-dt / 0.20);
        if (this._sound && now >= this._nextAudioRead) {
            this._nextAudioRead = now + AUDIO_READ_INTERVAL_US;
            const measurement = this._sound.read(now);
            if (measurement) {
                this._measure = measurement;
                this._lastAudio = now;
                if (measurement.level >= AUDIBLE_LEVEL) {
                    this._lastAudible = now;
                    this._pulseTarget = Math.max(this._pulseTarget, measurement.onset);
                }
            }
        }
        const audible = now - this._lastAudible < 380000 && now - this._lastAudio < 300000;
        const {level, bass, mid, high} = this._measure;
        this._pulse = follow(this._pulse, this._pulseTarget, dt, this._pulseTarget > this._pulse ? 0.075 : 0.21);
        const targetDrive = audible ? 0.46 + meter(level, 9.0) * 0.54 : 0;
        this._drive = follow(this._drive, targetDrive, dt, audible ? 0.16 : 0.44);
        this._bass = follow(this._bass, audible ? meter(bass, 12) : 0, dt, 0.10);
        this._treble = follow(this._treble, audible ? meter(high, 22) : 0, dt, 0.11);
        if (audible) {
            const balance = (0.55 * mid + high) / Math.max(0.001, bass + mid + high);
            this._soundHue = follow(this._soundHue, 0.02 + 0.84 * balance, dt, 1.4);
            this._spectralMix = follow(this._spectralMix, this._hasPlayingPlayer ? 0.10 : 0.86, dt, 1.1);
        }

        // Integrating the velocity keeps the flow phase continuous on play and pause.
        this._time += dt * (0.15 + 0.88 * this._drive + 0.64 * this._bass + 0.58 * this._pulse);
        const motion = [this._time, this._drive, this._bass, this._treble];
        if (this._quiet) {
            this._hue = wrapHue(this._hue + dt / QUIET_COLOR_CYCLE_SECONDS);
        } else {
            const target = this._targetHue + hueDifference(this._targetHue, this._soundHue) * this._spectralMix;
            this._hue = wrapHue(this._hue + follow(0, hueDifference(this._hue, target), dt, 0.66));
        }
        const colors = paletteForHue(this._hue);
        this._frame = [motion, colors, this._pulse];
        this._syncBackgrounds(...this._frame, true);
    }

    destroy() {
        if (this._timer)
            GLib.source_remove(this._timer);
        if (this._paintId)
            global.stage.disconnect(this._paintId);
        for (const [actor, {effect, destroyId}] of this._backgroundEffects) {
            actor.disconnect(destroyId);
            actor.remove_effect(effect);
        }
        this._backgroundEffects.clear();
        this._stopAudioTracking();
    }
}
