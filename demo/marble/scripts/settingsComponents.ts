import {Component} from "@jsengine/engine/core";
import {MARBLE_CATEGORY} from "./components";

export const MarbleSetting = {
    MusicVolume: "musicVolume",
    EffectsVolume: "effectsVolume",
    TiltSensitivity: "tiltSensitivity",
    InvertTilt: "invertTilt",
    UiSize: "uiSize",
    Fullscreen: "fullscreen",
    Ghost: "ghost",
    ScreenShake: "screenShake",
    Effects: "effects",
} as const;

export type MarbleSetting = typeof MarbleSetting[keyof typeof MarbleSetting];

export class SettingsMenu extends Component {
    public static readonly category = MARBLE_CATEGORY;
}

export class ResetConfirm extends Component {
    public static readonly category = MARBLE_CATEGORY;
}

export class SettingRow extends Component {
    public static readonly category = MARBLE_CATEGORY;

    public setting: MarbleSetting = MarbleSetting.MusicVolume;
}

export class SettingValue extends Component {
    public static readonly category = MARBLE_CATEGORY;
}

export class SettingsNotice extends Component {
    public static readonly category = MARBLE_CATEGORY;
}
