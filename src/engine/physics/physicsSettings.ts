import {Resource} from "../core/resource";
import {Vec3} from "../math/types/vec";

const EARTH_GRAVITY_UNITS_PER_SECOND_SQUARED = 9.81;
const NO_HORIZONTAL_GRAVITY = 0;
const DEFAULT_SOLVER_ITERATIONS = 10;
const DEFAULT_CONTACT_SLOP_UNITS = 0.005;
const DEFAULT_MAX_CONTACT_PUSH_UNITS_PER_SECOND = 3;
const DEFAULT_RESTITUTION_THRESHOLD_UNITS_PER_SECOND = 1;

export class PhysicsSettings extends Resource {
    public ignoreZ = false;
    public gravityUnitsPerSecondSquared: Vec3 = Vec3.alloc(NO_HORIZONTAL_GRAVITY, -EARTH_GRAVITY_UNITS_PER_SECOND_SQUARED, NO_HORIZONTAL_GRAVITY);
    public solverIterations = DEFAULT_SOLVER_ITERATIONS;
    public contactSlopUnits = DEFAULT_CONTACT_SLOP_UNITS;
    public maxContactPushUnitsPerSecond = DEFAULT_MAX_CONTACT_PUSH_UNITS_PER_SECOND;
    public restitutionThresholdUnitsPerSecond = DEFAULT_RESTITUTION_THRESHOLD_UNITS_PER_SECOND;
}
