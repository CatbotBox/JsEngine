import {FULL_TURN_RAD} from "@jsengine/engine/math";
import {RenderMesh} from "@jsengine/engine/rendering/3d";
import {LocalPosition, LocalScale} from "@jsengine/engine/translation";
import {Bumper} from "../components";
import {BrightMeshes} from "./brightMeshes";
import {BumperCapPart} from "./lookComponents";
import {PieceLookSystem} from "./pieceLookSystem";
import {spawnRipple} from "./ripples";
import {MarbleConfig} from "../../generated/resources";

const WHOLE = 1;
const FLOOR_LIFT_UNITS = 0.015;
const CAP_ROWS = {write: {part: BumperCapPart, position: LocalPosition, scale: LocalScale, mesh: RenderMesh}};

interface CapRow {
    readonly part: BumperCapPart;
    readonly position: LocalPosition;
    readonly scale: LocalScale;
    readonly mesh: RenderMesh;
}

export class BumperLookSystem extends PieceLookSystem {
    protected readonly parts = this.createEntityQuery([BumperCapPart, LocalPosition, LocalScale, RenderMesh]);
    private readonly bright = new BrightMeshes();
    private flashMs = WHOLE;

    protected animate(): void {
        this.flashMs = this.world.resources.get(MarbleConfig).bumpers.flashMs;
        this.parts.stream(CAP_ROWS).consume(this.pop);
    }

    private readonly pop = ({part, position, scale, mesh}: CapRow): void => {
        const remainingMs = this.world.entityManager.getComponent<Bumper>(part.owner, Bumper)?.flashRemainingMs ?? 0, look = this.looks.bumperCap;
        if (remainingMs > part.flashSeenMs) spawnRipple(this.world, this.looks.bumperRipple, [position.x, part.footYUnits + FLOOR_LIFT_UNITS, position.z]);
        part.flashSeenMs = remainingMs;
        const remaining = remainingMs / this.flashMs, spring = remaining * Math.cos(FULL_TURN_RAD * look.bounces * (WHOLE - remaining));
        scale.x = scale.z = WHOLE + look.growth * spring;
        position.y = part.footYUnits + look.riseUnits * Math.max(0, spring);
        const cap = this.looks.meshes.bumperCap;
        mesh.mesh = cap !== undefined && remaining > look.brightAbove ? this.bright.of(cap) : cap;
    };
}
