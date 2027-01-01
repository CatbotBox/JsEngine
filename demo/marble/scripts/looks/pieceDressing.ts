import {commandBufferOf, System, Unchanged} from "@jsengine/engine/core";
import type {Component, ComponentCtor, Entity, SystemCtor} from "@jsengine/engine/core";
import {asFloat32Array, MAT4_ELEMENT} from "@jsengine/engine/math";
import type {ReadonlyVec} from "@jsengine/engine/math";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {RenderMesh} from "@jsengine/engine/rendering/3d";
import {LocalToWorld, Parent, TranslationSystemGroup} from "@jsengine/engine/translation";
import {BoostPad, Bumper, CheckpointMarker, Gem, GoalPad, MovingPlatform, RaceGhost} from "../components";
import {ConveyorArrow, ConveyorBelt, FloorSwitch, JumpLandingMark, JumpPad, JumpSpring, SweeperArm, SwitchButton, SwitchGate} from "../pieceComponents";
import {dressBelt, dressBeltArrow, dressPlatform, dressSweeperPart} from "./dressMovers";
import {dressBoostPad, dressGoal, dressJumpSocket, dressJumpSpring, dressLandingMark, dressMarker} from "./dressPads";
import {dressBumper, dressGem, dressRaceGhost} from "./dressSolids";
import {dressGate, dressSwitchButton, dressSwitchHousing} from "./dressSwitches";
import {Decoration} from "./lookComponents";
import {SizedMeshes} from "./partLayouts";
import type {Point} from "./partAssembler";
import type {Dress} from "./piece";
import {richLooksShown} from "./visuals";
import {MarbleConfig} from "../../generated/resources";
import {BoardMeshSystem} from "../board/boardMeshSystem";

const PIECES: readonly (readonly [piece: ComponentCtor<Component>, dress: Dress])[] = [
    [Bumper, dressBumper], [Gem, dressGem], [BoostPad, dressBoostPad], [CheckpointMarker, dressMarker], [GoalPad, dressGoal],
    [MovingPlatform, dressPlatform], [ConveyorBelt, dressBelt], [ConveyorArrow, dressBeltArrow], [SwitchGate, dressGate],
    [SwitchButton, dressSwitchButton], [JumpSpring, dressJumpSpring], [JumpLandingMark, dressLandingMark], [RaceGhost, dressRaceGhost],
];
const PARTS_BY_PARENT: readonly (readonly [parent: ComponentCtor<Component>, dress: Dress])[] = [[SweeperArm, dressSweeperPart], [FloorSwitch, dressSwitchHousing], [JumpPad, dressJumpSocket]];
const ROWS = {read: {localToWorld: LocalToWorld}, write: {mesh: RenderMesh}};
const DECORATION_ROWS = {read: {decoration: Decoration}};
const SCALE_STEPS_PER_UNIT = 1000;

interface PieceRow {
    readonly entity: Entity;
    readonly localToWorld: {readonly matrix: ReadonlyVec<16>};
    readonly mesh: RenderMesh;
}

function roundedScale(scale: Point): Point {
    const [x, y, z] = scale.map(value => Math.round(value * SCALE_STEPS_PER_UNIT) / SCALE_STEPS_PER_UNIT);
    return [x, y, z];
}

export class PieceDressingSystem extends System {
    private readonly meshes = this.createEntityQuery([RenderMesh, LocalToWorld]);
    private readonly decorations = this.createEntityQuery([Decoration]);
    private readonly dressed = new Set<Entity>();
    private readonly sized = new SizedMeshes();

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup, BoardMeshSystem, AfterPhysicsSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireAnyForUpdate(this.meshes);
    }

    onUpdate(): void {
        if (!richLooksShown(this.world)) return;
        const added = {includeEntity: true, includeDisabled: true, filterLastUpdated: this.lastUpdateStamp, structuralFilter: "additions"} as const;
        this.decorations.stream(DECORATION_ROWS, added).consume(({entity, decoration}) => {
            if (!decoration.isHeld) commandBufferOf(this.world).destroyEntity(entity);
        });
        this.meshes.stream(ROWS, added).consume(this.dress);
    }

    private readonly dress = ({entity, localToWorld, mesh}: PieceRow): typeof Unchanged | undefined => {
        if (this.dressed.has(entity)) return Unchanged;
        const dressOrNone = this.dressOf(entity);
        if (dressOrNone === undefined) return Unchanged;
        this.forgetGone();
        this.dressed.add(entity);
        const config = this.world.resources.get(MarbleConfig), looks = config.pieceLooks, m = asFloat32Array(localToWorld.matrix);
        const at: Point = [m[MAT4_ELEMENT.m03], m[MAT4_ELEMENT.m13], m[MAT4_ELEMENT.m23]];
        const scale: Point = [Math.hypot(m[MAT4_ELEMENT.m00], m[MAT4_ELEMENT.m20]), m[MAT4_ELEMENT.m11], Math.hypot(m[MAT4_ELEMENT.m02], m[MAT4_ELEMENT.m22])];
        const turnRad = Math.atan2(m[MAT4_ELEMENT.m02], m[MAT4_ELEMENT.m22]);
        dressOrNone({world: this.world, config, looks, meshes: looks.meshes, sized: this.sized, entity, mesh, at, scale: roundedScale(scale), turnRad});
        return undefined;
    };

    private dressOf(entity: Entity): Dress | undefined {
        const entities = this.world.entityManager, own = PIECES.find(([piece]) => entities.hasComponent(entity, piece));
        if (own !== undefined) return own[1];
        const parent = entities.getComponent<Parent>(entity, Parent)?.entity;
        return parent === undefined ? undefined : PARTS_BY_PARENT.find(([kind]) => entities.hasComponent(parent, kind))?.[1];
    }

    private forgetGone(): void {
        for (const entity of this.dressed) {
            if (!this.world.entityManager.exists(entity)) this.dressed.delete(entity);
        }
    }
}
