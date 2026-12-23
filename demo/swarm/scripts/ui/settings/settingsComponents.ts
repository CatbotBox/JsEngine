import {Component, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import type {Int, TextLines} from "@jsengine/engine/scene";
import {MenuButtonComponent} from "@jsengine/engine/ui/gameMenu";
import {SWARM_CATEGORY} from "../../componentConventions";

export const SwarmSettingKind = {
    Number: "number",
    Toggle: "toggle",
    Text: "text",
    OptionalInteger: "optionalInteger",
    Choice: "choice",
    Flag: "flag",
} as const;

export type SwarmSettingKind = typeof SwarmSettingKind[keyof typeof SwarmSettingKind];

export const SwarmSettingAction = {
    Close: "close",
    Reset: "reset",
    ResetProgress: "resetProgress",
    Controls: "controls",
    ConfirmReset: "confirmReset",
    CancelReset: "cancelReset",
} as const;

export type SwarmSettingAction = typeof SwarmSettingAction[keyof typeof SwarmSettingAction];

export class SwarmResetConfirm extends Component {
    public static readonly category = SWARM_CATEGORY;

    public question: Entity = NULL_ENTITY;
}

export class SwarmSettingsMenu extends Component {
    public static readonly category = SWARM_CATEGORY;
}

export class SwarmSetting extends Component {
    public static readonly category = SWARM_CATEGORY;

    public field = "";
    public kind: SwarmSettingKind = SwarmSettingKind.Number;
    public step = 1;
    public min = 0;
    public max = 0;
    public decimals: Int = 0;
    public toggledOnValue: Int = 0;
    public choices: TextLines = [];
    public makesRunCustom = false;
}

export class SwarmSettingValue extends Component {
    public static readonly category = SWARM_CATEGORY;
}

export class SwarmSettingButton extends MenuButtonComponent {
    public static readonly category = SWARM_CATEGORY;

    public action: SwarmSettingAction = SwarmSettingAction.Close;
}
