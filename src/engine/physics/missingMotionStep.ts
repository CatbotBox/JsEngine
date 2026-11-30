import type {Entity} from "../core/entity";
import {entityLabel} from "../core/entityLabel";
import type {World} from "../core/world";

export function throwMissingMotionStep(world: World, entity: Entity): never {
    throw new Error(`dynamic body ${entityLabel(world, entity)} has no motion system to move it: create a MotionSystem (or a subclass of it, which the generator lists), or make the body Kinematic or Static`);
}
