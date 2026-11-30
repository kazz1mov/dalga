// SPDX-License-Identifier: GPL-2.0-or-later

import Clutter from 'gi://Clutter';
import St from 'gi://St';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';

import {Wallpaper} from './wallpaper.js';

class DalgaController {
    constructor(path, uuid) {
        this._path = path;
        this._wallpaper = null;
        this._button = new PanelMenu.Button(0, 'Dalğa', true);
        this._icon = new St.Icon({style_class: 'system-status-icon'});
        this._button.add_child(this._icon);
        this._button.connect('button-press-event', (_button, event) => {
            if (event.get_button() !== 1)
                return Clutter.EVENT_PROPAGATE;
            this._toggle();
            return Clutter.EVENT_STOP;
        });
        this._button.connect('key-press-event', (_button, event) => {
            if (![Clutter.KEY_Return, Clutter.KEY_space, Clutter.KEY_KP_Enter].includes(event.get_key_symbol()))
                return Clutter.EVENT_PROPAGATE;
            this._toggle();
            return Clutter.EVENT_STOP;
        });
        this._setState('off');
        Main.panel.addToStatusArea(uuid, this._button);
    }

    _setState(state) {
        const display = {
            off: ['media-playback-start-symbolic', 'Start Dalğa'],
            ready: ['media-playback-pause-symbolic', 'Stop Dalğa'],
            waiting: ['view-refresh-symbolic', 'Stop Dalğa (waiting for audio output)'],
            missing: ['dialog-warning-symbolic', 'Stop Dalğa (GStreamer audio support unavailable)'],
        };
        const [icon, label] = display[state];
        this._icon.icon_name = icon;
        this._button.accessible_name = label;
    }

    _toggle() {
        if (this._wallpaper) {
            this._wallpaper.destroy();
            this._wallpaper = null;
            this._setState('off');
            return;
        }
        try {
            this._wallpaper = new Wallpaper(this._path, state => this._setState(state));
        } catch (error) {
            this._setState('off');
            Main.notify('Dalğa', 'The animated wallpaper could not start. See the GNOME Shell log for details.');
            console.error(error);
        }
    }

    destroy() {
        this._wallpaper?.destroy();
        this._button.destroy();
    }
}

export default class DalgaExtension extends Extension {
    enable() {
        this._controller = new DalgaController(this.path, this.uuid);
    }

    disable() {
        this._controller?.destroy();
        this._controller = null;
    }
}
