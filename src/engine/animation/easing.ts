import {HALF} from "../math/units";
export enum Ease {
    Linear,
    SineIn,
    SineOut,
    SineInOut,
    QuadIn,
    QuadOut,
    QuadInOut,
    CubicIn,
    CubicOut,
    CubicInOut,
    QuartIn,
    QuartOut,
    QuartInOut,
    ExpoIn,
    ExpoOut,
    ExpoInOut,
    BackIn,
    BackOut,
    BackInOut,
    ElasticIn,
    ElasticOut,
    ElasticInOut,
    BounceIn,
    BounceOut,
    BounceInOut,
    Curve,
}

export const EASE_SCHEMA_MEMBERS: Readonly<Record<string, Ease>> = {
    Linear: Ease.Linear,
    SineIn: Ease.SineIn,
    SineOut: Ease.SineOut,
    SineInOut: Ease.SineInOut,
    QuadIn: Ease.QuadIn,
    QuadOut: Ease.QuadOut,
    QuadInOut: Ease.QuadInOut,
    CubicIn: Ease.CubicIn,
    CubicOut: Ease.CubicOut,
    CubicInOut: Ease.CubicInOut,
    QuartIn: Ease.QuartIn,
    QuartOut: Ease.QuartOut,
    QuartInOut: Ease.QuartInOut,
    ExpoIn: Ease.ExpoIn,
    ExpoOut: Ease.ExpoOut,
    ExpoInOut: Ease.ExpoInOut,
    BackIn: Ease.BackIn,
    BackOut: Ease.BackOut,
    BackInOut: Ease.BackInOut,
    ElasticIn: Ease.ElasticIn,
    ElasticOut: Ease.ElasticOut,
    ElasticInOut: Ease.ElasticInOut,
    BounceIn: Ease.BounceIn,
    BounceOut: Ease.BounceOut,
    BounceInOut: Ease.BounceInOut,
    Curve: Ease.Curve,
};

const START = 0;
const END = 1;
const TWO = 2;
const QUAD_POWER = 2;
const CUBIC_POWER = 3;
const QUART_POWER = 4;
const HALF_PI_RADIANS = 1.5707963267948966;
const EXPO_EXPONENT_SCALE = 10;
const EXPO_IN_OUT_EXPONENT_SCALE = 20;
const PENNER_BACK_C1 = 1.70158;
const PENNER_BACK_C2 = 2.5949095;
const PENNER_BACK_C3 = 2.70158;
const PENNER_ELASTIC_C4_RADIANS = 2.0943951023931953;
const PENNER_ELASTIC_C5_RADIANS = 1.3962634015954636;
const PENNER_ELASTIC_IN_PHASE = 10.75;
const PENNER_ELASTIC_OUT_PHASE = 0.75;
const PENNER_ELASTIC_IN_OUT_PHASE = 11.125;
const PENNER_BOUNCE_N1 = 7.5625;
const PENNER_BOUNCE_D1 = 2.75;
const PENNER_BOUNCE_FIRST_EDGE = 1;
const PENNER_BOUNCE_SECOND_EDGE = 2;
const PENNER_BOUNCE_THIRD_EDGE = 2.5;
const PENNER_BOUNCE_SECOND_CENTRE = 1.5;
const PENNER_BOUNCE_THIRD_CENTRE = 2.25;
const PENNER_BOUNCE_FOURTH_CENTRE = 2.625;
const PENNER_BOUNCE_SECOND_FLOOR = 0.75;
const PENNER_BOUNCE_THIRD_FLOOR = 0.9375;
const PENNER_BOUNCE_FOURTH_FLOOR = 0.984375;

function linear(t: number): number {
    return t;
}

function sineIn(t: number): number {
    return END - Math.cos(t * HALF_PI_RADIANS);
}

function sineOut(t: number): number {
    return Math.sin(t * HALF_PI_RADIANS);
}

function sineInOut(t: number): number {
    return -(Math.cos(Math.PI * t) - END) / TWO;
}

function powerIn(t: number, power: number): number {
    return Math.pow(t, power);
}

function powerOut(t: number, power: number): number {
    return END - Math.pow(END - t, power);
}

function powerInOut(t: number, power: number): number {
    return t < HALF ? Math.pow(TWO, power - END) * Math.pow(t, power) : END - Math.pow(-TWO * t + TWO, power) / TWO;
}

function quadIn(t: number): number {
    return powerIn(t, QUAD_POWER);
}

function quadOut(t: number): number {
    return powerOut(t, QUAD_POWER);
}

function quadInOut(t: number): number {
    return powerInOut(t, QUAD_POWER);
}

function cubicIn(t: number): number {
    return powerIn(t, CUBIC_POWER);
}

function cubicOut(t: number): number {
    return powerOut(t, CUBIC_POWER);
}

function cubicInOut(t: number): number {
    return powerInOut(t, CUBIC_POWER);
}

function quartIn(t: number): number {
    return powerIn(t, QUART_POWER);
}

function quartOut(t: number): number {
    return powerOut(t, QUART_POWER);
}

function quartInOut(t: number): number {
    return powerInOut(t, QUART_POWER);
}

function expoIn(t: number): number {
    return Math.pow(TWO, EXPO_EXPONENT_SCALE * t - EXPO_EXPONENT_SCALE);
}

function expoOut(t: number): number {
    return END - Math.pow(TWO, -EXPO_EXPONENT_SCALE * t);
}

function expoInOut(t: number): number {
    return t < HALF
        ? Math.pow(TWO, EXPO_IN_OUT_EXPONENT_SCALE * t - EXPO_EXPONENT_SCALE) / TWO
        : (TWO - Math.pow(TWO, -EXPO_IN_OUT_EXPONENT_SCALE * t + EXPO_EXPONENT_SCALE)) / TWO;
}

function backIn(t: number): number {
    return PENNER_BACK_C3 * t * t * t - PENNER_BACK_C1 * t * t;
}

function backOut(t: number): number {
    const shifted = t - END;
    return END + PENNER_BACK_C3 * shifted * shifted * shifted + PENNER_BACK_C1 * shifted * shifted;
}

function backInOut(t: number): number {
    if (t < HALF) {
        const doubled = TWO * t;
        return doubled * doubled * ((PENNER_BACK_C2 + END) * doubled - PENNER_BACK_C2) / TWO;
    }
    const shifted = TWO * t - TWO;
    return (shifted * shifted * ((PENNER_BACK_C2 + END) * shifted + PENNER_BACK_C2) + TWO) / TWO;
}

function elasticIn(t: number): number {
    return -Math.pow(TWO, EXPO_EXPONENT_SCALE * t - EXPO_EXPONENT_SCALE) * Math.sin((t * EXPO_EXPONENT_SCALE - PENNER_ELASTIC_IN_PHASE) * PENNER_ELASTIC_C4_RADIANS);
}

function elasticOut(t: number): number {
    return Math.pow(TWO, -EXPO_EXPONENT_SCALE * t) * Math.sin((t * EXPO_EXPONENT_SCALE - PENNER_ELASTIC_OUT_PHASE) * PENNER_ELASTIC_C4_RADIANS) + END;
}

function elasticInOut(t: number): number {
    const wave = Math.sin((EXPO_IN_OUT_EXPONENT_SCALE * t - PENNER_ELASTIC_IN_OUT_PHASE) * PENNER_ELASTIC_C5_RADIANS);
    return t < HALF
        ? -(Math.pow(TWO, EXPO_IN_OUT_EXPONENT_SCALE * t - EXPO_EXPONENT_SCALE) * wave) / TWO
        : Math.pow(TWO, -EXPO_IN_OUT_EXPONENT_SCALE * t + EXPO_EXPONENT_SCALE) * wave / TWO + END;
}

function bounceOut(t: number): number {
    if (t < PENNER_BOUNCE_FIRST_EDGE / PENNER_BOUNCE_D1) return PENNER_BOUNCE_N1 * t * t;
    if (t < PENNER_BOUNCE_SECOND_EDGE / PENNER_BOUNCE_D1) {
        const shifted = t - PENNER_BOUNCE_SECOND_CENTRE / PENNER_BOUNCE_D1;
        return PENNER_BOUNCE_N1 * shifted * shifted + PENNER_BOUNCE_SECOND_FLOOR;
    }
    if (t < PENNER_BOUNCE_THIRD_EDGE / PENNER_BOUNCE_D1) {
        const shifted = t - PENNER_BOUNCE_THIRD_CENTRE / PENNER_BOUNCE_D1;
        return PENNER_BOUNCE_N1 * shifted * shifted + PENNER_BOUNCE_THIRD_FLOOR;
    }
    const shifted = t - PENNER_BOUNCE_FOURTH_CENTRE / PENNER_BOUNCE_D1;
    return PENNER_BOUNCE_N1 * shifted * shifted + PENNER_BOUNCE_FOURTH_FLOOR;
}

function bounceIn(t: number): number {
    return END - bounceOut(END - t);
}

function bounceInOut(t: number): number {
    return t < HALF ? (END - bounceOut(END - TWO * t)) / TWO : (END + bounceOut(TWO * t - END)) / TWO;
}

const EASE_FUNCTIONS: readonly ((t: number) => number)[] = [
    linear,
    sineIn,
    sineOut,
    sineInOut,
    quadIn,
    quadOut,
    quadInOut,
    cubicIn,
    cubicOut,
    cubicInOut,
    quartIn,
    quartOut,
    quartInOut,
    expoIn,
    expoOut,
    expoInOut,
    backIn,
    backOut,
    backInOut,
    elasticIn,
    elasticOut,
    elasticInOut,
    bounceIn,
    bounceOut,
    bounceInOut,
];

export function ease(kind: Ease, t: number): number {
    if (kind === Ease.Curve) throw new Error("ease: Ease.Curve has no built-in function; a tween with Ease.Curve follows the EaseCurve on its companion curve component");
    if (t <= START) return START;
    if (t >= END) return END;
    return EASE_FUNCTIONS[kind](t);
}
