// SPDX-License-Identifier: GPL-2.0-or-later

import {getMixerControl} from 'resource:///org/gnome/shell/ui/status/volume.js';

const SAMPLE_RATE = 12000;
const CHANNELS = 2;
const MAX_BUFFERS = 8;
const BANDS = ['bass', 'mid', 'high'];
const LEVELS = ['level', ...BANDS];

function filterCoefficient(frequency) {
    return 1 - Math.exp(-2 * Math.PI * frequency / SAMPLE_RATE);
}

const DC = filterCoefficient(20);
const LOW = filterCoefficient(160);
const MID = filterCoefficient(1700);

export class SoundMonitor {
    constructor(onState) {
        this._onState = onState;
        this._mixer = getMixerControl();
        this._sinkChanged = this._mixer.connect('default-sink-changed', () => {
            this._stop();
            this._retryAt = 0;
        });
        this._retryAt = 0;
        this._closed = false;
        this._gst = null;
        this._setState('waiting');
        this._load();
    }

    async _load() {
        try {
            const [{default: Gst}] = await Promise.all([
                import('gi://Gst?version=1.0'),
                import('gi://GstApp?version=1.0'),
            ]);
            if (this._closed)
                return;
            Gst.init(null);
            if (['pulsesrc', 'audioconvert', 'audioresample', 'appsink']
                .some(name => !Gst.ElementFactory.find(name))) {
                this._setState('missing');
                return;
            }
            this._gst = Gst;
        } catch {
            if (!this._closed)
                this._setState('missing');
        }
    }

    _setState(state) {
        if (state === this._state)
            return;
        this._state = state;
        this._onState(state);
    }

    _start() {
        const Gst = this._gst;
        this._pipeline = Gst.parse_launch(
            'pulsesrc name=source latency-time=20000 buffer-time=100000 ! ' +
            'audioconvert ! audioresample ! audio/x-raw,format=S16LE,rate=12000,channels=2 ! ' +
            'appsink name=pcm emit-signals=false max-buffers=8 drop=true sync=false');
        const source = this._pipeline.get_by_name('source');
        source.device = '@DEFAULT_MONITOR@';
        this._sink = this._pipeline.get_by_name('pcm');
        this._bus = this._pipeline.get_bus();
        this._filters = Array.from({length: CHANNELS}, () => ({dc: 0, low: 0, mid: 0}));
        this._rhythm = Object.fromEntries(BANDS.map(name => [name, {average: 0, previous: 0}]));
        return this._pipeline.set_state(Gst.State.PLAYING) !== Gst.StateChangeReturn.FAILURE;
    }

    read(now) {
        if (!this._gst || this._closed)
            return null;
        if (!this._pipeline) {
            if (now < this._retryAt)
                return null;
            this._setState('waiting');
            if (!this._start())
                return this._retry(now);
            this._lastSample = now;
        }

        const Gst = this._gst;
        const failure = this._bus.pop_filtered(Gst.MessageType.ERROR | Gst.MessageType.EOS);
        if (failure)
            return this._retry(now);

        const power = {level: 0, bass: 0, mid: 0, high: 0};
        const block = {level: 0, bass: 0, mid: 0, high: 0};
        let count = 0;
        let onset = 0;
        for (let i = 0; i < MAX_BUFFERS; i++) {
            const sample = this._sink.try_pull_sample(0);
            if (!sample)
                break;
            const buffer = sample.get_buffer();
            const bytes = buffer.extract_dup(0, buffer.get_size());
            for (const name of LEVELS)
                block[name] = 0;
            const blockCount = this._measure(bytes, block);
            if (!blockCount)
                continue;
            count += blockCount;
            for (const name of LEVELS)
                power[name] += block[name];
            onset = Math.max(onset, this._detectOnset(block, blockCount));
        }
        if (!count)
            return now - this._lastSample > 5000000 ? this._retry(now) : null;

        this._lastSample = now;
        this._setState('ready');
        for (const name of LEVELS)
            power[name] = Math.sqrt(power[name] / count);
        return {...power, onset};
    }

    _detectOnset(power, count) {
        const duration = count / CHANNELS / SAMPLE_RATE;
        const follow = 1 - Math.exp(-duration / 0.28);
        let onset = 0;
        for (const name of BANDS) {
            const band = this._rhythm[name];
            const level = Math.sqrt(power[name] / count);
            // Compare each band with its recent level so a steady bass note
            // does not mask a softer attack in the mids or highs.
            const threshold = Math.max(band.previous * 1.10, band.average * 1.13);
            const rise = (level - threshold - 0.0012) / (0.004 + 0.65 * band.average);
            onset = Math.max(onset, rise);
            band.average += (level - band.average) * follow;
            band.previous = level;
        }
        return Math.min(1, onset) ** 2;
    }

    _measure(bytes, power) {
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        const count = Math.floor(view.byteLength / (CHANNELS * 2)) * CHANNELS;
        for (let i = 0; i < count; i++) {
            const filter = this._filters[i % CHANNELS];
            const sample = view.getInt16(i * 2, true) / 32768;
            filter.dc += DC * (sample - filter.dc);
            const value = sample - filter.dc;
            filter.low += LOW * (value - filter.low);
            filter.mid += MID * (value - filter.mid);
            power.level += value * value;
            power.bass += filter.low * filter.low;
            power.mid += (filter.mid - filter.low) ** 2;
            power.high += (value - filter.mid) ** 2;
        }
        return count;
    }

    _retry(now) {
        this._stop();
        this._retryAt = now + 1800000;
        this._setState('waiting');
        return null;
    }

    _stop() {
        if (this._pipeline)
            this._pipeline.set_state(this._gst.State.NULL);
        this._pipeline = null;
        this._bus = null;
        this._sink = null;
    }

    destroy() {
        this._closed = true;
        this._mixer.disconnect(this._sinkChanged);
        this._stop();
    }
}
