// SPDX-License-Identifier: GPL-2.0-or-later

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const MPRIS_PREFIX = 'org.mpris.MediaPlayer2.';
const MPRIS_PATH = '/org/mpris/MediaPlayer2';
const PLAYER_IFACE = 'org.mpris.MediaPlayer2.Player';
const PROPERTIES_IFACE = 'org.freedesktop.DBus.Properties';
const DBUS_NAME = 'org.freedesktop.DBus';

function dbusCall(bus, destination, path, iface, method, params, resultType, cancel) {
    return new Promise((resolve, reject) => {
        bus.call(destination, path, iface, method, params, new GLib.VariantType(resultType),
            Gio.DBusCallFlags.NO_AUTO_START, 1350, cancel, (connection, result) => {
                try {
                    resolve(connection.call_finish(result).deepUnpack()[0]);
                } catch (error) {
                    reject(error);
                }
            });
    });
}

export class TrackWatcher {
    constructor(onTrack) {
        this._bus = Gio.DBus.session;
        this._cancel = new Gio.Cancellable();
        this._onTrack = onTrack;
        this._revision = 0;
        this._timer = 0;
        this._current = '';
        const schedule = () => this._schedule();
        this._subscriptions = [
            this._bus.signal_subscribe(DBUS_NAME, DBUS_NAME, 'NameOwnerChanged',
                '/org/freedesktop/DBus', 'org.mpris.MediaPlayer2',
                Gio.DBusSignalFlags.MATCH_ARG0_NAMESPACE, schedule),
            this._bus.signal_subscribe(null, PROPERTIES_IFACE, 'PropertiesChanged',
                MPRIS_PATH, PLAYER_IFACE, Gio.DBusSignalFlags.NONE,
                (_bus, _sender, _path, _iface, _signal, parameters) => {
                    const [, changed, invalidated] = parameters.deepUnpack();
                    if ('Metadata' in changed || 'PlaybackStatus' in changed ||
                        invalidated.includes('Metadata') || invalidated.includes('PlaybackStatus'))
                        this._schedule();
                }),
        ];
        this._schedule();
    }

    _schedule() {
        this._revision++;
        if (this._timer)
            return;
        this._timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 85, () => {
            this._timer = 0;
            this._refresh(this._revision).catch(() => {});
            return GLib.SOURCE_REMOVE;
        });
    }

    async _refresh(revision) {
        const names = await dbusCall(this._bus, DBUS_NAME, '/org/freedesktop/DBus',
            DBUS_NAME, 'ListNames', null, '(as)', this._cancel);
        const players = await Promise.all(names.filter(name => name.startsWith(MPRIS_PREFIX))
            .map(async name => {
                try {
                    const props = await dbusCall(this._bus, name, MPRIS_PATH,
                        PROPERTIES_IFACE, 'GetAll', new GLib.Variant('(s)', [PLAYER_IFACE]),
                        '(a{sv})', this._cancel);
                    const meta = props.Metadata?.deepUnpack() ?? {};
                    const title = meta['xesam:title']?.deepUnpack();
                    const artist = meta['xesam:artist']?.deepUnpack()?.join(', ');
                    const album = meta['xesam:album']?.deepUnpack();
                    const url = meta['xesam:url']?.deepUnpack();
                    const id = meta['mpris:trackid']?.deepUnpack();
                    const track = [title, artist, album, url].filter(Boolean).join('\n') ||
                        (id && !id.endsWith('/NoTrack') ? name + id : '');
                    return {name, track, status: props.PlaybackStatus?.deepUnpack()};
                } catch {
                    return null;
                }
            }));
        if (this._cancel.is_cancelled() || revision !== this._revision)
            return;

        const candidates = players.filter(player => player?.track);
        const playing = candidates.filter(player => player.status === 'Playing');
        const selected = playing.find(player => player.name === this._current) ??
            playing[0] ?? candidates.find(player => player.name === this._current) ??
            candidates.find(player => player.status === 'Paused');
        this._current = selected?.name ?? '';
        this._onTrack(selected?.track, selected?.status === 'Playing');
    }

    destroy() {
        this._cancel.cancel();
        if (this._timer)
            GLib.source_remove(this._timer);
        for (const id of this._subscriptions)
            this._bus.signal_unsubscribe(id);
    }
}
