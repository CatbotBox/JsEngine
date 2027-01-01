import {Unchanged} from "@jsengine/engine/core";
import type {System, SystemCtor} from "@jsengine/engine/core";
import {Vec} from "@jsengine/engine/math";
import {RenderMesh} from "@jsengine/engine/rendering/3d";
import {CheckpointMarker} from "../components";
import {BrightMeshes} from "./brightMeshes";
import {PieceLookSystem} from "./pieceLookSystem";
import {spawnRipple} from "./ripples";
import {richLooksShown} from "./visuals";
import {MarbleConfig, MarbleState} from "../../generated/resources";
import {CheckpointMarkerSystem} from "../checkpointMarkers";
import {MarbleShadowSystem} from "../marbleShadow";

const CHECKPOINT_ABOVE_FLOOR_UNITS = 0.6;
const RIPPLE_LIFT_UNITS = 0.02;
const MARKER_ROWS = {write: {mesh: RenderMesh}};

export class CheckpointLookSystem extends PieceLookSystem {
    protected readonly parts = this.createEntityQuery([CheckpointMarker, RenderMesh]);
    private readonly bright = new BrightMeshes();
    private flashSeenMs = 0;
    private idleColor = 0;

    protected animate(): void {
        if (!richLooksShown(this.world)) return;
        const {padFlashRemainingMs, checkpointUnits} = this.world.resources.get(MarbleState);
        if (padFlashRemainingMs > this.flashSeenMs) spawnRipple(this.world, this.looks.checkpointRipple, [Vec.x(checkpointUnits), Vec.y(checkpointUnits) - CHECKPOINT_ABOVE_FLOOR_UNITS + RIPPLE_LIFT_UNITS, Vec.z(checkpointUnits)]);
        this.flashSeenMs = padFlashRemainingMs;
        this.idleColor = this.world.resources.get(MarbleConfig).checkpointIdleColor;
        this.parts.stream(MARKER_ROWS).consume(this.light);
    }

    private readonly light = ({mesh}: {mesh: RenderMesh}): typeof Unchanged | undefined => {
        if (mesh.mesh === undefined) return Unchanged;
        const shown = mesh.color === this.idleColor ? this.bright.plain(mesh.mesh) : this.bright.of(mesh.mesh);
        if (shown === mesh.mesh) return Unchanged;
        mesh.mesh = shown;
        return undefined;
    };

    override updateBefore(): readonly SystemCtor<System>[] {
        return [...super.updateBefore(), MarbleShadowSystem];
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [...super.updateAfter(), CheckpointMarkerSystem];
    }
}
