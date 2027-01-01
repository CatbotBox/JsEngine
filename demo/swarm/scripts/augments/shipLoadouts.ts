import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import type {Int} from "@jsengine/engine/scene";
import {SwarmConfig, SwarmState} from "../../generated/resources";
import {shipModelAt} from "../flow/runOptions";
import {bulletDefaultsOf, finish, resetToBase, ShipLoadout} from "./shipLoadout";
import {applyPicks, applyShipModel, applyStartingAugments} from "./loadoutModifiers";
import {samePicks} from "./augmentPicks";

const NOT_COMPUTED_TICK = -1;
const NO_LIVES_ADDED = 0;

export class ShipLoadouts extends Resource {
    public readonly team = new ShipLoadout();
    public readonly models: ShipLoadout[] = [];
    public readonly computedPicks: Int[] = [];
    public computedShipLivesAdded = NO_LIVES_ADDED;
    public computedTick = NOT_COMPUTED_TICK;
}

function recompute(world: World, loadouts: ShipLoadouts, state: SwarmState): void {
    const config = world.resources.get(SwarmConfig), bullet = bulletDefaultsOf(world, config), picks = state.augmentPicks;
    const team = loadouts.team;
    resetToBase(team, config, bullet);
    applyPicks(team, config, picks);
    team.maxLives += state.shipLivesAdded;
    finish(team, config, bullet);
    const models = config.shipModels;
    loadouts.models.length = models.length;
    for (let index = 0; index < models.length; index++) {
        const loadout = loadouts.models[index] ??= new ShipLoadout();
        resetToBase(loadout, config, bullet);
        applyShipModel(loadout, models[index]);
        applyPicks(loadout, config, picks);
        applyStartingAugments(loadout, config, models[index]);
        finish(loadout, config, bullet);
    }
    loadouts.computedPicks.length = 0;
    for (const count of picks) loadouts.computedPicks.push(count);
    loadouts.computedShipLivesAdded = state.shipLivesAdded;
    loadouts.computedTick = world.time.tickCount;
}

function loadoutsOf(world: World): ShipLoadouts {
    const loadouts = world.resources.getOrCreate(ShipLoadouts);
    const state = world.resources.get(SwarmState);
    const stale = loadouts.computedTick !== world.time.tickCount || loadouts.computedShipLivesAdded !== state.shipLivesAdded || !samePicks(loadouts.computedPicks, state.augmentPicks);
    if (stale) recompute(world, loadouts, state);
    return loadouts;
}

export function shipLoadoutOf(world: World, model: number): ShipLoadout {
    const loadouts = loadoutsOf(world);
    shipModelAt(world.resources.get(SwarmConfig), model);
    return loadouts.models[model];
}

export function teamLoadoutOf(world: World): ShipLoadout {
    return loadoutsOf(world).team;
}
