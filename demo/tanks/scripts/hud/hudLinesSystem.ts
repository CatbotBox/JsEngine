import {hostedJoinAddressesOf, isHostingCoop} from "@jsengine/engine/coop";
import {BeforeTranslationSystemGroup, INCLUDING_DISABLED, NetworkRoles, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {ShownHintValues} from "@jsengine/engine/input";
import {GhostOwner, localGhostOwnerOf, PredictionTick} from "@jsengine/engine/network";
import {MS_PER_SECOND} from "@jsengine/engine/math";
import {TextColor} from "@jsengine/engine/rendering";
import {formatHudText} from "@jsengine/engine/ui";
import type {HudValues} from "@jsengine/engine/ui";
import {TanksConfig} from "../../generated/resources";
import type {TanksHudConfig} from "../../generated/resources";
import {PlateStyle} from "../art/plateArt";
import {ALIVE, isAlive, NO_PLAYER, NO_POWER_UP, POWER_UP_OVER, Tank} from "../components";
import {powerUpKindAt} from "../powerUps/powerUps";
import {playerTintOf} from "../look/playerTints";
import {isConnectedClient, isConnectingClient, isCoop, isVersus} from "../session";
import {currentArenaIndexOf, currentArenaOf} from "../campaign";
import {VersusStanding} from "../versus/versusComponents";
import {TanksHud} from "./hudComponents";
import {HudSystem} from "./hudSystem";
import {showUiText, plateUiBox, TextMemo} from "./uiTexts";

const NO_TEXT = "";
const FIRST_ADDRESS = 0;
const NO_BORDER = "none";
const NO_COUNTDOWN = 0;
const OFFLINE_KEY = -1;
const CONNECTING_KEY = -2;
const NO_ARENA = -1;
const STATUS_KIND_STRIDE = 100;
const POWER_UP_KIND_STRIDE = 1000;

const OnlineStatus = {
    Joining: 1,
    Versus: 2,
    Coop: 3,
    Hosting: 4,
} as const;

type OnlineStatus = typeof OnlineStatus[keyof typeof OnlineStatus];
const OWN_ROWS = {read: {tank: Tank, owner: GhostOwner}};
const STANDING_ROWS = {read: {standing: VersusStanding}};

export class HudLinesSystem extends System {
    private _huds = this.createEntityQuery([TanksHud]);
    private _tanks = this.createEntityQuery([Tank, GhostOwner]);
    private _standings = this.createEntityQuery([VersusStanding]);
    private readonly _status = new TextMemo();
    private readonly _respawn = new TextMemo();
    private readonly _powerUp = new TextMemo();
    private readonly _hints = new ShownHintValues();
    private _controlsHints: HudValues | undefined;
    private _controlsText = NO_TEXT;
    private _ownPlayer = NO_PLAYER;
    private _knownPlayer = NO_PLAYER;
    private _ownRespawnTick = ALIVE;
    private _ownPowerUp = NO_POWER_UP;
    private _ownPowerUpUntilTick = POWER_UP_OVER;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [HudSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksConfig);
        this.requireAnyForUpdate(this._huds);
    }

    onUpdate(): void {
        const hud = this._huds.tryGetSingleton({hud: TanksHud}, INCLUDING_DISABLED)?.hud;
        if (hud === undefined) return;
        const config = this.world.resources.get(TanksConfig), look = config.hud, localOwner = localGhostOwnerOf(this.world);
        this._ownPlayer = NO_PLAYER;
        this._ownRespawnTick = ALIVE;
        this._ownPowerUpUntilTick = POWER_UP_OVER;
        this._tanks.stream(OWN_ROWS).consume(({tank, owner}) => {
            if (owner.connectionId !== localOwner || tank.playerNumber === NO_PLAYER) return;
            this._ownPlayer = tank.playerNumber;
            this._ownRespawnTick = tank.respawnTick;
            this._ownPowerUp = tank.powerUp;
            this._ownPowerUpUntilTick = isAlive(tank) ? tank.powerUpUntilTick : POWER_UP_OVER;
        });
        if (this._ownPlayer !== NO_PLAYER) this._knownPlayer = this._ownPlayer;
        else if (!isConnectedClient(this.world)) this._knownPlayer = NO_PLAYER;
        else if (isVersus(this.world)) this.knowVersusSlotOf(localOwner);
        const ownTint = playerTintOf(config, this._ownPlayer), powerUp = this.powerUpText(config);
        if (powerUp === NO_TEXT) showUiText(this.world, hud.controls, this.controlsText(look), look.dimTextRgb);
        else showUiText(this.world, hud.controls, powerUp, powerUpKindAt(config, this._ownPowerUp).tint);
        showUiText(this.world, hud.status, this.statusText(look), this._knownPlayer === NO_PLAYER ? look.dimTextRgb : playerTintOf(config, this._knownPlayer));
        const respawn = this.respawnText(look);
        showUiText(this.world, hud.respawn, respawn, ownTint);
        plateUiBox(this.world, hud.respawn, PlateStyle.Badge, respawn === NO_TEXT ? TextColor.DEFAULT : TextColor.packedRgb(look.panelRgb), NO_BORDER, TextColor.DEFAULT);
    }

    private knowVersusSlotOf(localOwner: number): void {
        this._standings.stream(STANDING_ROWS).consume(({standing}) => {
            if (!standing.bot && standing.ownerId === localOwner) this._knownPlayer = standing.slot;
        });
    }

    private powerUpText(config: TanksConfig): string {
        const ticksLeft = this._ownPowerUpUntilTick - this.world.resources.getOrCreate(PredictionTick).tick;
        if (ticksLeft <= NO_COUNTDOWN) return NO_TEXT;
        const powerUps = config.powerUps, kind = powerUpKindAt(config, this._ownPowerUp), msLeft = ticksLeft * this.world.loopTiming.tickDeltaMs;
        const seconds = Math.ceil(msLeft / MS_PER_SECOND), cells = powerUps.hudBarCells;
        const filled = Math.max(NO_COUNTDOWN, Math.min(cells, Math.ceil(cells * msLeft / kind.durationMs))), memo = this._powerUp;
        const key = this._ownPowerUp * POWER_UP_KIND_STRIDE + seconds;
        if (!memo.isStale(key, filled)) return memo.text;
        const bar = powerUps.hudBarFull.repeat(filled) + powerUps.hudBarEmpty.repeat(cells - filled);
        return memo.remember(key, formatHudText(powerUps.hudFormat, {name: kind.name, bar, seconds}), filled);
    }

    private controlsText(look: TanksHudConfig): string {
        if (!look.showControls) return NO_TEXT;
        const hints = this._hints.of(this.world, this.world.resources.get(TanksConfig).hud.hints);
        if (hints !== this._controlsHints) this._controlsText = formatHudText(look.controlsFormat, hints);
        this._controlsHints = hints;
        return this._controlsText;
    }

    private statusText(look: TanksHudConfig): string {
        const connecting = isConnectingClient(this.world), online = isConnectedClient(this.world), status = this.onlineStatus();
        const key = connecting ? CONNECTING_KEY : online ? status * STATUS_KIND_STRIDE + this._knownPlayer : OFFLINE_KEY, memo = this._status;
        const arena = connecting || online ? NO_ARENA : currentArenaIndexOf(this.world);
        if (!memo.isStale(key, arena)) return memo.text;
        if (connecting) return memo.remember(key, look.connectingStatus, arena);
        if (!online) return memo.remember(key, formatHudText(look.soloStatusFormat, {arena: currentArenaOf(this.world).name}), arena);
        return memo.remember(key, this.onlineStatusText(look, status));
    }

    private onlineStatus(): OnlineStatus {
        if (isHostingCoop(this.world)) return OnlineStatus.Hosting;
        if (isCoop(this.world)) return OnlineStatus.Coop;
        return isVersus(this.world) ? OnlineStatus.Versus : OnlineStatus.Joining;
    }

    private onlineStatusText(look: TanksHudConfig, status: OnlineStatus): string {
        const coop = this.world.resources.get(TanksConfig).coop;
        if (this._knownPlayer === NO_PLAYER) return status === OnlineStatus.Versus ? look.spectatorStatus : coop.hud.joiningStatus;
        const player = this._knownPlayer;
        switch (status) {
            case OnlineStatus.Hosting:
                return formatHudText(coop.hud.hostStatusFormat, {player, address: hostedJoinAddressesOf(this.world)[FIRST_ADDRESS] ?? NO_TEXT});
            case OnlineStatus.Coop:
                return formatHudText(coop.hud.statusFormat, {player});
            default:
                return formatHudText(look.playerStatus, {player});
        }
    }

    private respawnText(look: TanksHudConfig): string {
        const ticksLeft = this._ownRespawnTick === ALIVE ? NO_COUNTDOWN : this._ownRespawnTick - this.world.resources.getOrCreate(PredictionTick).tick;
        const seconds = Math.max(NO_COUNTDOWN, Math.ceil(ticksLeft * this.world.loopTiming.tickDeltaMs / MS_PER_SECOND)), memo = this._respawn;
        if (!memo.isStale(seconds)) return memo.text;
        return memo.remember(seconds, seconds === NO_COUNTDOWN ? NO_TEXT : formatHudText(look.respawnFormat, {seconds}));
    }
}
