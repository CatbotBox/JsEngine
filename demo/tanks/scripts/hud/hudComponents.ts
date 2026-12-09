import {Component, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import type {Int} from "@jsengine/engine/scene";
import {NO_PLAYER, TANKS_CATEGORY} from "../components";

export class TanksHud extends Component {
    public static readonly category = TANKS_CATEGORY;

    public hud: Entity = NULL_ENTITY;
    public topBar: Entity = NULL_ENTITY;
    public bottomBar: Entity = NULL_ENTITY;
    public goal: Entity = NULL_ENTITY;
    public controls: Entity = NULL_ENTITY;
    public status: Entity = NULL_ENTITY;
    public respawn: Entity = NULL_ENTITY;
    public banner: Entity = NULL_ENTITY;
    public botScore: Entity = NULL_ENTITY;
    public stage: Entity = NULL_ENTITY;
}

export class ScoreSlot extends Component {
    public static readonly category = TANKS_CATEGORY;

    public player: Int = NO_PLAYER;
}
