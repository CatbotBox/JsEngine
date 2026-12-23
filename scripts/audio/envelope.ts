export interface Envelope {
    readonly attackSeconds: number;
    readonly decaySeconds: number;
    readonly sustainLevel: number;
    readonly releaseSeconds: number;
}

export function envelope(attackSeconds: number, decaySeconds: number, sustainLevel: number, releaseSeconds: number): Envelope {
    return {attackSeconds, decaySeconds, sustainLevel, releaseSeconds};
}

const SILENCE = 0;
const FULL = 1;
const RELEASE_STEEPNESS = 4.5;
const HALF_TURN = Math.PI / 2;

export function decayOf(seconds: number, decaySeconds: number): number {
    return Math.exp(-seconds / decaySeconds);
}

export function smoothRise(seconds: number, riseSeconds: number): number {
    if (seconds >= riseSeconds) return FULL;
    return seconds <= SILENCE ? SILENCE : Math.sin(HALF_TURN * seconds / riseSeconds);
}

function heldLevel(seconds: number, shape: Envelope): number {
    if (seconds < shape.attackSeconds) return smoothRise(seconds, shape.attackSeconds);
    return shape.sustainLevel + (FULL - shape.sustainLevel) * decayOf(seconds - shape.attackSeconds, shape.decaySeconds);
}

export function envelopeLevel(seconds: number, holdSeconds: number, shape: Envelope): number {
    if (seconds < holdSeconds) return heldLevel(seconds, shape);
    const released = (seconds - holdSeconds) / shape.releaseSeconds;
    return released >= FULL ? SILENCE : heldLevel(holdSeconds, shape) * Math.exp(-RELEASE_STEEPNESS * released) * (FULL - released);
}
