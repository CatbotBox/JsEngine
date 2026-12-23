import {lerpPackedRgb} from "@jsengine/engine/animation";
import {FULL_TURN_RAD} from "@jsengine/engine/math";
import {NULL_ENTITY} from "@jsengine/engine/core";
import {PhysicsCasts, Trigger} from "@jsengine/engine/physics";
import {RenderMesh} from "@jsengine/engine/rendering/3d";
import {LocalPosition, Parent} from "@jsengine/engine/translation";
import {Marble, MovingPlatform} from "../components";
import {SweeperArm, TurnDirection} from "../pieceComponents";
import {levelFloorUnder} from "./levelFloor";
import {LampPart, SweepArcPart} from "./lookComponents";
import {PartAssembler} from "./partAssembler";
import type {Placement} from "./partAssembler";
import {modulesAlong} from "./partLayouts";
import {ahead} from "./piece";
import {PieceLookSystem} from "./pieceLookSystem";
import {floorColorOf} from "./visuals";

const CAST_FROM_UNITS = 2;
const LEVEL_UNITS = 0.02;
const ARC = {pitchUnits: 0.75, liftUnits: 0.014, insetUnits: 0.06, footprintUnits: 0.2};
const HALF_TURN_RAD = Math.PI;
const FORWARD_RAD = 0;
const LAMP_ROWS = {read: {part: LampPart}, write: {mesh: RenderMesh}};
const ARC_ROWS = {write: {part: SweepArcPart, position: LocalPosition, mesh: RenderMesh}};

export class SweeperLookSystem extends PieceLookSystem {
    protected readonly parts = this.createEntityQuery([LampPart, RenderMesh]);
    private readonly arcs = this.createEntityQuery([SweepArcPart, LocalPosition, RenderMesh]);
    private readonly ground = new PhysicsCasts(this, {targetsWithout: [Trigger, Marble, MovingPlatform, SweeperArm]});

    protected animate(): void {
        const {lampColor, lampDimColor, lampPeriodMs} = this.looks.sweeper, color = lerpPackedRgb(lampDimColor, lampColor, this.pulse(lampPeriodMs));
        this.parts.stream(LAMP_ROWS).consume(({mesh}) => {
            mesh.color = color;
        });
        this.arcs.stream(ARC_ROWS).consume(this.draw);
    }

    private readonly draw = ({part, position, mesh}: {part: SweepArcPart; position: LocalPosition; mesh: RenderMesh}): void => {
        if (part.drawn) return;
        part.drawn = true;
        const entities = this.world.entityManager, arm = entities.getComponent<SweeperArm>(entities.getComponent<Parent>(part.owner, Parent)?.entity ?? NULL_ENTITY, SweeperArm);
        const headingRad = arm?.direction === TurnDirection.Clockwise ? FORWARD_RAD : HALF_TURN_RAD, radius = part.radiusUnits - ARC.insetUnits;
        const dashes = modulesAlong(FULL_TURN_RAD * radius, ARC.pitchUnits), placements: Placement[] = [];
        for (let dash = 0; dash < dashes.count; dash++) {
            const azimuth = FULL_TURN_RAD * dash / dashes.count, at = ahead([0, 0, 0], azimuth, radius);
            if (this.onFloor(position.x + at[0], position.z + at[2])) placements.push({at, turnRad: azimuth + headingRad});
        }
        position.y = ARC.liftUnits;
        mesh.color = lerpPackedRgb(floorColorOf(this.world), this.looks.sweeper.arcColor, this.looks.sweeper.arcStrength);
        if (placements.length > 0) mesh.mesh = new PartAssembler().add(this.looks.meshes.sweepDash, ...placements).build();
    };

    private onFloor(x: number, z: number): boolean {
        const floorYUnits = levelFloorUnder(this.ground, {x, y: CAST_FROM_UNITS, z}, ARC.footprintUnits, CAST_FROM_UNITS + LEVEL_UNITS);
        return floorYUnits !== undefined && Math.abs(floorYUnits) < LEVEL_UNITS;
    }
}
