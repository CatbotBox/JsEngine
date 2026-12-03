import {Component, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import type {Int} from "@jsengine/engine/scene";
import {SWARM_CATEGORY} from "../componentConventions";

export class SwarmStarfield extends Component {
    public static readonly category = SWARM_CATEGORY;
}

export class SwarmStar extends Component {
    public static readonly category = SWARM_CATEGORY;

    public layer: Int = 0;
    public across = 0;
    public down = 0;
}

export class SwarmArenaFrame extends Component {
    public static readonly category = SWARM_CATEGORY;

    public border: Entity = NULL_ENTITY;
    public top: Entity = NULL_ENTITY;
    public bottom: Entity = NULL_ENTITY;
    public left: Entity = NULL_ENTITY;
    public right: Entity = NULL_ENTITY;
}
