import {commandBufferOf, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {Vec} from "@jsengine/engine/math";
import type {ReadonlyVec} from "@jsengine/engine/math";
import {AfterPhysicsSystemGroup, TranslationAfterPhysicsSystem} from "@jsengine/engine/physics";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {LocalPosition} from "@jsengine/engine/translation";
import {Marble, RaceGhost} from "./components";
import {raceGhostRunOf} from "./ghostRun";
import type {RaceGhostRun} from "./ghostRun";
import {placeOnTrack} from "./ghostTrack";
import {racingGhost} from "./ghostSplits";
import {MarbleFlowSystem} from "./marbleFlow";
import {marbleProgressOf} from "./progress";
import {MARBLE_CONFIG_FILE} from "./sceneFlow";
import {MarbleConfig, MarblePhase, MarbleSettings, MarbleState} from "../generated/resources";

const GHOST_PREFAB_FIELD = "MarbleConfig.ghostRace.prefab";
const NO_GHOST_MS = 0;
const CLOCK_STOPPED_MS = 0;
const HIDDEN = false;
const WITH_DISABLED = {includeDisabled: true} as const;
const POSITION_ROWS = {read: {position: LocalPosition}};
const GHOST_ROWS = {write: {position: LocalPosition}};

export class RaceGhostSystem extends System {
    private readonly marbles = this.createEntityQuery([Marble, LocalPosition]);
    private readonly ghosts = this.createEntityQuery([RaceGhost, LocalPosition]);
    private readonly marbleUnits = Vec.alloc3();
    private readonly ghostUnits = Vec.alloc3();
    private ghost: Entity = NULL_ENTITY;
    private shown = HIDDEN;
    private levelStartPending = true;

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
        this.requireResourceForUpdate(MarbleSettings);
    }

    onUpdate(): void {
        const state = this.world.resources.get(MarbleState), config = this.world.resources.get(MarbleConfig);
        if (state.phase === MarblePhase.Loading || state.phase === MarblePhase.Starting) {
            this.levelStartPending = true;
            return;
        }
        if (state.phase === MarblePhase.Title) return;
        const run = raceGhostRunOf(this.world);
        if (this.levelStartPending) this.beginLevel(run, state, config);
        if (state.phase === MarblePhase.Playing && !state.paused) this.recordMarble(run, state);
        if (run.racedOrUndefined === undefined) return;
        if (!this.world.entityManager.exists(this.ghost)) {
            this.spawnGhost(config);
            return;
        }
        const visible = racingGhost(this.world, state) && state.elapsedMs > CLOCK_STOPPED_MS;
        if (visible && !state.paused) this.placeGhost(run, state.elapsedMs);
        this.show(visible);
    }

    private beginLevel(run: RaceGhostRun, state: MarbleState, config: MarbleConfig): void {
        this.levelStartPending = false;
        run.recorder.begin(config.ghostRace);
        const level = config.levels[state.levelIndex];
        run.racedOrUndefined = level === undefined ? undefined : marbleProgressOf(this.world).data.ghosts.get(level.id);
        state.ghostTimeMs = run.racedOrUndefined?.durationMs ?? NO_GHOST_MS;
    }

    private recordMarble(run: RaceGhostRun, state: MarbleState): void {
        this.marbles.stream(POSITION_ROWS).consume(this.takeMarble);
        run.recorder.record(state.elapsedMs, this.marbleUnits);
    }

    private readonly takeMarble = ({position}: {position: {readonly xyz: ReadonlyVec<3>}}): void => {
        Vec.copy(this.marbleUnits, position.xyz);
    };

    private readonly placeOnTrack = ({position}: {position: LocalPosition}): void => {
        position.xyz = this.ghostUnits;
    };

    private spawnGhost(config: MarbleConfig): void {
        const prefab = requirePrefab(config.ghostRace.prefab, GHOST_PREFAB_FIELD, MARBLE_CONFIG_FILE);
        this.ghost = this.world.resources.get(PrefabSpawner).spawn(commandBufferOf(this.world), prefab).root;
        this.shown = HIDDEN;
    }

    private placeGhost(run: RaceGhostRun, elapsedMs: number): void {
        const track = run.racedOrUndefined;
        if (track === undefined) return;
        placeOnTrack(track, elapsedMs, this.ghostUnits);
        this.ghosts.stream(GHOST_ROWS, WITH_DISABLED).consume(this.placeOnTrack);
    }

    private show(visible: boolean): void {
        if (visible === this.shown) return;
        this.shown = visible;
        commandBufferOf(this.world).setEnabledState(this.ghost, visible);
    }
}
