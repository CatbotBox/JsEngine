import {System} from "@jsengine/engine/core";
import type {Entity, SystemCtor, World} from "@jsengine/engine/core";
import {AudioOneShot} from "@jsengine/engine/audio";
import type {AudioClip} from "@jsengine/engine/audio";
import {Input} from "@jsengine/engine/input";
import {MS_PER_SECOND, Vec} from "@jsengine/engine/math";
import type {ReadonlyVec} from "@jsengine/engine/math";
import {AngularVelocity, Velocity} from "@jsengine/engine/motion";
import {AfterPhysicsSystemGroup, ContactEvents} from "@jsengine/engine/physics";
import {reloadDataAsset, SceneLoader, worldSceneLoading} from "@jsengine/engine/scene";
import {LocalPosition} from "@jsengine/engine/translation";
import {EFFECT_OPTIONS} from "./audioBuses";
import {Checkpoint, Goal, Marble, StartPad} from "./components";
import {levelIndexOfScene} from "./levels";
import {finishMarathonLevel, marathonRunning, restartMarathon} from "./marathon";
import {recordLevelResult} from "./progress";
import {showCheckpointSplit, showFinishSplit} from "./ghostSplits";
import {rumbleOnFall} from "./rumble";
import {burstSparkles} from "./effectsLevel";
import type {BurstOrigin} from "./effectsLevel";
import {loadMarbleLevel} from "./sceneFlow";
import {BannerTone, MarbleConfig, MarblePhase, MarbleState} from "../generated/config";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";
import {JumpLandingMarkSystem} from "./jumpLandingMark";
import {MarbleAudioSystem} from "./marbleAudio";

const STOPPED = 0;
const LEVEL_RAD = 0;
const UNNAMED_CHECKPOINT = "";
const POSITION_ROWS = {read: {position: LocalPosition}};
const BRAKE_ROWS = {write: {velocity: Velocity, spin: AngularVelocity}};

function playSound(world: World, clip: AudioClip | undefined): void {
    if (clip !== undefined) AudioOneShot.play(world, clip, EFFECT_OPTIONS);
}

function showBanner(state: MarbleState, text: string, config: MarbleConfig): void {
    state.bannerText = text;
    state.bannerTone = BannerTone.Plain;
    state.bannerRemainingMs = config.bannerMs;
}

export class MarbleFlowSystem extends System {
    private readonly marbles = this.createEntityQuery([Marble, LocalPosition, Velocity, AngularVelocity]);
    private readonly startPads = this.createEntityQuery([StartPad, LocalPosition]);
    private readonly zones = new ContactEvents(this, [Marble]);
    private readonly startUnits = Vec.alloc3();
    private readonly burstOrigin = {xUnits: STOPPED, yUnits: STOPPED, zUnits: STOPPED};
    private _actions!: ProjectInputActions;
    private _foundStart = false;
    private _fell = false;
    private _fallBelowUnits = STOPPED;
    private _kept = STOPPED;

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [MarbleAudioSystem, JumpLandingMarkSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleState);
        this.requireAnyForUpdate(this.marbles);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const resources = this.world.resources, input = resources.get(Input), state = resources.get(MarbleState), config = resources.get(MarbleConfig);
        switch (state.phase) {
            case MarblePhase.Loading:
            case MarblePhase.Starting:
                if (!worldSceneLoading(this.world)) this.startLevel(state, config);
                return;
            case MarblePhase.Won:
                this.brakeMarbles(config.goalCelebration.marbleBrakePerSecond);
                this.advanceClocks(state);
                return;
            case MarblePhase.Playing:
                if (state.paused) return;
                if (input.actionPressed(this._actions.restart)) {
                    this.restart(state);
                    return;
                }
                this.enterZones(state, config);
                this.respawnFallen(state, config);
                this.advanceClocks(state);
        }
    }

    private restart(state: MarbleState): void {
        if (marathonRunning(this.world)) restartMarathon(this.world);
        else loadMarbleLevel(this.world, state.levelIndex);
    }

    private startLevel(state: MarbleState, config: MarbleConfig): void {
        const levelIndex = levelIndexOfScene(config, this.world.resources.get(SceneLoader).active()?.path, state.levelIndex);
        reloadDataAsset(this.world, state);
        state.levelIndex = levelIndex;
        this.zones.update();
        Vec.copy(state.checkpointUnits, this.levelStart());
        this.placeMarbles(state.checkpointUnits);
        state.phase = MarblePhase.Playing;
    }

    private levelStart(): ReadonlyVec<3> {
        this._foundStart = false;
        this.startPads.stream({read: {position: LocalPosition}}).consume(row => {
            Vec.copy(this.startUnits, row.position.xyz);
            this._foundStart = true;
        });
        if (this._foundStart) return this.startUnits;
        this.marbles.stream({read: {position: LocalPosition}}).consume(row => {
            Vec.copy(this.startUnits, row.position.xyz);
        });
        return this.startUnits;
    }

    private enterZones(state: MarbleState, config: MarbleConfig): void {
        const entered = this.zones.update().entered, entities = this.world.entityManager;
        for (let k = 0; k < entered.count; k++) {
            const zone: Entity = entered.otherAt(k);
            if (entities.hasComponent(zone, Goal) && state.phase === MarblePhase.Playing) {
                state.phase = MarblePhase.Won;
                state.celebrationRemainingMs = config.goalCelebration.resultsDelayMs;
                recordLevelResult(this.world, config, state);
                finishMarathonLevel(this.world, config, state);
                showFinishSplit(this.world, state, config);
                playSound(this.world, config.sounds.goal);
                burstSparkles(this.world, config.goalCelebration.burst, this.originOf(zone));
            }
            if (state.phase !== MarblePhase.Playing || !entities.hasComponent(zone, Checkpoint)) continue;
            const position = entities.getComponent<LocalPosition>(zone, LocalPosition)!.xyz;
            if (Vec.equals(state.checkpointUnits, position)) continue;
            Vec.copy(state.checkpointUnits, position);
            showBanner(state, config.checkpointText, config);
            showCheckpointSplit(this.world, state, config, entities.nameOf(zone) ?? UNNAMED_CHECKPOINT);
            playSound(this.world, config.sounds.checkpoint);
            state.padFlashRemainingMs = config.checkpointFlash.flashMs;
            burstSparkles(this.world, config.checkpointFlash.burst, this.originOf(zone));
        }
    }

    private respawnFallen(state: MarbleState, config: MarbleConfig): void {
        if (state.phase !== MarblePhase.Playing) return;
        this._fell = false;
        this._fallBelowUnits = config.fallBelowUnits;
        this.marbles.stream(POSITION_ROWS).consume(this.checkFall);
        if (!this._fell) return;
        state.falls++;
        showBanner(state, config.fallText, config);
        playSound(this.world, config.sounds.fall);
        rumbleOnFall(this.world);
        this.placeMarbles(state.checkpointUnits);
        state.dropInRemainingMs = config.respawnDrop.dropMs;
    }

    private readonly checkFall = ({position}: {position: Readonly<Pick<LocalPosition, "y">>}): void => {
        if (position.y < this._fallBelowUnits) this._fell = true;
    };

    private advanceClocks(state: MarbleState): void {
        const deltaMs = this.world.time.deltaTimeMs;
        state.bannerRemainingMs = Math.max(STOPPED, state.bannerRemainingMs - deltaMs);
        state.padFlashRemainingMs = Math.max(STOPPED, state.padFlashRemainingMs - deltaMs);
        if (state.phase === MarblePhase.Won) state.celebrationRemainingMs = Math.max(STOPPED, state.celebrationRemainingMs - deltaMs);
        const tilting = state.tiltForwardRad !== LEVEL_RAD || state.tiltRightRad !== LEVEL_RAD;
        if (state.phase === MarblePhase.Playing && (state.elapsedMs > STOPPED || tilting)) state.elapsedMs += deltaMs;
    }

    private originOf(zone: Entity): BurstOrigin {
        const position = this.world.entityManager.getComponent<LocalPosition>(zone, LocalPosition);
        this.burstOrigin.xUnits = position?.x ?? STOPPED;
        this.burstOrigin.yUnits = position?.y ?? STOPPED;
        this.burstOrigin.zUnits = position?.z ?? STOPPED;
        return this.burstOrigin;
    }

    private brakeMarbles(brakePerSecond: number): void {
        this._kept = Math.exp(-brakePerSecond * this.world.time.deltaTimeMs / MS_PER_SECOND);
        this.marbles.stream(BRAKE_ROWS).consume(this.brake);
    }

    private readonly brake = ({velocity, spin}: {velocity: Velocity; spin: AngularVelocity}): void => {
        const kept = this._kept;
        velocity.xUnitsPerSecond *= kept;
        velocity.zUnitsPerSecond *= kept;
        spin.xRadiansPerSecond *= kept;
        spin.yRadiansPerSecond *= kept;
        spin.zRadiansPerSecond *= kept;
    };

    private placeMarbles(at: ReadonlyVec<3>): void {
        this.marbles.stream({write: {position: LocalPosition, velocity: Velocity, spin: AngularVelocity, marble: Marble}}).consume(row => {
            row.position.x = Vec.x(at);
            row.position.y = Vec.y(at);
            row.position.z = Vec.z(at);
            row.velocity.xUnitsPerSecond = row.velocity.yUnitsPerSecond = row.velocity.zUnitsPerSecond = STOPPED;
            row.spin.xRadiansPerSecond = row.spin.yRadiansPerSecond = row.spin.zRadiansPerSecond = STOPPED;
            row.marble.previousSpeedUnitsPerSecond = STOPPED;
        });
    }
}
