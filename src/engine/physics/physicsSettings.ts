import {Resource} from "../core/resource";
import {Vec3} from "../math/types/vec";

const EARTH_GRAVITY_UNITS_PER_SECOND_SQUARED = 9.81;
const NO_HORIZONTAL_GRAVITY = 0;
const DEFAULT_SOLVER_SUBSTEPS = 5;
const DEFAULT_CONTACT_HERTZ = 50;
const BOX2D_V3_CONTACT_DAMPING_RATIO = 10;
const DEFAULT_CONTACT_SLOP_UNITS = 0.005;
const DEFAULT_MAX_CONTACT_PUSH_UNITS_PER_SECOND = 3;
const DEFAULT_RESTITUTION_THRESHOLD_UNITS_PER_SECOND = 1;
const BOX2D_V3_SLEEP_THRESHOLD_UNITS_PER_SECOND = 0.05;
const BOX2D_ANGULAR_SLEEP_TOLERANCE_DEGREES_PER_SECOND = 2;
const BOX2D_TIME_TO_SLEEP_SECONDS = 0.5;
const DEGREES_PER_HALF_TURN = 180;

export class PhysicsSettings extends Resource {
    public ignoreZ = false;
    public gravityUnitsPerSecondSquared: Vec3 = Vec3.alloc(NO_HORIZONTAL_GRAVITY, -EARTH_GRAVITY_UNITS_PER_SECOND_SQUARED, NO_HORIZONTAL_GRAVITY);
    public solverSubsteps = DEFAULT_SOLVER_SUBSTEPS;
    public contactHertz = DEFAULT_CONTACT_HERTZ;
    public contactDampingRatio = BOX2D_V3_CONTACT_DAMPING_RATIO;
    public contactSlopUnits = DEFAULT_CONTACT_SLOP_UNITS;
    public maxContactPushUnitsPerSecond = DEFAULT_MAX_CONTACT_PUSH_UNITS_PER_SECOND;
    public restitutionThresholdUnitsPerSecond = DEFAULT_RESTITUTION_THRESHOLD_UNITS_PER_SECOND;
    public sleepingEnabled = true;
    public sleepBelowUnitsPerSecond = BOX2D_V3_SLEEP_THRESHOLD_UNITS_PER_SECOND;
    public sleepBelowRadiansPerSecond = BOX2D_ANGULAR_SLEEP_TOLERANCE_DEGREES_PER_SECOND * Math.PI / DEGREES_PER_HALF_TURN;
    public secondsToSleep = BOX2D_TIME_TO_SLEEP_SECONDS;
}
