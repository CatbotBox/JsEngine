import {Component} from "@jsengine/engine/core";
import type {Int} from "@jsengine/engine/scene";
import {TANKS_CATEGORY} from "../../components";

export const TanksSettingKind = {
    Number: "number",
    Flag: "flag",
} as const;

export type TanksSettingKind = typeof TanksSettingKind[keyof typeof TanksSettingKind];

export class TanksSetting extends Component {
    public static readonly category = TANKS_CATEGORY;

    public field = "";
    public kind: TanksSettingKind = TanksSettingKind.Number;
    public step = 1;
    public min = 0;
    public max = 0;
    public decimals: Int = 0;
}

export class TanksSettingValue extends Component {
    public static readonly category = TANKS_CATEGORY;
}

export class TanksFullscreenRow extends Component {
    public static readonly category = TANKS_CATEGORY;
}

export class TanksFullscreenToggle extends Component {
    public static readonly category = TANKS_CATEGORY;
}
