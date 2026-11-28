import {Component} from "../core/component";
import {BodyMotionType} from "./bodyMotionType";

const FULL_GRAVITY = 1;
const NO_DAMPING_PER_SECOND = 0;

export class PhysicsBody extends Component {
    public motionType: BodyMotionType;
    public gravityFactor = FULL_GRAVITY;
    public linearDampingPerSecond = NO_DAMPING_PER_SECOND;

    public constructor(motionType: BodyMotionType = BodyMotionType.Dynamic) {
        super();
        this.motionType = motionType;
    }
}
