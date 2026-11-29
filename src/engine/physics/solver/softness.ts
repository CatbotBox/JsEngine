const TWO_PI = 6.283185307179586;
const RIGID_HERTZ = 0;
const NO_BIAS_RATE = 0;
const FULL_MASS = 1;
const NO_IMPULSE_SCALE = 0;
const DAMPING_TERMS = 2;
const UNIT = 1;

export class Softness {
    public biasRate = NO_BIAS_RATE;
    public massScale = FULL_MASS;
    public impulseScale = NO_IMPULSE_SCALE;

    public set(hertz: number, dampingRatio: number, seconds: number): void {
        if (hertz === RIGID_HERTZ) {
            this.biasRate = NO_BIAS_RATE;
            this.massScale = FULL_MASS;
            this.impulseScale = NO_IMPULSE_SCALE;
            return;
        }
        const omega = TWO_PI * hertz, a1 = DAMPING_TERMS * dampingRatio + seconds * omega, a2 = seconds * omega * a1, a3 = UNIT / (UNIT + a2);
        this.biasRate = omega / a1;
        this.massScale = a2 * a3;
        this.impulseScale = a3;
    }
}
