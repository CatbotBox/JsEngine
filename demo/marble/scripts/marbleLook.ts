import {commandBufferOf, NULL_ENTITY, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {ease, Ease, lerpPackedRgb} from "@jsengine/engine/animation";
import {Vec} from "@jsengine/engine/math";
import type {ReadonlyVec} from "@jsengine/engine/math";
import {AfterPhysicsSystemGroup, TranslationAfterPhysicsSystem} from "@jsengine/engine/physics";
import type {Color} from "@jsengine/engine/rendering";
import {RenderMesh} from "@jsengine/engine/rendering/3d";
import type {Mesh} from "@jsengine/engine/rendering/3d";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {LocalPosition, LocalRotation} from "@jsengine/engine/translation";
import {Marble, MarbleGhost} from "./components";
import {fractionBetween} from "./fractions";
import {playEffect} from "./effectSounds";
import {MarbleFlowSystem} from "./marbleFlow";
import {MARBLE_CONFIG_FILE} from "./sceneFlow";
import {burstSparkles} from "./effectsLevel";
import {startShake} from "./viewShake";
import {MarbleConfig, MarbleState} from "../generated/config";
import type {FallFade, RespawnDrop} from "../generated/config";

const GHOST_PREFAB_FIELD = "MarbleConfig.respawnDrop.ghostPrefab";
const LANDED_MS = 0;
const NO_DROP_UNITS = 0;
const WHOLE = 1;
const NO_COLOR = -1 as Color;
const HIDDEN = false;
const WITH_DISABLED = {includeDisabled: true} as const;
const WITH_ENTITIES = {includeEntity: true} as const;
const MARBLE_ROWS = {read: {position: LocalPosition, rotation: LocalRotation}, write: {mesh: RenderMesh}};

interface MarbleRow {
    readonly entity: Entity;
    readonly position: {readonly xyz: ReadonlyVec<3>; readonly y: number};
    readonly rotation: {readonly xyzw: ReadonlyVec<4>};
    readonly mesh: RenderMesh;
}

export function dropInOffsetUnits(state: MarbleState, drop: RespawnDrop): number {
    if (state.dropInRemainingMs <= LANDED_MS) return NO_DROP_UNITS;
    return drop.heightUnits * (WHOLE - ease(Ease.QuadIn, WHOLE - state.dropInRemainingMs / drop.dropMs));
}

export class MarbleLookSystem extends System {
    private readonly marbles = this.createEntityQuery([Marble, LocalPosition, LocalRotation, RenderMesh]);
    private readonly ghosts = this.createEntityQuery([MarbleGhost, LocalPosition, LocalRotation]);
    private readonly landing = {xUnits: NO_DROP_UNITS, yUnits: NO_DROP_UNITS, zUnits: NO_DROP_UNITS};
    private readonly marbleUnits = Vec.alloc3();
    private readonly marbleRotation = Vec.alloc4();
    private ghost: Entity = NULL_ENTITY;
    private ghostShown = HIDDEN;
    private hiddenMarble: Entity = NULL_ENTITY;
    private hiddenMesh: Mesh | undefined;
    private restColor: Color = NO_COLOR;
    private fade!: FallFade;
    private dropping = false;

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [MarbleFlowSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [TranslationAfterPhysicsSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleState);
    }

    onUpdate(): void {
        const state = this.world.resources.get(MarbleState), config = this.world.resources.get(MarbleConfig);
        if (state.paused) return;
        if (!this.world.entityManager.exists(this.ghost)) {
            this.spawnGhost(config.respawnDrop);
            return;
        }
        this.advanceDrop(state, config);
        const offset = dropInOffsetUnits(state, config.respawnDrop);
        this.lookAtMarbles(config, offset);
        this.showGhost(offset > NO_DROP_UNITS);
    }

    private spawnGhost(drop: RespawnDrop): void {
        this.ghost = this.world.resources.get(PrefabSpawner).spawn(commandBufferOf(this.world), requirePrefab(drop.ghostPrefab, GHOST_PREFAB_FIELD, MARBLE_CONFIG_FILE)).root;
        this.ghostShown = HIDDEN;
    }

    private advanceDrop(state: MarbleState, config: MarbleConfig): void {
        if (state.dropInRemainingMs <= LANDED_MS) return;
        state.dropInRemainingMs = Math.max(LANDED_MS, state.dropInRemainingMs - this.world.time.deltaTimeMs);
        if (state.dropInRemainingMs > LANDED_MS) return;
        const drop = config.respawnDrop, checkpoint = state.checkpointUnits;
        state.padFlashRemainingMs = config.checkpointFlash.flashMs;
        this.landing.xUnits = Vec.x(checkpoint);
        this.landing.yUnits = Vec.y(checkpoint);
        this.landing.zUnits = Vec.z(checkpoint);
        burstSparkles(this.world, drop.landingBurst, this.landing);
        startShake(this.world, drop.landingShake);
        playEffect(this.world, config.sounds.bump);
    }

    private lookAtMarbles(config: MarbleConfig, dropOffsetUnits: number): void {
        const dropping = dropOffsetUnits > NO_DROP_UNITS;
        this.fade = config.fallFade;
        this.dropping = dropping;
        this.marbles.stream(MARBLE_ROWS, WITH_ENTITIES).consume(this.lookAtMarble);
        if (!dropping) return;
        this.ghosts.stream({write: {position: LocalPosition, rotation: LocalRotation}}, WITH_DISABLED).consume(row => {
            row.position.x = Vec.x(this.marbleUnits);
            row.position.y = Vec.y(this.marbleUnits) + dropOffsetUnits;
            row.position.z = Vec.z(this.marbleUnits);
            row.rotation.xyzw = this.marbleRotation;
        });
    }

    private readonly lookAtMarble = (row: MarbleRow): typeof Unchanged | undefined => {
        const fade = this.fade;
        if (this.restColor === NO_COLOR) this.restColor = row.mesh.color;
        Vec.copy(this.marbleUnits, row.position.xyz);
        Vec.copy(this.marbleRotation, row.rotation.xyzw);
        const depth = fractionBetween(fade.startBelowUnits - row.position.y, NO_DROP_UNITS, fade.fadeDepthUnits);
        const color = lerpPackedRgb(this.restColor, fade.color, depth), recolored = color !== row.mesh.color;
        if (recolored) row.mesh.color = color;
        const swapped = this.dropping ? this.hideMarble(row.entity, row.mesh) : this.revealMarble(row.entity, row.mesh);
        return recolored || swapped ? undefined : Unchanged;
    };

    private hideMarble(marble: Entity, mesh: RenderMesh): boolean {
        if (mesh.mesh === undefined) return false;
        this.hiddenMarble = marble;
        this.hiddenMesh = mesh.mesh;
        mesh.mesh = undefined;
        return true;
    }

    private revealMarble(marble: Entity, mesh: RenderMesh): boolean {
        if (marble !== this.hiddenMarble || mesh.mesh !== undefined) return false;
        mesh.mesh = this.hiddenMesh;
        this.hiddenMarble = NULL_ENTITY;
        this.hiddenMesh = undefined;
        return true;
    }

    private showGhost(visible: boolean): void {
        if (visible === this.ghostShown) return;
        this.ghostShown = visible;
        commandBufferOf(this.world).setEnabledState(this.ghost, visible);
    }
}
