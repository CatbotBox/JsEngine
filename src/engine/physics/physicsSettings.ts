import {Resource} from "../core/resource";
import {Vec3} from "../math/types/vec";

const EARTH_GRAVITY_UNITS_PER_SECOND_SQUARED = 9.81;
const NO_HORIZONTAL_GRAVITY = 0;

export class PhysicsSettings extends Resource {
    public ignoreZ = false;
    public gravityUnitsPerSecondSquared: Vec3 = Vec3.alloc(NO_HORIZONTAL_GRAVITY, -EARTH_GRAVITY_UNITS_PER_SECOND_SQUARED, NO_HORIZONTAL_GRAVITY);
}
