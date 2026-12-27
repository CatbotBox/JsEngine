import {BeforeTranslationSystemGroup, createSystems, NetworkRoles, System} from "../core";
import type {World} from "../core";
import {NetworkStats} from "../network/networkStats";
import {PredictedSimulationGroup} from "../network/predictedSimulationGroup";
import {PredictionTick} from "../network/predictionTick";
import {Color} from "../rendering/color";
import {SpriteCrowd} from "../rendering/2d/spriteCrowd";
import {SpriteImage} from "../rendering/2d/spriteImage";
import {WorldViewRect, worldViewRectInto} from "../rendering/screenUnits";
import {describe, expect, test} from "../testing/harness";
import {PredictionRig} from "../testing/predictionRig";
import {ParticleEffect, ParticleLayer, ParticleRange} from "./particleEffect";
import {particlesOf} from "./particles";
import {PARTICLE_SPRITE_SYSTEMS} from "./particleSpriteSystem";
import {PARTICLE_SYSTEMS} from "./particleSystem";

const LATENT_CONDITIONS = {oneWayLatencyMs: 75, jitterMs: 0, lossFraction: 0, retransmitDelayMs: 0};
const SETTLE_TICKS = 300;
const PUSH_DELAY_TICKS = 30;
const TICKS_AFTER_PUSH = 120;
const PUSH_UNITS = 1;
const LONG_LIFE_MS = 100_000;
const WIDE_VIEW_UNITS = 10_000;
const HALF_PIXEL = 0.5;
const PUFF = Object.assign(new ParticleEffect(), {layers: [Object.assign(new ParticleLayer(), {image: SpriteImage.solid(1, 1, Color.hex("#ffffff")), lifetimeMs: new ParticleRange(LONG_LIFE_MS)})]});

class PuffEveryPredictedStep extends System {
    protected override systemGroup() {
        return PredictedSimulationGroup;
    }

    onUpdate(): void {
        particlesOf(this.world).burst(PUFF, this.world.resources.get(PredictionTick).tick, 0);
    }
}

class PuffEveryTick extends System {
    public ticks = 0;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter() {
        return [PredictedSimulationGroup];
    }

    onUpdate(): void {
        particlesOf(this.world).burst(PUFF, -this.ticks++ - 1, 0);
    }
}

function puffsIn(world: World): number[] {
    const view = worldViewRectInto(new WorldViewRect(), 0, 0, WIDE_VIEW_UNITS, WIDE_VIEW_UNITS), xs: number[] = [];
    world.resources.tryGet(SpriteCrowd)?.paintInto({drawObject: (_sprite, x) => void xs.push(Math.round(x + view.xMin + HALF_PIXEL))}, view);
    return xs;
}

describe("particles in a networked game", () => {
    test("a step the client repeats after a correction shows its burst once, and a server without a screen shows none", () => {
        const rig = new PredictionRig(LATENT_CONDITIONS), client = rig.addClient().session.world, server = rig.serverWorld;
        createSystems(client, [...PARTICLE_SYSTEMS, ...PARTICLE_SPRITE_SYSTEMS, PuffEveryPredictedStep, PuffEveryTick], NetworkRoles.Client);
        createSystems(server, [...PARTICLE_SYSTEMS, ...PARTICLE_SPRITE_SYSTEMS, PuffEveryPredictedStep, PuffEveryTick], NetworkRoles.Server);
        rig.run(SETTLE_TICKS);
        rig.pusher.pushTick = rig.serverTick + PUSH_DELAY_TICKS;
        rig.pusher.pushUnits = PUSH_UNITS;
        rig.run(TICKS_AFTER_PUSH);
        expect(client.resources.get(NetworkStats).resimulatedTickCount > 1).toBe(true);
        const puffs = puffsIn(client), predicted = puffs.filter(x => x > 0), everyTick = puffs.filter(x => x < 0);
        expect(predicted.length > TICKS_AFTER_PUSH).toBe(true);
        expect(new Set(predicted).size).toBe(predicted.length);
        expect(everyTick.length).toBe(client.tryGetSystem(PuffEveryTick)!.ticks);
        expect(particlesOf(server).aliveCount()).toBe(0);
    });
});
