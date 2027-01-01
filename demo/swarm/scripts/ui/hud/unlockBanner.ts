import {commandBufferOf, NetworkRoles, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {formatHudText, showUiNode, writeUiText} from "@jsengine/engine/ui";
import {SwarmHud} from "./hudComponents";
import {paintLabel} from "./hudLabels";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../../generated/resources";
import type {UnlockBannerConfig} from "../../../generated/resources";
import {swarmProgressOf, UnlockedOption} from "../../progress/progress";
import type {UnlockNotice} from "../../progress/progress";
import {SwarmProgressSystem} from "../../progress/progressSystem";
import {playUnlockSound} from "../../audio/cueSounds";

const NO_TIME_LEFT_MS = 0;
const SHOWN = true;
const HIDDEN = false;

function noticeTitle(config: UnlockBannerConfig, notice: UnlockNotice): string {
    if (notice.option === UnlockedOption.Medal) return config.medalFormat;
    return formatHudText(config.format, {kind: notice.option === UnlockedOption.Ship ? config.shipKind : config.difficultyKind});
}

export class SwarmUnlockBannerSystem extends System {
    private _huds = this.createEntityQuery([SwarmHud]);
    private _banner: Entity = NULL_ENTITY;
    private _remainingMs = NO_TIME_LEFT_MS;
    private _heldWhileChoosing = false;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SwarmProgressSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmConfig);
    }

    onUpdate(): void {
        const hud = this._huds.tryGetSingleton({hud: SwarmHud})?.hud, banner = hud?.unlockBanner ?? NULL_ENTITY;
        if (banner !== this._banner) {
            this._banner = banner;
            this._remainingMs = NO_TIME_LEFT_MS;
            showUiNode(this.world, banner, HIDDEN);
        }
        const notices = swarmProgressOf(this.world).notices;
        if (this._banner === NULL_ENTITY) {
            notices.length = 0;
            return;
        }
        const choosing = this.world.resources.tryGet(SwarmState)?.phase === SwarmPhase.Choosing;
        if (choosing !== this._heldWhileChoosing) {
            this._heldWhileChoosing = choosing;
            if (this._remainingMs > NO_TIME_LEFT_MS) this.show(choosing ? HIDDEN : SHOWN);
        }
        if (choosing) return;
        if (this._remainingMs > NO_TIME_LEFT_MS) {
            this._remainingMs -= this.world.time.deltaTimeMs;
            if (this._remainingMs > NO_TIME_LEFT_MS) return;
            this.show(HIDDEN);
        }
        const notice = notices.shift();
        if (notice === undefined || hud === undefined) return;
        const config = this.world.resources.get(SwarmConfig).hud.unlockBanner;
        paintLabel(this.world, hud.unlockTitle, config.color);
        writeUiText(this.world, hud.unlockTitle, noticeTitle(config, notice));
        writeUiText(this.world, hud.unlockName, notice.name);
        this._remainingMs = config.shownMs;
        this.show(SHOWN);
        playUnlockSound(this.world);
    }

    private show(shown: boolean): void {
        commandBufferOf(this.world).setEnabledState(this._banner, shown);
    }
}
