import type {Entity} from "../core/entity";
import {entityLabel} from "../core/entityLabel";
import type {World} from "../core/world";

export function throwMissingMotionStep(world: World, entity: Entity): never {
    throw new Error(`dynamic body ${entityLabel(world, entity)} has no motion system to move it: add "MotionSystem" to systems.include in jsengine.project.json (or create it or a subclass of it), or make the body Kinematic or Static`);
}
