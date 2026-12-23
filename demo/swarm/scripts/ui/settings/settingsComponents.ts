import {Component, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {MenuButtonComponent} from "@jsengine/engine/ui/gameMenu";
import {SWARM_CATEGORY} from "../../componentConventions";

export const SwarmSettingAction = {
    Adjust: "adjust",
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

export class SwarmRunSetting extends Component {
    public static readonly category = SWARM_CATEGORY;
}

export class SwarmSettingButton extends MenuButtonComponent {
    public static readonly category = SWARM_CATEGORY;

    public action: SwarmSettingAction = SwarmSettingAction.Close;
}
