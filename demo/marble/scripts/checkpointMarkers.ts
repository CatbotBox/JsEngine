import {System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {ease, Ease, lerpPackedRgb} from "@jsengine/engine/animation";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {Vec} from "@jsengine/engine/math";
import {RenderMesh} from "@jsengine/engine/rendering/3d";
import {LocalToWorld, MAT4_FLOATS_SHIFT, MAT4_TRANSLATION_X, MAT4_TRANSLATION_Z} from "@jsengine/engine/translation";
import {CheckpointMarker} from "./components";
import {fullEffectsShown} from "./effectsLevel";
import {MarbleLookSystem} from "./marbleLook";
import {MarbleConfig, MarbleState} from "../generated/config";
import type {PadFlash} from "../generated/config";

const SAME_SPOT_UNITS = 0.01;
const SETTLED_MS = 0;
const WHOLE = 1;

function litColorOf(config: MarbleConfig, state: MarbleState, flashing: boolean): number {
    const flash: PadFlash = config.checkpointFlash;
    if (!flashing || state.padFlashRemainingMs <= SETTLED_MS) return config.checkpointLitColor;
    return lerpPackedRgb(flash.flashColor, config.checkpointLitColor, ease(Ease.QuadOut, WHOLE - state.padFlashRemainingMs / flash.flashMs));
}

export class CheckpointMarkerSystem extends System {
    private readonly markers = this.createEntityQuery([CheckpointMarker, LocalToWorld, RenderMesh]);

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
        const checkpointX = Vec.x(checkpoint), checkpointZ = Vec.z(checkpoint), litColor = litColorOf(config, state, fullEffectsShown(this.world));
        this.markers.stream({read: {localToWorld: LocalToWorld}, write: {mesh: RenderMesh}}).consumeSpans(({start, end, cols, stores}) => {
            const matrices = cols.localToWorld!, meshes = stores.mesh!;
            let recolored = false;
            for (let i = start; i < end; i++) {
                const m = i << MAT4_FLOATS_SHIFT;
                const lit = Math.abs(matrices[m + MAT4_TRANSLATION_X] - checkpointX) < SAME_SPOT_UNITS && Math.abs(matrices[m + MAT4_TRANSLATION_Z] - checkpointZ) < SAME_SPOT_UNITS;
                const mesh = meshes.get(i) as RenderMesh, color = lit ? litColor : config.checkpointIdleColor;
                if (mesh.color === color) continue;
                mesh.color = color;
                recolored = true;
            }
            if (!recolored) return Unchanged;
        });
    }
}
