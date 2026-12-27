import {EaseCurve} from "@jsengine/engine/animation";
import {World} from "@jsengine/engine/core";
import {ParticleEffect, ParticleLayer, ParticleRange, ParticleStart} from "@jsengine/engine/particles";
import {Color} from "@jsengine/engine/rendering";
import {SpriteImage} from "@jsengine/engine/rendering/2d";
import {describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {particleReachOf} from "./particleReach";

const LIFETIME_MS = 1000;
const UNITS_IN_A_LIFE = 10;
const PICTURE = SpriteImage.solid(1, 1, Color.hex("#ffffff"));
const DOWN_TO_NOTHING = new EaseCurve([{time: 0, value: 1, inTangent: 0, outTangent: -1}, {time: 1, value: 0, inTangent: -1, outTangent: 0}]);
const ALWAYS_SMALL = new EaseCurve([{time: 0, value: 0.1, inTangent: 0, outTangent: 0}]);

function farthestX(layer: Partial<ParticleLayer>): number {
    const start = Object.assign(new ParticleStart(), {spreadRad: 0, speedUnitsPerSecond: new ParticleRange(UNITS_IN_A_LIFE)});
    const layers = [Object.assign(new ParticleLayer(), {image: PICTURE, burst: 1, lifetimeMs: new ParticleRange(LIFETIME_MS), start}, layer)];
    return particleReachOf(new World({platform: new MemoryPlatform()}), Object.assign(new ParticleEffect(), {layers})).max[0];
}

describe("the reach of a particle effect", () => {
    test("goes as far as its particles fly, and no farther than they can be seen", () => {
        const whole = farthestX({}), faded = farthestX({opacityOverLife: DOWN_TO_NOTHING}), shrunk = farthestX({scaleOverLife: DOWN_TO_NOTHING});
        expect(whole).toBeGreaterThan(9);
        for (const cut of [faded, shrunk]) {
            expect(cut).toBeGreaterThan(7);
            expect(cut).toBeLessThan(whole - 1);
        }
    });

    test("counts particles that are small all their life", () => {
        expect(farthestX({scaleOverLife: ALWAYS_SMALL})).toBeGreaterThan(9);
    });
});
