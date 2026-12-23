import {commandBufferOf} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {lerpPackedRgb} from "@jsengine/engine/animation";
import {FULL_TURN_RAD} from "@jsengine/engine/math";
import {PhysicsCasts, Trigger} from "@jsengine/engine/physics";
import {RenderMesh} from "@jsengine/engine/rendering/3d";
import {LocalPosition, LocalRotation} from "@jsengine/engine/translation";
import {Marble, MovingPlatform} from "../components";
import {HaloPart, JewelPart} from "./lookComponents";
import {levelFloorUnder} from "./levelFloor";
import {PieceLookSystem} from "./pieceLookSystem";
import {spawnRipple} from "./ripples";
import {floorColorOf} from "./visuals";

const REACH_UNITS = 2;
const HALO_LIFT_UNITS = 0.012;
const PHASE_PER_UNIT = 0.37;
const STILL_UNITS = 0;
const JEWEL_ROWS = {read: {part: JewelPart}, write: {position: LocalPosition, rotation: LocalRotation}};
const HALO_ROWS = {write: {part: HaloPart, position: LocalPosition, mesh: RenderMesh}};
const WITH_ENTITIES = {includeEntity: true} as const;

export class GemLookSystem extends PieceLookSystem {
    protected readonly parts = this.createEntityQuery([JewelPart, LocalPosition, LocalRotation]);
    private readonly halos = this.createEntityQuery([HaloPart, LocalPosition, RenderMesh]);
    private readonly ground = new PhysicsCasts(this, {targetsWithout: [Trigger, Marble, MovingPlatform]});
    private haloFade = 0;

    protected animate(): void {
        const {pulsePeriodMs, pulseDepth} = this.looks.gemHalo;
        this.haloFade = pulseDepth * this.pulse(pulsePeriodMs);
        this.halos.stream(HALO_ROWS, WITH_ENTITIES).consume(this.light);
        this.parts.stream(JEWEL_ROWS, WITH_ENTITIES).consume(this.float);
    }

    private readonly float = ({entity, part, position, rotation}: {entity: Entity; part: Readonly<Pick<JewelPart, "owner">>; position: LocalPosition; rotation: LocalRotation}): void => {
        const entities = this.world.entityManager, owner = entities.getComponent<LocalPosition>(part.owner, LocalPosition), turn = entities.getComponent<LocalRotation>(part.owner, LocalRotation);
        if (owner === undefined || turn === undefined) {
            commandBufferOf(this.world).destroyEntity(entity);
            return;
        }
        const {bobUnits, bobPeriodMs} = this.looks.jewel, phase = (owner.x + owner.z) * PHASE_PER_UNIT;
        position.x = owner.x;
        position.z = owner.z;
        position.y = owner.y + (this.fullEffects ? bobUnits * Math.sin(FULL_TURN_RAD * (this.clockMs / bobPeriodMs + phase)) : STILL_UNITS);
        rotation.xyzw = turn.xyzw;
    };

    private readonly light = ({entity, part, position, mesh}: {entity: Entity; part: HaloPart; position: LocalPosition; mesh: RenderMesh}): void => {
        if (!this.world.entityManager.exists(part.owner)) {
            if (mesh.mesh !== undefined) spawnRipple(this.world, this.looks.gemRipple, [position.x, position.y, position.z]);
            commandBufferOf(this.world).destroyEntity(entity);
            return;
        }
        if (!part.placed) this.place(part, position, mesh);
        mesh.color = lerpPackedRgb(this.looks.gemHalo.color, part.floorColor, this.haloFade);
    };

    private place(part: HaloPart, position: LocalPosition, mesh: RenderMesh): void {
        part.placed = true;
        part.floorColor = floorColorOf(this.world);
        const floorYUnits = levelFloorUnder(this.ground, position, this.looks.gemHalo.radiusUnits, REACH_UNITS);
        if (floorYUnits === undefined) return;
        position.y = floorYUnits + HALO_LIFT_UNITS;
        mesh.mesh = this.looks.meshes.halo;
    }
}
