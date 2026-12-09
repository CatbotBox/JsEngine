import {System} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {AudioOneShot} from "@jsengine/engine/audio";
import type {AudioClip} from "@jsengine/engine/audio";
import {Input} from "@jsengine/engine/input";
import {Vec} from "@jsengine/engine/math";
import type {ReadonlyVec} from "@jsengine/engine/math";
import {AngularVelocity, Velocity} from "@jsengine/engine/motion";
import {AfterPhysicsSystemGroup, ContactEvents} from "@jsengine/engine/physics";
import {DataAssets, dataAssetPathOf} from "@jsengine/engine/scene";
import {LocalPosition} from "@jsengine/engine/translation";
import {Checkpoint, Goal, Marble} from "./components";
import {MarbleConfig, MarbleState} from "../generated/config";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";

const STOPPED = 0;
const LEVEL_RAD = 0;
const STATE_FILE = "assets/state.asset.json";

function playSound(world: World, clip: AudioClip | undefined): void {
    if (clip !== undefined) AudioOneShot.play(world, clip);
}

function showBanner(state: MarbleState, text: string, config: MarbleConfig): void {
    state.bannerText = text;
    state.bannerRemainingMs = config.bannerMs;
}

export class MarbleFlowSystem extends System {
    private readonly marbles = this.createEntityQuery([Marble, LocalPosition, Velocity, AngularVelocity]);
    private readonly zones = new ContactEvents(this, [Marble]);
    private _actions!: ProjectInputActions;

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleState);
        this.requireAnyForUpdate(this.marbles);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const resources = this.world.resources, input = resources.get(Input), state = resources.get(MarbleState), config = resources.get(MarbleConfig);
        if (input.actionPressed(this._actions.quit)) {
            this.world.requestQuit();
            return;
        }
        if (input.actionPressed(this._actions.restart)) {
            this.restart(state);
            return;
        }
        this.enterZones(state, config);
        this.respawnFallen(state, config);
        this.advanceClocks(state);
    }

    private restart(state: MarbleState): void {
        const path = dataAssetPathOf(state);
        if (path === undefined || this.world.resources.get(DataAssets).reload(path) === undefined) {
            throw new Error(`MarbleState has no starting values to reload: load it from ${STATE_FILE} through "resources" in jsengine.project.json`);
        }
        this.placeMarbles(state.checkpointUnits);
    }

    private enterZones(state: MarbleState, config: MarbleConfig): void {
        const entered = this.zones.update().entered, entities = this.world.entityManager;
        for (let k = 0; k < entered.count; k++) {
            const zone: Entity = entered.otherAt(k);
            if (entities.hasComponent(zone, Goal) && !state.won) {
                state.won = true;
                playSound(this.world, config.sounds.goal);
            }
            if (state.won || !entities.hasComponent(zone, Checkpoint)) continue;
            const position = entities.getComponent<LocalPosition>(zone, LocalPosition)!.xyz;
            if (Vec.equals(state.checkpointUnits, position)) continue;
            Vec.copy(state.checkpointUnits, position);
            showBanner(state, config.checkpointText, config);
            playSound(this.world, config.sounds.checkpoint);
        }
    }

    private respawnFallen(state: MarbleState, config: MarbleConfig): void {
        let fell = false;
        this.marbles.stream({read: {position: LocalPosition}}).consume(row => {
            if (row.position.y < config.fallBelowUnits) fell = true;
        });
        if (!fell) return;
        state.falls++;
        showBanner(state, config.fallText, config);
        playSound(this.world, config.sounds.fall);
        this.placeMarbles(state.checkpointUnits);
    }

    private advanceClocks(state: MarbleState): void {
        const deltaMs = this.world.time.deltaTimeMs;
        state.bannerRemainingMs = Math.max(STOPPED, state.bannerRemainingMs - deltaMs);
        const tilting = state.tiltForwardRad !== LEVEL_RAD || state.tiltRightRad !== LEVEL_RAD;
        if (!state.won && (state.elapsedMs > STOPPED || tilting)) state.elapsedMs += deltaMs;
    }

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
