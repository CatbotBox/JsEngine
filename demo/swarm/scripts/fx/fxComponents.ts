import {Component, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {SWARM_CATEGORY} from "../componentConventions";

export class ScorePopup extends Component {
    public static readonly category = SWARM_CATEGORY;
}

export class SwarmEffect extends Component {
    public static readonly category = SWARM_CATEGORY;
}

export class FollowsShip extends Component {
    public static readonly category = SWARM_CATEGORY;

    public ship: Entity = NULL_ENTITY;
}
