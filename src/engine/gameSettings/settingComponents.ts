import {Component} from "../core";
import type {Int, TextLines} from "../scene/fieldTypeAliases";
import type {UiNumberLimits} from "../ui/fields/uiNumberValue";

export const SettingKind = {
    Number: "number",
    Flag: "flag",
    Fullscreen: "fullscreen",
    KeepScreenOn: "keepScreenOn",
    Choice: "choice",
    Text: "text",
    OptionalInteger: "optionalInteger",
} as const;

export type SettingKind = typeof SettingKind[keyof typeof SettingKind];

export class SettingRow extends Component implements UiNumberLimits {
    public field = "";
    public kind: SettingKind = SettingKind.Number;
    public step = 1;
    public min = 0;
    public max = 0;
    public decimals: Int = 0;
    public choices: TextLines = [];
    public format = "{value}";
    public onText = "";
    public offText = "";
}

export class SettingValue extends Component {
}
