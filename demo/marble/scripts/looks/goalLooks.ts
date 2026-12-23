import {RenderMesh} from "@jsengine/engine/rendering/3d";
import type {Mesh} from "@jsengine/engine/rendering/3d";
import {wavedCloth} from "./flagWaves";
import {FlagPart} from "./lookComponents";
import {PieceLookSystem} from "./pieceLookSystem";
import {spawnRipple} from "./ripples";

const FRAMES = 12;
const STILL_FRAME = 0;
const BEACON_LIFT_UNITS = 0.02;
const FLAG_ROWS = {write: {part: FlagPart, mesh: RenderMesh}};

export class GoalLookSystem extends PieceLookSystem {
    protected readonly parts = this.createEntityQuery([FlagPart, RenderMesh]);
    private frames: readonly Mesh[] = [];

    protected animate(): void {
        if (this.frames.length === 0) this.frames = Array.from({length: FRAMES}, (_, frame) => wavedCloth(this.looks.meshes.flagCloth!, frame / FRAMES));
        this.parts.stream(FLAG_ROWS).consume(this.wave);
    }

    private readonly wave = ({part, mesh}: {part: FlagPart; mesh: RenderMesh}): void => {
        const {wavePeriodMs, beaconPeriodMs, beacon} = this.looks.goal;
        mesh.mesh = this.frames[this.fullEffects ? Math.floor(this.clockMs / wavePeriodMs * FRAMES) % FRAMES : STILL_FRAME];
        part.untilBeaconMs -= this.deltaMs;
        if (part.untilBeaconMs > 0) return;
        part.untilBeaconMs = beaconPeriodMs;
        spawnRipple(this.world, beacon, [part.goalX, part.goalY + BEACON_LIFT_UNITS, part.goalZ]);
    };
}
