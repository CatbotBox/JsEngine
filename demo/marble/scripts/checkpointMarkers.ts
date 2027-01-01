import {System, Unchanged} from "@jsengine/engine/core";
import type {ColumnSpan, SystemCtor} from "@jsengine/engine/core";
import {ease, Ease, lerpPackedRgb} from "@jsengine/engine/animation";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {Vec} from "@jsengine/engine/math";
import {Color} from "@jsengine/engine/rendering";
import {RenderMesh} from "@jsengine/engine/rendering/3d";
import {LocalToWorld, MAT4_FLOATS_SHIFT, MAT4_TRANSLATION_X, MAT4_TRANSLATION_Z} from "@jsengine/engine/translation";
import {CheckpointMarker} from "./components";
import {fullEffectsShown} from "./effectsLevel";
import {MarbleLookSystem} from "./marbleLook";
import {MarbleConfig, MarbleState} from "../generated/resources";
import type {PadFlash} from "../generated/resources";

const SAME_SPOT_UNITS = 0.01;
const SETTLED_MS = 0;
const WHOLE = 1;
const MARKER_ROWS = {read: {localToWorld: LocalToWorld}, write: {mesh: RenderMesh}};

type MarkerSpan = ColumnSpan<"localToWorld" | "mesh">;

function litColorOf(config: MarbleConfig, state: MarbleState, flashing: boolean): Color {
    const flash: PadFlash = config.checkpointFlash;
    if (!flashing || state.padFlashRemainingMs <= SETTLED_MS) return config.checkpointLitColor;
    return lerpPackedRgb(flash.flashColor, config.checkpointLitColor, ease(Ease.QuadOut, WHOLE - state.padFlashRemainingMs / flash.flashMs));
}

export class CheckpointMarkerSystem extends System {
    private readonly markers = this.createEntityQuery([CheckpointMarker, LocalToWorld, RenderMesh]);
    private _checkpointX = SETTLED_MS;
    private _checkpointZ = SETTLED_MS;
    private _litColor = Color.BLACK;
    private _idleColor = Color.BLACK;

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [MarbleLookSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleState);
        this.requireAnyForUpdate(this.markers);
    }

    onUpdate(): void {
        const config = this.world.resources.get(MarbleConfig), state = this.world.resources.get(MarbleState), checkpoint = state.checkpointUnits;
        this._checkpointX = Vec.x(checkpoint);
        this._checkpointZ = Vec.z(checkpoint);
        this._litColor = litColorOf(config, state, fullEffectsShown(this.world));
        this._idleColor = config.checkpointIdleColor;
        this.markers.stream(MARKER_ROWS).consumeSpans(this.paint);
    }

    private readonly paint = ({start, end, cols, stores}: MarkerSpan): typeof Unchanged | undefined => {
        const matrices = cols.localToWorld!, meshes = stores.mesh!;
        let recolored = false;
        for (let i = start; i < end; i++) {
            const m = i << MAT4_FLOATS_SHIFT;
            const lit = Math.abs(matrices[m + MAT4_TRANSLATION_X] - this._checkpointX) < SAME_SPOT_UNITS && Math.abs(matrices[m + MAT4_TRANSLATION_Z] - this._checkpointZ) < SAME_SPOT_UNITS;
            const mesh = meshes.get(i) as RenderMesh, color = lit ? this._litColor : this._idleColor;
            if (mesh.color === color) continue;
            mesh.color = color;
            recolored = true;
        }
        return recolored ? undefined : Unchanged;
    };
}
