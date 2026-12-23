import {Component} from "@jsengine/engine/core";
import type {Int} from "@jsengine/engine/scene";
import {MenuButtonComponent} from "@jsengine/engine/ui/gameMenu";
import {SWARM_CATEGORY} from "../../componentConventions";

export class SwarmTitleLogo extends Component {
    public static readonly category = SWARM_CATEGORY;
}

export class SwarmAttract extends Component {
    public static readonly category = SWARM_CATEGORY;
}

export class SwarmAttractShip extends Component {
    public static readonly category = SWARM_CATEGORY;

    public slot: Int = 0;
}

export const SwarmTitleAction = {
    Ship: "ship",
    Difficulty: "difficulty",
    Play: "play",
    Coop: "coop",
    HighScores: "highScores",
    Stats: "stats",
    HowToPlay: "howToPlay",
    Settings: "settings",
    Quit: "quit",
} as const;

export type SwarmTitleAction = typeof SwarmTitleAction[keyof typeof SwarmTitleAction];

export class SwarmTitleButton extends MenuButtonComponent {
    public static readonly category = SWARM_CATEGORY;

    public action: SwarmTitleAction = SwarmTitleAction.Play;
}

export class SwarmEdgeFade extends Component {
    public static readonly category = SWARM_CATEGORY;
}
