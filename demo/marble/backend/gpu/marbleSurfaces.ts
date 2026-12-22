import {EntityCommandBuffer, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {asFloat32Array, MAT4_ELEMENT, Quaternions, Vec} from "@jsengine/engine/math";
import type {ReadonlyVec} from "@jsengine/engine/math";
import {BLACK_RGB, Camera, CHANNEL_MASK, CHANNEL_MAX, GREEN_SHIFT, RED_SHIFT, RenderingSystemGroup} from "@jsengine/engine/rendering";
import {RenderMesh} from "@jsengine/engine/rendering/3d";
import {LocalRotation, LocalToWorld, TranslationSystemGroup} from "@jsengine/engine/translation";
import {GpuShaderLibrary, GpuSurfaceShader} from "@jsengine/backends/gpu";
import {MarbleConfig} from "../../generated/config";
import {BoardMeshSystem} from "../../scripts/board/boardMeshSystem";
import {LIGHT_MAPPED_TEXTURE_REPEATS} from "../../scripts/board/floorTexturing";
import {AttractMarble, Backdrop, Marble, MarbleGhost, PlainFloor, RaceGhost, Sparkle, TiltPivot} from "../../scripts/components";
import {FloorSurface} from "../../scripts/pieceComponents";

const MARBLE_SHADER = "marbleGlass";
const BOARD_SHADER = "board";
const BLUE_SHIFT = 0;
const NO_REPEATS = 0;
const ON_BOARD = 0;
const BEHIND_BOARD = 1;
const NO_RADIUS_UNITS = 0;
const UNPLACED_MARBLE = [0, 0, 0] as const;
const WITH_ENTITIES = {includeEntity: true} as const;
const WITH_DISABLED_ENTITIES = {includeEntity: true, includeDisabled: true} as const;
const PLACE_ROWS = {read: {localToWorld: LocalToWorld}};
const ROTATION_ROWS = {read: {rotation: LocalRotation}};
const FLOOR_ROWS = {read: {mesh: RenderMesh}};
const SURFACE_ROWS = {write: {surface: GpuSurfaceShader}};
const GLASS_ROWS = {read: {rotation: LocalRotation}, write: {surface: GpuSurfaceShader}};

interface PlaceRow {
    readonly localToWorld: {readonly matrix: ReadonlyVec<16>};
}

function channelOf(rgb: number, shift: number): number {
    return ((rgb >> shift) & CHANNEL_MASK) / CHANNEL_MAX;
}

export class MarbleSurfaceSystem extends System {
    private readonly plainMeshes = this.createEntityQuery([RenderMesh, LocalToWorld], [GpuSurfaceShader, Sparkle, RaceGhost]);
    private readonly surfaces = this.createEntityQuery([RenderMesh, GpuSurfaceShader], [Marble, AttractMarble, MarbleGhost]);
    private readonly glasses = [Marble, AttractMarble, MarbleGhost].map(kind => this.createEntityQuery([kind, LocalRotation, GpuSurfaceShader]));
    private readonly marbles = [Marble, AttractMarble].map(kind => this.createEntityQuery([kind, LocalToWorld]));
    private readonly cameras = this.createEntityQuery([Camera, LocalToWorld, LocalRotation]);
    private readonly pivots = this.createEntityQuery([TiltPivot, LocalRotation]);
    private readonly plainFloors = this.createEntityQuery([PlainFloor, RenderMesh]);
    private readonly buffer = new EntityCommandBuffer();
    private readonly marbleUnits = Vec.alloc3();
    private readonly marbleInView = Vec.alloc3();
    private readonly viewRotation = Vec.alloc4();
    private readonly glassRotation = Vec.alloc4();
    private marbleRadiusUnits = NO_RADIUS_UNITS;
    private floorColor = BLACK_RGB;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup, BoardMeshSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireAnyForUpdate(this.cameras);
        const {marble, board} = this.world.resources.get(MarbleConfig).surfaceShaders;
        const library = this.world.resources.getOrCreate(GpuShaderLibrary);
        if (marble !== undefined) library.register(MARBLE_SHADER, marble.code);
        if (board !== undefined) library.register(BOARD_SHADER, board.code);
    }

    onUpdate(): void {
        this.assignShaders();
        this.marbleRadiusUnits = NO_RADIUS_UNITS;
        for (const query of this.marbles) query.stream(PLACE_ROWS).consume(this.takeMarble);
        this.cameras.stream(PLACE_ROWS).consume(this.placeInView);
        this.surfaces.stream(SURFACE_ROWS).consume(this.writeBoard);
        this.plainFloors.stream(FLOOR_ROWS).consume(this.takeFloorColor);
        this.findViewRotation();
        for (const query of this.glasses) query.stream(GLASS_ROWS).consume(this.writeGlass);
    }

    private assignShaders(): void {
        if (!this.plainMeshes.hasEntity()) return;
        const entities = this.entityManager;
        this.plainMeshes.stream(PLACE_ROWS, WITH_DISABLED_ENTITIES).consume(({entity}: {entity: Entity}) => {
            const isGlass = [Marble, AttractMarble, MarbleGhost].some(kind => entities.hasComponent(entity, kind));
            const isFloor = entities.hasComponent(entity, PlainFloor) || entities.hasComponent(entity, FloorSurface);
            const place = entities.hasComponent(entity, Backdrop) ? BEHIND_BOARD : ON_BOARD;
            const repeats = isFloor ? LIGHT_MAPPED_TEXTURE_REPEATS : NO_REPEATS;
            this.buffer.addComponent(entity, isGlass
                ? new GpuSurfaceShader(MARBLE_SHADER)
                : new GpuSurfaceShader(BOARD_SHADER, [...UNPLACED_MARBLE, NO_RADIUS_UNITS, repeats, place]));
        });
        this.buffer.playback(entities);
    }

    private readonly takeMarble = ({localToWorld}: PlaceRow): void => {
        const m = asFloat32Array(localToWorld.matrix);
        Vec.set3(this.marbleUnits, m[MAT4_ELEMENT.m03], m[MAT4_ELEMENT.m13], m[MAT4_ELEMENT.m23]);
        this.marbleRadiusUnits = Math.hypot(m[MAT4_ELEMENT.m00], m[MAT4_ELEMENT.m10], m[MAT4_ELEMENT.m20]);
    };

    private readonly placeInView = ({localToWorld}: PlaceRow): void => {
        const m = asFloat32Array(localToWorld.matrix), marble = this.marbleUnits;
        const x = Vec.x(marble) - m[MAT4_ELEMENT.m03];
        const y = Vec.y(marble) - m[MAT4_ELEMENT.m13];
        const z = Vec.z(marble) - m[MAT4_ELEMENT.m23];
        Vec.set3(this.marbleInView,
            x * m[MAT4_ELEMENT.m00] + y * m[MAT4_ELEMENT.m10] + z * m[MAT4_ELEMENT.m20],
            x * m[MAT4_ELEMENT.m01] + y * m[MAT4_ELEMENT.m11] + z * m[MAT4_ELEMENT.m21],
            x * m[MAT4_ELEMENT.m02] + y * m[MAT4_ELEMENT.m12] + z * m[MAT4_ELEMENT.m22]);
    };

    private readonly writeBoard = ({surface}: {surface: GpuSurfaceShader}): typeof Unchanged | undefined => {
        const marble = this.marbleInView, radius = Math.fround(this.marbleRadiusUnits);
        const x = Math.fround(Vec.x(marble)), y = Math.fround(Vec.y(marble)), z = Math.fround(Vec.z(marble));
        if (surface.param0 === x && surface.param1 === y && surface.param2 === z && surface.param3 === radius) return Unchanged;
        surface.param0 = x;
        surface.param1 = y;
        surface.param2 = z;
        surface.param3 = radius;
        return undefined;
    };

    private readonly takeFloorColor = ({mesh}: {mesh: Readonly<Pick<RenderMesh, "color">>}): void => {
        this.floorColor = mesh.color;
    };

    private findViewRotation(): void {
        this.pivots.stream(ROTATION_ROWS, WITH_ENTITIES).consume(({rotation}) => Vec.copy(this.viewRotation, rotation.xyzw));
        this.cameras.stream(ROTATION_ROWS).consume(({rotation}) => {
            const q = Quaternions.qMulInto(this.viewRotation, this.viewRotation, rotation.xyzw);
            Vec.copy(q, Vec.alloc4(-Vec.x(q), -Vec.y(q), -Vec.z(q), Vec.w(q)));
        });
    }

    private readonly writeGlass = ({rotation, surface}: {rotation: {readonly xyzw: ReadonlyVec<4>}; surface: GpuSurfaceShader}): void => {
        const q = Quaternions.qMulInto(this.glassRotation, this.viewRotation, rotation.xyzw);
        const color = this.floorColor;
        surface.param0 = Vec.x(q);
        surface.param1 = Vec.y(q);
        surface.param2 = Vec.z(q);
        surface.param3 = Vec.w(q);
        surface.param4 = channelOf(color, RED_SHIFT);
        surface.param5 = channelOf(color, GREEN_SHIFT);
        surface.param6 = channelOf(color, BLUE_SHIFT);
    };
}
