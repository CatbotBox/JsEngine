import {NULL_ENTITY, Resource} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {isNameMenuOpen, openNameMenu} from "@jsengine/engine/leaderboards/menu";
import {requirePrefab} from "@jsengine/engine/scene";
import {SwarmConfig} from "../../../generated/resources";
import {SWARM_CONFIG_FILE} from "../../session";

const NAME_PREFAB_FIELD = "SwarmConfig.menu.highScores.namePrefab";

export class SwarmHighScoresState extends Resource {
    public root: Entity = NULL_ENTITY;
}

export function isHighScoresOpen(world: World): boolean {
    const state = world.resources.tryGet(SwarmHighScoresState);
    return state !== undefined && world.entityManager.exists(state.root);
}

export function isHighScoresOrNameOpen(world: World): boolean {
    return isHighScoresOpen(world) || isNameMenuOpen(world);
}

export function openSwarmNameMenu(world: World): void {
    openNameMenu(world, requirePrefab(world.resources.get(SwarmConfig).menu.highScores.namePrefab, NAME_PREFAB_FIELD, SWARM_CONFIG_FILE));
}
