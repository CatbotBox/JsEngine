import {System} from "@jsengine/engine/core";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {HALF} from "@jsengine/engine/math";
import {RenderMesh} from "@jsengine/engine/rendering/3d";
import {LocalPosition, LocalScale} from "@jsengine/engine/translation";
import {Marble, RunPiece} from "./marbleRun";
import {MARBLE_RADIUS} from "./runPlan";

const FREE_COLOR = 0xb9acf0;
const PRESSED_COLOR = 0x35d0a5;
const REACH_UNITS = 2 * MARBLE_RADIUS;

export class RunPlateSystem extends System {
    private readonly _pieces = this.createEntityQuery([RunPiece, LocalPosition, LocalScale, RenderMesh]);
    private readonly _marbles = this.createEntityQuery([Marble, LocalPosition]);

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._marbles);
    }

    onUpdate(): void {
        const marble = this._marbles.tryGetSingleton({position: LocalPosition})?.position;
        this._pieces.stream({read: {piece: RunPiece, position: LocalPosition, scale: LocalScale}, write: {mesh: RenderMesh}}).forEach(({piece, position, scale, mesh}) => {
            if (!piece.isPlate) return;
            const isPressed = marble !== undefined && Math.abs(marble.x - position.x) < scale.x * HALF && Math.abs(marble.y - position.y) < REACH_UNITS;
            const color = isPressed ? PRESSED_COLOR : FREE_COLOR;
            if (mesh.color !== color) mesh.color = color;
        });
    }
}
