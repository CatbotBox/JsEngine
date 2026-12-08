import {System, Unchanged} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {Vec} from "@jsengine/engine/math";
import type {ReadonlyVec} from "@jsengine/engine/math";
import {AngularVelocity, Velocity} from "@jsengine/engine/motion";
import {AfterPhysicsSystemGroup, ContactEvents} from "@jsengine/engine/physics";
import {DataAssets, dataAssetPathOf} from "@jsengine/engine/scene";
import {LocalPosition} from "@jsengine/engine/translation";
import {formatHudText, UiText} from "@jsengine/engine/ui";
import {Checkpoint, Goal, Marble, MarbleMessage} from "./components";
import {MarbleConfig, MarbleState} from "../generated/config";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";

const STOPPED = 0;
const STATE_FILE = "assets/state.asset.json";

export class MarbleFlowSystem extends System {
    private readonly marbles = this.createEntityQuery([Marble, LocalPosition, Velocity, AngularVelocity]);
    private readonly messages = this.createEntityQuery([MarbleMessage, UiText]);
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
        const resources = this.world.resources, input = resources.get(Input), state = resources.get(MarbleState);
        if (input.actionPressed(this._actions.quit)) {
            this.world.requestQuit();
            return;
        }
        if (input.actionPressed(this._actions.restart)) this.restart(state);
        else this.enterZones(state);
        this.respawnFallen(state, resources.get(MarbleConfig).fallBelowUnits);
        this.showMessage(state, resources.get(MarbleConfig));
    }

    private restart(state: MarbleState): void {
        const path = dataAssetPathOf(state);
        if (path === undefined || this.world.resources.get(DataAssets).reload(path) === undefined) {
            throw new Error(`MarbleState has no starting values to reload: load it from ${STATE_FILE} through "resources" in jsengine.project.json`);
        }
        this.placeMarbles(state.checkpointUnits);
    }

    private enterZones(state: MarbleState): void {
        const entered = this.zones.update().entered, entities = this.world.entityManager;
        for (let k = 0; k < entered.count; k++) {
            const zone: Entity = entered.otherAt(k);
            if (entities.hasComponent(zone, Goal)) state.won = true;
            const position = entities.hasComponent(zone, Checkpoint) ? entities.getComponent<LocalPosition>(zone, LocalPosition) : undefined;
            if (position !== undefined) Vec.copy(state.checkpointUnits, position.xyz);
        }
    }

    private respawnFallen(state: MarbleState, fallBelowUnits: number): void {
        let fell = false;
        this.marbles.stream({read: {position: LocalPosition}}).consume(row => {
            if (row.position.y < fallBelowUnits) fell = true;
        });
        if (!fell) return;
        state.falls++;
        this.placeMarbles(state.checkpointUnits);
    }

    private placeMarbles(at: ReadonlyVec<3>): void {
        this.marbles.stream({write: {position: LocalPosition, velocity: Velocity, spin: AngularVelocity}}).consume(row => {
            row.position.x = Vec.x(at);
            row.position.y = Vec.y(at);
            row.position.z = Vec.z(at);
            row.velocity.xUnitsPerSecond = row.velocity.yUnitsPerSecond = row.velocity.zUnitsPerSecond = STOPPED;
            row.spin.xRadiansPerSecond = row.spin.yRadiansPerSecond = row.spin.zRadiansPerSecond = STOPPED;
        });
    }

    private showMessage(state: MarbleState, config: MarbleConfig): void {
        const text = formatHudText(state.won ? config.wonText : config.playingText, {falls: state.falls});
        this.messages.stream({write: {label: UiText}}).consume(row => {
            if (row.label.text === text) return Unchanged;
            row.label.text = text;
        });
    }
}
