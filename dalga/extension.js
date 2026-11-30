// SPDX-License-Identifier: GPL-2.0-or-later

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import St from 'gi://St';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import {Wallpaper} from './wallpaper.js';

const FRAME_RATE_MODES = {
    high: {label: 'High', fps: 120, icon: 'dalga-lightning-symbolic.svg'},
    normal: {label: 'Normal', fps: 60, icon: 'dalga-wave-symbolic.svg'},
    saver: {label: 'Power Saver', fps: 24, icon: 'power-profile-power-saver-symbolic'},
};

class DalgaController {
    constructor(path, uuid, settings) {
        this._path = path;
        this._settings = settings;
        this._wallpaper = null;
        this._button = new PanelMenu.Button(0, 'Dalga');
        const wordmark = Gio.File.new_for_path(`${path}/icons/dalga-panel.svg`).get_uri();
        this._button.add_child(new St.Widget({
            width: 42,
            height: 16,
            y_align: Clutter.ActorAlign.CENTER,
            style: `background-image: url("${wordmark}"); background-position: center; background-size: contain;`,
        }));

        this._menuToggle = this._button.menu.addAction('Start Dalga', () => this._toggle());
        this._audioWarning = new PopupMenu.PopupMenuItem('GStreamer audio support is unavailable', {
            reactive: false,
            can_focus: false,
        });
        this._button.menu.addMenuItem(this._audioWarning);
        this._button.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem('Frame rate'));
        this._modeItems = new Map();
        for (const [id, mode] of Object.entries(FRAME_RATE_MODES)) {
            const icon = mode.icon.endsWith('.svg')
                ? new Gio.FileIcon({file: Gio.File.new_for_path(`${path}/icons/${mode.icon}`)})
                : mode.icon;
            const item = this._button.menu.addAction(mode.label, () => settings.set_string('frame-rate-mode', id), icon);
            this._modeItems.set(id, item);
        }
        this._button.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        this._quietSwitch = new PopupMenu.PopupSwitchMenuItem('Quiet mode', settings.get_boolean('quiet-mode'));
        this._quietSwitch.connect('toggled', (_item, state) => settings.set_boolean('quiet-mode', state));
        this._button.menu.addMenuItem(this._quietSwitch);
        this._settingsIds = [
            settings.connect('changed::frame-rate-mode', () => this._updateMode()),
            settings.connect('changed::quiet-mode', () => this._updateQuiet()),
        ];
        this._updateMode();

        this._button.connect('key-press-event', (_button, event) => {
            const key = event.get_key_symbol();
            if (![Clutter.KEY_Return, Clutter.KEY_space, Clutter.KEY_KP_Enter, Clutter.KEY_Menu].includes(key) &&
                !(key === Clutter.KEY_F10 && (event.get_state() & Clutter.ModifierType.SHIFT_MASK)))
                return Clutter.EVENT_PROPAGATE;
            this._button.menu.toggle();
            return Clutter.EVENT_STOP;
        });
        this._button.connect('stage-views-changed', () => this._wallpaper?.setFrameRate(this._frameRate()));
        this._setState('off');
        Main.panel.addToStatusArea(uuid, this._button);
    }

    _frameRate() {
        const refreshRate = this._button.peek_stage_views()?.[0]?.get_refresh_rate();
        return Math.min(this._mode.fps, refreshRate > 0 ? refreshRate : 60);
    }

    _updateMode() {
        const id = this._settings.get_string('frame-rate-mode');
        this._mode = FRAME_RATE_MODES[id];
        for (const [modeId, item] of this._modeItems)
            item.setOrnament(modeId === id ? PopupMenu.Ornament.DOT : PopupMenu.Ornament.NONE);
        this._wallpaper?.setFrameRate(this._frameRate());
    }

    _updateQuiet() {
        const quiet = this._settings.get_boolean('quiet-mode');
        this._quietSwitch.setToggleState(quiet);
        this._wallpaper?.setQuiet(quiet);
    }

    _setState(state) {
        const labels = {
            off: 'Dalga, stopped',
            ready: 'Dalga, running',
            quiet: 'Dalga, Quiet mode',
            waiting: 'Dalga, waiting for audio output',
            missing: 'Dalga, GStreamer audio support unavailable',
        };
        this._button.accessible_name = labels[state];
        this._menuToggle.label.text = state === 'off' ? 'Start Dalga' : 'Stop Dalga';
        this._audioWarning.visible = state === 'missing';
    }

    _toggle() {
        if (this._wallpaper) {
            this._wallpaper.destroy();
            this._wallpaper = null;
            this._setState('off');
            return;
        }
        try {
            this._wallpaper = new Wallpaper(this._path, state => this._setState(state), this._frameRate(),
                this._settings.get_boolean('quiet-mode'));
        } catch (error) {
            this._setState('off');
            Main.notify('Dalga', 'The animated wallpaper could not start. See the GNOME Shell log for details.');
            console.error(error);
        }
    }

    destroy() {
        for (const id of this._settingsIds)
            this._settings.disconnect(id);
        this._wallpaper?.destroy();
        this._button.destroy();
    }
}

export default class DalgaExtension extends Extension {
    enable() {
        this._controller = new DalgaController(this.path, this.uuid, this.getSettings());
    }

    disable() {
        this._controller?.destroy();
        this._controller = null;
    }
}
