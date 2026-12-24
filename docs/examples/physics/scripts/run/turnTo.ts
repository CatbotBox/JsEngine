import {HALF} from "@jsengine/engine/math";
import type {LocalRotation} from "@jsengine/engine/translation";

export function turnTo(rotation: LocalRotation, angleRadians: number): void {
    Object.assign(rotation, {x: 0, y: 0, z: Math.sin(angleRadians * HALF), w: Math.cos(angleRadians * HALF)});
}
