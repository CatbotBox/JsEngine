import {commandBufferOf, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {ColumnSpan, Entity, SystemCtor} from "@jsengine/engine/core";
import {lerpPackedRgb} from "@jsengine/engine/animation";
import {asFloat32Array, MAT4_ELEMENT, MAT4_FLOATS_SHIFT, Quaternions, Vec} from "@jsengine/engine/math";
import type {ReadonlyVec} from "@jsengine/engine/math";
import {AfterPhysicsSystemGroup, PhysicsCasts, SphereCollider, TranslationAfterPhysicsSystem, Trigger} from "@jsengine/engine/physics";
import {activeRenderBackend, Color} from "@jsengine/engine/rendering";
import {DirectionalLight, RenderMesh} from "@jsengine/engine/rendering/3d";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {LocalPosition, LocalRotation, LocalScale, LocalToWorld} from "@jsengine/engine/translation";
import {AttractMarble, CheckpointMarker, GoalPad, Marble, MarbleShadow, PlainFloor} from "./components";
import {boardMeshesShown} from "./board/boardMeshSystem";
import {fractionBetween} from "./fractions";
import {MarbleFlowSystem} from "./marbleFlow";
import {dropInOffsetUnits, MarbleLookSystem} from "./marbleLook";
import {MARBLE_CONFIG_FILE} from "./sceneFlow";
import {MarbleConfig, MarbleState} from "../generated/config";
import type {BlobShadow} from "../generated/config";

const SHADOW_PREFAB_FIELD = "MarbleConfig.shadow.prefab";
const GPU_BACKEND = "gpu";
const TEXTURED_FLOOR_SHADE = 0.84;
const GROUNDED_UNITS = 0;
const FULL_SHADE = 1;
const FLAT_THICKNESS = 1;
const UPRIGHT_COSINE = 1;
const LEVEL_AXIS_LENGTH = 1e-6;
const NO_TILT_RAD = 0;
const ACROSS_SLOPE = 0;
const LOWEST_SUN_DROP = 0.2;
const HIDDEN = false;
const WITH_DISABLED = {includeDisabled: true} as const;
const WITH_ENTITIES = {includeEntity: true} as const;
const STILL = 0;
const DOWNWARD = -1;
const DOWN: ReadonlyVec<3> = Vec.alloc3(STILL, DOWNWARD, STILL);
const OVERLAY_ROWS = {read: {localToWorld: LocalToWorld, mesh: RenderMesh}};
const CUBE_HALF_EXTENT = 1;
const OVERLAY_CONTACT_UNITS = 0.1;

const MARBLE_ROWS = {read: {position: LocalPosition, scale: LocalScale, collider: SphereCollider}};
const ATTRACT_ROWS = {read: {attract: AttractMarble, position: LocalPosition, scale: LocalScale}};
const SUN_ROWS = {read: {localToWorld: LocalToWorld}};
const SHADOW_ROWS = {write: {position: LocalPosition, rotation: LocalRotation, scale: LocalScale, mesh: RenderMesh}};

type OverlaySpan = ColumnSpan<"localToWorld" | "mesh">;

interface MarbleRow {
    readonly entity: Entity;
    readonly position: Readonly<Pick<LocalPosition, "x" | "y" | "z">>;
    readonly scale: Readonly<Pick<LocalScale, "x" | "y" | "z">>;
    readonly collider: Readonly<Pick<SphereCollider, "radiusUnits">>;
}

interface AttractRow {
    readonly entity: Entity;
    readonly attract: Readonly<Pick<AttractMarble, "radiusUnits">>;
    readonly position: {readonly xyz: ReadonlyVec<3>};
    readonly scale: Readonly<Pick<LocalScale, "x" | "y" | "z">>;
}

interface ShadowRow {
    readonly position: LocalPosition;
    readonly rotation: LocalRotation;
    readonly scale: LocalScale;
    readonly mesh: RenderMesh;
}

function axisCoordinate(matrices: Float32Array, axisStart: number, offsetX: number, offsetY: number, offsetZ: number): number {
    const axisX = matrices[axisStart], axisY = matrices[axisStart + MAT4_ELEMENT.m10], axisZ = matrices[axisStart + MAT4_ELEMENT.m20];
    return (offsetX * axisX + offsetY * axisY + offsetZ * axisZ) / (axisX * axisX + axisY * axisY + axisZ * axisZ);
}

function axisLengthOf(matrices: Float32Array, axisStart: number): number {
    return Math.hypot(matrices[axisStart], matrices[axisStart + MAT4_ELEMENT.m10], matrices[axisStart + MAT4_ELEMENT.m20]);
}

export class MarbleShadowSystem extends System {
    private readonly marbles = this.createEntityQuery([Marble, LocalPosition, LocalScale, SphereCollider]);
    private readonly attractMarbles = this.createEntityQuery([AttractMarble, LocalPosition, LocalScale]);
    private readonly shadows = this.createEntityQuery([MarbleShadow, LocalPosition, LocalRotation, LocalScale, RenderMesh]);
    private readonly suns = this.createEntityQuery([DirectionalLight, LocalToWorld]);
    private readonly checkpointMarkers = this.createEntityQuery([CheckpointMarker, LocalToWorld, RenderMesh]);
    private readonly goalPads = this.createEntityQuery([GoalPad, LocalToWorld, RenderMesh]);
    private readonly ground = new PhysicsCasts(this, {targetsWithout: [Trigger, Marble]});
    private readonly marbleUnits = Vec.alloc3();
    private readonly sunDirection = Vec.alloc3();
    private readonly tiltAxis = Vec.alloc3();
    private readonly surfaceTilt = Vec.alloc4();
    private readonly groundPoint = Vec.alloc3();
    private readonly shadowUnits = Vec.alloc3();
    private shadowColor = Color.BLACK;
    private shadowRadiusUnits = GROUNDED_UNITS;
    private dropOffsetUnits = GROUNDED_UNITS;
    private surfaceColor = Color.BLACK;
    private marble: Entity = NULL_ENTITY;
    private marbleRadiusUnits = GROUNDED_UNITS;
    private shadow: Entity = NULL_ENTITY;
    private shown = HIDDEN;

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [MarbleFlowSystem, MarbleLookSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [TranslationAfterPhysicsSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleState);
    }

    onUpdate(): void {
        const state = this.world.resources.get(MarbleState);
        if (state.paused) return;
        const marbleConfig = this.world.resources.get(MarbleConfig), config = marbleConfig.shadow;
        if (!this.world.entityManager.exists(this.shadow)) {
            this.spawnShadow(config);
            return;
        }
        this.show(this.findMarble(dropInOffsetUnits(state, marbleConfig.respawnDrop)) && this.drawsOnThisBackend(config) && this.placeShadow(config));
    }

    private spawnShadow(config: BlobShadow): void {
        const prefab = requirePrefab(config.prefab, SHADOW_PREFAB_FIELD, MARBLE_CONFIG_FILE);
        this.shadow = this.world.resources.get(PrefabSpawner).spawn(commandBufferOf(this.world), prefab).root;
        this.shown = HIDDEN;
    }

    private drawsOnThisBackend(config: BlobShadow): boolean {
        return config.drawOnGpu || activeRenderBackend(this.world) !== GPU_BACKEND;
    }

    private findMarble(dropOffsetUnits: number): boolean {
        this.marble = NULL_ENTITY;
        this.dropOffsetUnits = dropOffsetUnits;
        this.marbles.stream(MARBLE_ROWS, WITH_ENTITIES).consume(this.takeMarble);
        if (this.marble === NULL_ENTITY) this.attractMarbles.stream(ATTRACT_ROWS, WITH_ENTITIES).consume(this.takeAttractMarble);
        return this.marble !== NULL_ENTITY;
    }

    private readonly takeMarble = (row: MarbleRow): void => {
        if (this.marble !== NULL_ENTITY) return;
        this.marble = row.entity;
        Vec.set3(this.marbleUnits, row.position.x, row.position.y + this.dropOffsetUnits, row.position.z);
        this.marbleRadiusUnits = row.collider.radiusUnits * Math.max(row.scale.x, row.scale.y, row.scale.z);
    };

    private readonly takeAttractMarble = (row: AttractRow): void => {
        if (this.marble !== NULL_ENTITY) return;
        this.marble = row.entity;
        Vec.copy(this.marbleUnits, row.position.xyz);
        this.marbleRadiusUnits = row.attract.radiusUnits * Math.max(row.scale.x, row.scale.y, row.scale.z);
    };

    private findSunDirection(): void {
        Vec.copy(this.sunDirection, DOWN);
        this.suns.stream(SUN_ROWS).consume(this.takeSun);
    }

    private readonly takeSun = ({localToWorld}: {localToWorld: {readonly matrix: ReadonlyVec<16>}}): void => {
        const m = asFloat32Array(localToWorld.matrix);
        if (m[MAT4_ELEMENT.m12] > -LOWEST_SUN_DROP) return;
        Vec.set3(this.sunDirection, m[MAT4_ELEMENT.m02], m[MAT4_ELEMENT.m12], m[MAT4_ELEMENT.m22]);
    };

    private placeShadow(config: BlobShadow): boolean {
        if (!this.ground.raycast(this.marbleUnits, DOWN, config.castUnits, this.marble)) return false;
        const hit = this.ground.hit, height = Math.max(GROUNDED_UNITS, hit.distanceUnits - this.marbleRadiusUnits);
        const highness = fractionBetween(height, GROUNDED_UNITS, config.fadeHeightUnits);
        if (highness >= FULL_SHADE) return false;
        const surfaceColor = this.surfaceColorAt(hit.point, this.groundColorOf(hit.entity, config));
        const shade = config.contactShade + (FULL_SHADE - config.contactShade) * highness;
        this.shadowColor = lerpPackedRgb(Color.BLACK, surfaceColor, shade);
        this.shadowRadiusUnits = config.restRadiusUnits + (config.highRadiusUnits - config.restRadiusUnits) * highness;
        this.findSunDirection();
        this.tiltOnto(hit.normal);
        const sun = this.sunDirection, alongSun = hit.distanceUnits * config.sunSlant / -Vec.y(sun);
        const point = hit.point, normal = hit.normal, lift = config.liftUnits;
        Vec.set3(this.shadowUnits,
            Vec.x(point) + Vec.x(normal) * lift + Vec.x(sun) * alongSun,
            Vec.y(point) + Vec.y(normal) * lift,
            Vec.z(point) + Vec.z(normal) * lift + Vec.z(sun) * alongSun);
        this.shadows.stream(SHADOW_ROWS, WITH_DISABLED).consume(this.placeBlob);
        return true;
    }

    private readonly placeBlob = ({position, rotation, scale, mesh}: ShadowRow): void => {
        position.xyz = this.shadowUnits;
        rotation.xyzw = this.surfaceTilt;
        scale.x = scale.z = this.shadowRadiusUnits;
        scale.y = FLAT_THICKNESS;
        mesh.color = this.shadowColor;
    };

    private groundColorOf(ground: Entity, config: BlobShadow): Color {
        const entities = this.world.entityManager, color = entities.getComponent<RenderMesh>(ground, RenderMesh)?.color ?? config.surfaceColor;
        return entities.hasComponent(ground, PlainFloor) && boardMeshesShown(activeRenderBackend(this.world)) ? lerpPackedRgb(Color.BLACK, color, TEXTURED_FLOOR_SHADE) : color;
    }

    private surfaceColorAt(point: ReadonlyVec<3>, groundColor: Color): Color {
        Vec.copy(this.groundPoint, point);
        this.surfaceColor = groundColor;
        this.checkpointMarkers.stream(OVERLAY_ROWS).consumeSpans(this.takeOverlayColor);
        this.goalPads.stream(OVERLAY_ROWS).consumeSpans(this.takeOverlayColor);
        return this.surfaceColor;
    }

    private readonly takeOverlayColor = ({start, end, cols, stores}: OverlaySpan): void => {
        const matrices = cols.localToWorld!, meshes = stores.mesh!, point = this.groundPoint;
        for (let i = start; i < end; i++) {
            const m = i << MAT4_FLOATS_SHIFT;
            const offsetX = Vec.x(point) - matrices[m + MAT4_ELEMENT.m03], offsetY = Vec.y(point) - matrices[m + MAT4_ELEMENT.m13], offsetZ = Vec.z(point) - matrices[m + MAT4_ELEMENT.m23];
            const across = axisCoordinate(matrices, m + MAT4_ELEMENT.m00, offsetX, offsetY, offsetZ);
            const along = axisCoordinate(matrices, m + MAT4_ELEMENT.m02, offsetX, offsetY, offsetZ);
            const aboveUnits = axisCoordinate(matrices, m + MAT4_ELEMENT.m01, offsetX, offsetY, offsetZ) * axisLengthOf(matrices, m + MAT4_ELEMENT.m01);
            if (Math.abs(across) > CUBE_HALF_EXTENT || Math.abs(along) > CUBE_HALF_EXTENT || Math.abs(aboveUnits) > OVERLAY_CONTACT_UNITS) continue;
            this.surfaceColor = (meshes.get(i) as RenderMesh).color;
        }
    };

    private tiltOnto(normal: ReadonlyVec<3>): void {
        Vec.set3(this.tiltAxis, Vec.z(normal), ACROSS_SLOPE, -Vec.x(normal));
        const axisLength = Math.hypot(Vec.x(this.tiltAxis), Vec.z(this.tiltAxis));
        if (axisLength < LEVEL_AXIS_LENGTH) {
            Quaternions.qFromAxisAngleInto(this.surfaceTilt, DOWN, NO_TILT_RAD);
            return;
        }
        Vec.set3(this.tiltAxis, Vec.x(this.tiltAxis) / axisLength, ACROSS_SLOPE, Vec.z(this.tiltAxis) / axisLength);
        Quaternions.qFromAxisAngleInto(this.surfaceTilt, this.tiltAxis, Math.acos(Math.min(UPRIGHT_COSINE, Vec.y(normal))));
    }

    private show(visible: boolean): void {
        if (visible === this.shown) return;
        this.shown = visible;
        commandBufferOf(this.world).setEnabledState(this.shadow, visible);
    }
}
