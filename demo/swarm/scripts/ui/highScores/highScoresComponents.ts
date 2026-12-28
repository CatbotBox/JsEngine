import {Component, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {MenuButtonComponent} from "@jsengine/engine/ui/gameMenu";
import {SWARM_CATEGORY} from "../../componentConventions";

export const SwarmHighScoresAction = {
    ShowDevice: "showDevice",
    ShowOnline: "showOnline",
    Difficulty: "difficulty",
    Mode: "mode",
    EnterName: "enterName",
    Close: "close",
} as const;

export type SwarmHighScoresAction = typeof SwarmHighScoresAction[keyof typeof SwarmHighScoresAction];

export class SwarmHighScoresButton extends MenuButtonComponent {
    public static readonly category = SWARM_CATEGORY;

    public action: SwarmHighScoresAction = SwarmHighScoresAction.Close;
}

export class SwarmHighScoresMenu extends Component {
    public static readonly category = SWARM_CATEGORY;

    public deviceTab: Entity = NULL_ENTITY;
    public onlineTab: Entity = NULL_ENTITY;
    public difficulty: Entity = NULL_ENTITY;
    public mode: Entity = NULL_ENTITY;
    public soloOnly: Entity = NULL_ENTITY;
    public deviceTable: Entity = NULL_ENTITY;
    public onlineRows: Entity = NULL_ENTITY;
    public message: Entity = NULL_ENTITY;
    public messageStatus: Entity = NULL_ENTITY;
    public messageUnsent: Entity = NULL_ENTITY;
    public hint: Entity = NULL_ENTITY;
    public status: Entity = NULL_ENTITY;
    public name: Entity = NULL_ENTITY;
}

export class SwarmOnlineScoreRow extends Component {
    public static readonly category = SWARM_CATEGORY;

    public gap: Entity = NULL_ENTITY;
    public bar: Entity = NULL_ENTITY;
    public place: Entity = NULL_ENTITY;
    public name: Entity = NULL_ENTITY;
    public score: Entity = NULL_ENTITY;
    public wave: Entity = NULL_ENTITY;
}
