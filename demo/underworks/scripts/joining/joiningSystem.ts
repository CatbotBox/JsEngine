import {BeforeTranslationSystemGroup, commandBufferOf, ENTITIES_INCLUDING_DISABLED, NetworkRoles, System} from "@jsengine/engine/core";
import {WorldJoining, WorldJoinState} from "@jsengine/engine/lastingWorlds";
import {MS_PER_SECOND} from "@jsengine/engine/math";
import {NetworkClient} from "@jsengine/engine/network";
import {UiText} from "@jsengine/engine/ui";
import {UnderworksConfig} from "../../generated/resources";
import type {JoiningConfig} from "../../generated/resources";
import {LandTiles} from "../land/landTiles";
import {JoiningNote} from "./joiningComponents";

const NO_NOTE = "";
const SECONDS_MARK = "{seconds}";
const NOTE_ROWS = {write: {note: UiText}};

export class JoiningSystem extends System {
    private readonly _notes = this.createEntityQuery([JoiningNote, UiText]);

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(WorldJoining);
        this.requireResourceForUpdate(UnderworksConfig);
    }

    public onUpdate(): void {
        const {resources} = this.world;
        this.show(this.noteFor(resources.get(WorldJoining).state, resources.get(UnderworksConfig).joining));
    }

    private noteFor(state: WorldJoinState, joining: JoiningConfig): string {
        switch (state) {
            case WorldJoinState.PlayingAlone:
                return this.world.resources.getOrCreate(LandTiles).isMissing(this.world) ? joining.nowhere : NO_NOTE;
            case WorldJoinState.Joining:
                return joining.connecting;
            case WorldJoinState.Joined:
                return this.restartNote(joining);
            case WorldJoinState.Lost:
                return joining.lost;
            case WorldJoinState.Full:
                return joining.full;
            case WorldJoinState.Outdated:
                return joining.outdated;
            case WorldJoinState.Refused:
                return this.world.resources.tryGet(NetworkClient)?.closeDetail ?? joining.lost;
        }
    }

    private restartNote(joining: JoiningConfig): string {
        const restartInMs = this.world.resources.tryGet(NetworkClient)?.restartInMsOrNone;
        return restartInMs === undefined ? NO_NOTE : joining.restarting.replace(SECONDS_MARK, String(Math.ceil(restartInMs / MS_PER_SECOND)));
    }

    private show(text: string): void {
        this._notes.stream(NOTE_ROWS, ENTITIES_INCLUDING_DISABLED).consume(({entity, note}) => {
            if (note.text !== text) note.text = text;
            if (this.entityManager.isEnabled(entity) !== (text !== NO_NOTE)) commandBufferOf(this.world).setEnabledState(entity, text !== NO_NOTE);
        });
    }
}
