import {Component} from "../core/component";
import {ExternallyMoved} from "../motion/externallyMoved";
import {BodyMotionType} from "./bodyMotionType";

const FULL_GRAVITY = 1;
const NO_DAMPING_PER_SECOND = 0;
const UNIT_MASS = 1;
export const DEFAULT_FRICTION = 0.6;
export const NO_BOUNCE = 0;

export class PhysicsBody extends Component {
    static override readonly requires = [ExternallyMoved];

    public motionType: BodyMotionType;
    public gravityFactor = FULL_GRAVITY;
    public linearDampingPerSecond = NO_DAMPING_PER_SECOND;
    public angularDampingPerSecond = NO_DAMPING_PER_SECOND;
    public mass = UNIT_MASS;
    public friction = DEFAULT_FRICTION;
    public restitution = NO_BOUNCE;
    public canSleep = true;

    public constructor(motionType: BodyMotionType = BodyMotionType.Dynamic) {
        super();
        this.motionType = motionType;
    }
}
