import {Component} from "@jsengine/engine/core";
import {MenuButtonComponent} from "@jsengine/engine/ui/gameMenu";
import {SWARM_CATEGORY} from "../../componentConventions";

export const SwarmPauseAction = {
    Resume: "resume",
    Settings: "settings",
    Restart: "restart",
    QuitToTitle: "quitToTitle",
    QuitGame: "quitGame",
} as const;

export type SwarmPauseAction = typeof SwarmPauseAction[keyof typeof SwarmPauseAction];

export class SwarmPauseMenu extends Component {
    public static readonly category = SWARM_CATEGORY;
}

export class SwarmPauseNote extends Component {
    public static readonly category = SWARM_CATEGORY;
}

export class SwarmPauseButton extends MenuButtonComponent {
    public static readonly category = SWARM_CATEGORY;

    public action: SwarmPauseAction = SwarmPauseAction.Resume;
}
