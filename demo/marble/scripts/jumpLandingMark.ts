import {commandBufferOf, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {Vec} from "@jsengine/engine/math";
import type {ReadonlyVec} from "@jsengine/engine/math";
import {Velocity} from "@jsengine/engine/motion";
import {AfterPhysicsSystemGroup, PhysicsCasts, PhysicsSettings, SphereCollider, TranslationAfterPhysicsSystem, Trigger} from "@jsengine/engine/physics";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {LocalPosition, LocalScale} from "@jsengine/engine/translation";
import {Marble} from "./components";
import {JumpPadSystem} from "./jumpPads";
import {JumpLandingMark} from "./pieceComponents";
import {MARBLE_CONFIG_FILE} from "./sceneFlow";
import {MarbleConfig, MarbleState} from "../generated/resources";

const MARK_PREFAB_FIELD = "MarbleConfig.jumpPads.landingMarkPrefab";
const HIDDEN = false;
const HALF = 0.5;
const TWICE = 2;
const STILL = 0;
const DOWNWARD = -1;
const FLOOR_LEVEL_UNITS = 0;
const DOWN: ReadonlyVec<3> = Vec.alloc3(STILL, DOWNWARD, STILL);
const WITH_DISABLED = {includeDisabled: true} as const;
const MARBLE_ROWS = {read: {position: LocalPosition, velocity: Velocity, scale: LocalScale, collider: SphereCollider}};
const MARK_ROWS = {write: {position: LocalPosition}};

interface MarbleRow {
    readonly position: {readonly xyz: ReadonlyVec<3>};
    readonly velocity: Readonly<Pick<Velocity, "xUnitsPerSecond" | "yUnitsPerSecond" | "zUnitsPerSecond">>;
    readonly scale: Readonly<Pick<LocalScale, "x">>;
    readonly collider: Readonly<Pick<SphereCollider, "radiusUnits">>;
}

export class JumpLandingMarkSystem extends System {
    private readonly marbles = this.createEntityQuery([Marble, LocalPosition, Velocity, LocalScale, SphereCollider]);
    private readonly marks = this.createEntityQuery([JumpLandingMark, LocalPosition]);
    private readonly ground = new PhysicsCasts(this, {targetsWithout: [Trigger, Marble]});
    private readonly marbleUnits = Vec.alloc3();
    private readonly marbleVelocity = Vec.alloc3();
    private readonly landingUnits = Vec.alloc3();
    private marbleRadiusUnits = STILL;
    private mark: Entity = NULL_ENTITY;
    private shown = HIDDEN;

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [JumpPadSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [TranslationAfterPhysicsSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleState);
    }

    onUpdate(): void {
        if (this.world.resources.get(MarbleState).paused) return;
        const config = this.world.resources.get(MarbleConfig), flying = this.world.tryGetSystem(JumpPadSystem)?.marbleInFlight === true;
        if (!this.world.entityManager.exists(this.mark)) {
            this.shown = HIDDEN;
            if (flying) this.spawnMark(config);
            return;
        }
        const visible = flying && this.findLanding(config);
        if (visible) this.marks.stream(MARK_ROWS, WITH_DISABLED).consume(this.placeMark);
        this.show(visible);
    }

    private spawnMark(config: MarbleConfig): void {
        this.mark = this.world.resources.get(PrefabSpawner).spawn(commandBufferOf(this.world), requirePrefab(config.jumpPads.landingMarkPrefab, MARK_PREFAB_FIELD, MARBLE_CONFIG_FILE)).root;
    }

    private findLanding(config: MarbleConfig): boolean {
        this.marbles.stream(MARBLE_ROWS).consume(this.takeMarble);
        this.aimAtHeight(FLOOR_LEVEL_UNITS);
        if (!this.ground.raycast(this.landingUnits, DOWN, config.shadow.castUnits, NULL_ENTITY)) return false;
        this.aimAtHeight(Vec.y(this.ground.hit.point));
        if (!this.ground.raycast(this.landingUnits, DOWN, config.shadow.castUnits, NULL_ENTITY)) return false;
        const point = this.ground.hit.point;
        Vec.set3(this.landingUnits, Vec.x(point), Vec.y(point) + config.shadow.liftUnits, Vec.z(point));
        return true;
    }

    private aimAtHeight(surfaceUnits: number): void {
        const gravity = this.world.resources.getOrCreate(PhysicsSettings).gravityUnitsPerSecondSquared, fall = -Vec.y(gravity), rise = Vec.y(this.marbleVelocity);
        const dropUnits = Math.max(STILL, Vec.y(this.marbleUnits) - this.marbleRadiusUnits - surfaceUnits);
        const seconds = (rise + Math.sqrt(rise * rise + TWICE * fall * dropUnits)) / fall;
        Vec.set3(this.landingUnits,
            Vec.x(this.marbleUnits) + (Vec.x(this.marbleVelocity) + HALF * Vec.x(gravity) * seconds) * seconds,
            Vec.y(this.marbleUnits),
            Vec.z(this.marbleUnits) + (Vec.z(this.marbleVelocity) + HALF * Vec.z(gravity) * seconds) * seconds);
    }

    private readonly takeMarble = ({position, velocity, scale, collider}: MarbleRow): void => {
        Vec.copy(this.marbleUnits, position.xyz);
        Vec.set3(this.marbleVelocity, velocity.xUnitsPerSecond, velocity.yUnitsPerSecond, velocity.zUnitsPerSecond);
        this.marbleRadiusUnits = collider.radiusUnits * scale.x;
    };

    private readonly placeMark = ({position}: {position: LocalPosition}): void => {
        position.xyz = this.landingUnits;
    };

    private show(visible: boolean): void {
        if (visible === this.shown) return;
        this.shown = visible;
        commandBufferOf(this.world).setEnabledState(this.mark, visible);
    }
}
