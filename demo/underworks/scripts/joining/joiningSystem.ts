import {BeforeTranslationSystemGroup, commandBufferOf, ENTITIES_INCLUDING_DISABLED, NetworkRoles, System} from "@jsengine/engine/core";
import {NetworkClient, NetworkClientState, NetworkCloseReason} from "@jsengine/engine/network";
import {UiText} from "@jsengine/engine/ui";
import {UnderworksConfig} from "../../generated/resources";
import type {JoiningConfig} from "../../generated/resources";
import {JoiningNote} from "./joiningComponents";

const NOT_WAITING_MS = 0;
const NOTE_ROWS = {write: {note: UiText}};

export class JoiningSystem extends System {
    private readonly _notes = this.createEntityQuery([JoiningNote, UiText]);
    private _waitedMs = NOT_WAITING_MS;
    private _trouble: string | undefined;

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(NetworkClient);
        this.requireResourceForUpdate(UnderworksConfig);
    }

    public onUpdate(): void {
        const client = this.world.resources.get(NetworkClient), {joining} = this.world.resources.get(UnderworksConfig), url = client.latestUrlOrNone;
        if (url === undefined) return;
        if (client.state === NetworkClientState.Connected) {
            this._trouble = undefined;
            this._waitedMs = NOT_WAITING_MS;
        }
        if (client.state === NetworkClientState.Disconnected) this.tryAgain(client, url, joining);
        this.show(client.state === NetworkClientState.Connected ? "" : this._trouble ?? joining.connecting);
    }

    private tryAgain(client: NetworkClient, url: string, joining: JoiningConfig): void {
        if (client.rejectReason !== undefined) {
            this._trouble = joining.outdated;
            return;
        }
        this._trouble = client.closeReason === NetworkCloseReason.Refused ? joining.refused : joining.lost;
        this._waitedMs += this.world.loopTiming.tickDeltaMs;
        if (this._waitedMs < joining.retryMs) return;
        this._waitedMs = NOT_WAITING_MS;
        client.connect(url);
    }

    private show(text: string): void {
        this._notes.stream(NOTE_ROWS, ENTITIES_INCLUDING_DISABLED).consume(({entity, note}) => {
            if (note.text !== text) note.text = text;
            if (this.entityManager.isEnabled(entity) !== (text !== "")) commandBufferOf(this.world).setEnabledState(entity, text !== "");
        });
    }
}
