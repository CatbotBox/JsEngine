import {commandBufferOf, NetworkRoles, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {formatHudText, UiText} from "@jsengine/engine/ui";
import {SwarmHud} from "./hudComponents";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../../generated/config";
import type {UnlockBannerConfig} from "../../../generated/config";
import {swarmProgressOf, UnlockedOption} from "../../progress/progress";
import type {UnlockNotice} from "../../progress/progress";
import {SwarmProgressSystem} from "../../progress/progressSystem";
import {playUnlockSound} from "../../audio/cueSounds";

const NO_TIME_LEFT_MS = 0;
const SHOWN = true;
const HIDDEN = false;

function noticeText(config: UnlockBannerConfig, notice: UnlockNotice): string {
    if (notice.option === UnlockedOption.Medal) return formatHudText(config.medalFormat, {name: notice.name});
    const kind = notice.option === UnlockedOption.Ship ? config.shipKind : config.difficultyKind;
    return formatHudText(config.format, {kind, name: notice.name});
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
        const banner = this._huds.tryGetSingleton({hud: SwarmHud})?.hud.unlockBanner ?? NULL_ENTITY;
        if (banner !== this._banner) {
            this._banner = banner;
            this._remainingMs = NO_TIME_LEFT_MS;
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
        if (notice === undefined) return;
        const config = this.world.resources.get(SwarmConfig).hud.unlockBanner;
        const text = this.world.entityManager.getComponent<UiText>(this._banner, UiText);
        if (text !== undefined) {
            text.text = noticeText(config, notice);
            text.foreground = config.color;
        }
        this._remainingMs = config.shownMs;
        this.show(SHOWN);
        playUnlockSound(this.world);
    }

    private show(shown: boolean): void {
        commandBufferOf(this.world).setEnabledState(this._banner, shown);
    }
}
