import {hostedJoinAddressesOf} from "@jsengine/engine/coop";
import {commandBufferOf, NetworkRoles, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {formatNetworkStats, NetworkClient, NetworkStats} from "@jsengine/engine/network";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {Parent} from "@jsengine/engine/translation";
import {formatHudText, UiText} from "@jsengine/engine/ui";
import {SwarmHud} from "./hudComponents";
import {SwarmConfig} from "../../../generated/resources";
import {isConnectedClient} from "../../session";
import {ScoreboardSystem} from "../../flow/scoreboardSystem";
import {SwarmHudSystem} from "./hud";

const NO_TEXT = "";
const FIRST_ADDRESS = 0;
const TEXT_GAP = "   ";
const NETWORK_LINE_NAME = "swarmNetwork";
const REFRESH_NOW_MS = Number.POSITIVE_INFINITY;

export class NetworkStatsHudSystem extends System {
    private _huds = this.createEntityQuery([SwarmHud]);
    private _line: Entity = NULL_ENTITY;
    private _sinceRefreshMs = REFRESH_NOW_MS;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SwarmHudSystem, ScoreboardSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(NetworkClient);
        this.requireResourceForUpdate(SwarmConfig);
    }

    onUpdate(): void {
        const entities = this.world.entityManager;
        const shown = this._line !== NULL_ENTITY && entities.exists(this._line);
        if (!isConnectedClient(this.world)) {
            if (shown) commandBufferOf(this.world).destroyEntity(this._line);
            this._line = NULL_ENTITY;
            return;
        }
        if (!shown) {
            this.showLine();
            return;
        }
        this._sinceRefreshMs += this.world.time.deltaTimeMs;
        if (this._sinceRefreshMs < this.world.resources.get(SwarmConfig).hud.statsRefreshMs) return;
        this._sinceRefreshMs = 0;
        const label = entities.getComponent<UiText>(this._line, UiText);
        if (label !== undefined) label.text = [this.hostingText(), this.statsText()].filter(text => text !== NO_TEXT).join(TEXT_GAP);
    }

    private hostingText(): string {
        const address = hostedJoinAddressesOf(this.world)[FIRST_ADDRESS];
        return address === undefined ? NO_TEXT : formatHudText(this.world.resources.get(SwarmConfig).coop.hostHudFormat, {address});
    }

    private statsText(): string {
        return this.world.resources.get(SwarmConfig).showFps ? formatNetworkStats(this.world.resources.getOrCreate(NetworkStats)) : NO_TEXT;
    }

    private showLine(): void {
        const hud = this._huds.tryGetSingleton({hud: SwarmHud})?.hud;
        if (hud === undefined || hud.footer === NULL_ENTITY) return;
        const text = new UiText();
        const stats = this.world.entityManager.getComponent<UiText>(hud.stats, UiText);
        if (stats !== undefined) {
            text.foreground = stats.foreground;
            text.background = stats.background;
        }
        this._line = commandBufferOf(this.world).createEntity(NETWORK_LINE_NAME, [new Parent(hud.footer), text]);
        this._sinceRefreshMs = REFRESH_NOW_MS;
    }
}
