import {Component, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {MenuButtonComponent} from "@jsengine/engine/ui/gameMenu";
import {ControlDevice} from "../../../input/controls/controlCodes";
import {SWARM_CATEGORY} from "../../../componentConventions";

export const SwarmControlsAction = {
    ResetControls: "resetControls",
    Back: "back",
    CancelCapture: "cancelCapture",
} as const;

export type SwarmControlsAction = typeof SwarmControlsAction[keyof typeof SwarmControlsAction];

export class SwarmControlsMenu extends Component {
    public static readonly category = SWARM_CATEGORY;

    public panel: Entity = NULL_ENTITY;
    public rows: Entity = NULL_ENTITY;
    public notice: Entity = NULL_ENTITY;
}

export class SwarmControlRow extends Component {
    public static readonly category = SWARM_CATEGORY;

    public action = "";
    public label: Entity = NULL_ENTITY;
}

export class SwarmControlCell extends Component {
    public static readonly category = SWARM_CATEGORY;

    public row: Entity = NULL_ENTITY;
    public device: ControlDevice = ControlDevice.Key;
}

export class SwarmControlsButton extends MenuButtonComponent {
    public static readonly category = SWARM_CATEGORY;

    public action: SwarmControlsAction = SwarmControlsAction.Back;
}

export class SwarmControlPrompt extends Component {
    public static readonly category = SWARM_CATEGORY;

    public text: Entity = NULL_ENTITY;
}
