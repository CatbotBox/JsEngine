import {System, Unchanged} from "@jsengine/engine/core";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {Vec} from "@jsengine/engine/math";
import {RenderMesh} from "@jsengine/engine/rendering/3d";
import {LocalToWorld, MAT4_FLOATS_SHIFT, MAT4_TRANSLATION_X, MAT4_TRANSLATION_Z} from "@jsengine/engine/translation";
import {CheckpointMarker} from "./components";
import {MarbleConfig, MarbleState} from "../generated/config";

const SAME_SPOT_UNITS = 0.01;

export class CheckpointMarkerSystem extends System {
    private readonly markers = this.createEntityQuery([CheckpointMarker, LocalToWorld, RenderMesh]);

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleState);
        this.requireAnyForUpdate(this.markers);
    }

    onUpdate(): void {
        const config = this.world.resources.get(MarbleConfig), checkpoint = this.world.resources.get(MarbleState).checkpointUnits;
        const checkpointX = Vec.x(checkpoint), checkpointZ = Vec.z(checkpoint);
        this.markers.stream({read: {localToWorld: LocalToWorld}, write: {mesh: RenderMesh}}).consumeSpans(({start, end, cols, stores}) => {
            const matrices = cols.localToWorld!, meshes = stores.mesh!;
            let recolored = false;
            for (let i = start; i < end; i++) {
                const m = i << MAT4_FLOATS_SHIFT;
                const lit = Math.abs(matrices[m + MAT4_TRANSLATION_X] - checkpointX) < SAME_SPOT_UNITS && Math.abs(matrices[m + MAT4_TRANSLATION_Z] - checkpointZ) < SAME_SPOT_UNITS;
                const mesh = meshes.get(i) as RenderMesh, color = lit ? config.checkpointLitColor : config.checkpointIdleColor;
                if (mesh.color === color) continue;
                mesh.color = color;
                recolored = true;
            }
            if (!recolored) return Unchanged;
        });
    }
}
