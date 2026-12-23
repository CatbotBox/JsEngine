import {commandBufferOf, NetworkRoles, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {lastInputDeviceOf} from "@jsengine/engine/input";
import type {InputDevice} from "@jsengine/engine/input";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {GhostOwner, localGhostOwnerOf, NO_GHOST_OWNER} from "@jsengine/engine/network";
import {LocalPosition} from "@jsengine/engine/translation";
import {formatHudLines, UiText} from "@jsengine/engine/ui";
import {Enemy} from "../../enemies/enemyComponents";
import {FIRST_SHIP_MODEL, Ship} from "../../player/shipComponents";
import {SwarmHud} from "./hudComponents";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../../generated/config";
import type {ControlHints, TipConfig, TipsConfig} from "../../../generated/config";
import {isPlayPhase} from "../../session";
import {markTipsSeen, swarmProgressOf} from "../../progress/progress";
import {SwarmProgressSystem} from "../../progress/progressSystem";
import {shipLoadoutOf} from "../../augments/shipLoadouts";
import {hintValuesFor} from "../../input/controlHints";
import {controlHintsOf} from "../../input/controls/reboundHints";

const SwarmTip = {
    Move: "move",
    Bomb: "bomb",
    Augment: "augment",
} as const;

type SwarmTip = typeof SwarmTip[keyof typeof SwarmTip];

const NO_TIME_LEFT_MS = 0;
const NO_BOMBS = 0;
const LINE_SEPARATOR = "\n";
const SHOWN = true;
const HIDDEN = false;
const HUD_ROW = {hud: SwarmHud};
const POSITION_STRIDE = LocalPosition.f32Width;
const POSITION_X = 0;
const POSITION_Y = 1;
const SHIP_ROWS = {read: {ship: Ship, position: LocalPosition}, optional: {owner: GhostOwner}};
const ENEMY_ROWS = {read: {enemy: Enemy, position: LocalPosition}};

function tipConfigOf(tips: TipsConfig, tip: SwarmTip): TipConfig {
    switch (tip) {
        case SwarmTip.Move:
            return tips.move;
        case SwarmTip.Bomb:
            return tips.bomb;
        case SwarmTip.Augment:
            return tips.augment;
    }
}

export class SwarmTipsSystem extends System {
    private _huds = this.createEntityQuery([SwarmHud]);
    private _ships = this.createEntityQuery([Ship, LocalPosition]);
    private _enemies = this.createEntityQuery([Enemy, LocalPosition]);
    private readonly _shownThisRun = new Set<SwarmTip>();
    private _tip: Entity = NULL_ENTITY;
    private _tipText: Entity = NULL_ENTITY;
    private _current: SwarmTip | undefined;
    private _remainingMs = NO_TIME_LEFT_MS;
    private _shownDevice: InputDevice | undefined;
    private _shownHints: ControlHints | undefined;
    private _sawPlay = false;
    private _localOwner = NO_GHOST_OWNER;
    private _shipX = 0;
    private _shipY = 0;
    private _shipModel = FIRST_SHIP_MODEL;
    private _nearbyEnemies = 0;
    private _nearbyRadiusSquared = 0;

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
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
    }

    onUpdate(): void {
        const hud = this._huds.tryGetSingleton(HUD_ROW)?.hud, tip = hud?.tip ?? NULL_ENTITY;
        if (tip !== this._tip) {
            this._tip = tip;
            this._tipText = hud?.tipText ?? NULL_ENTITY;
            this._current = undefined;
        }
        const state = this.world.resources.get(SwarmState), playing = isPlayPhase(state.phase);
        if (playing) this._sawPlay = true;
        else if (this._sawPlay) {
            this._sawPlay = false;
            this._shownThisRun.clear();
            markTipsSeen(this.world);
        }
        if (!playing || swarmProgressOf(this.world).seenTips || this._tip === NULL_ENTITY) {
            this.hide();
            return;
        }
        const tips = this.world.resources.get(SwarmConfig).hud.tips;
        const next = this.dueTip(state, tips);
        if (next !== undefined) this.show(next, tips);
        if (this._current === undefined) return;
        this._remainingMs -= this.world.time.deltaTimeMs;
        if (this._remainingMs <= NO_TIME_LEFT_MS) {
            this.hide();
            return;
        }
        if (lastInputDeviceOf(this.world) !== this._shownDevice || controlHintsOf(this.world) !== this._shownHints) this.write(this._current, tips);
    }

    private dueTip(state: SwarmState, tips: TipsConfig): SwarmTip | undefined {
        if (state.phase === SwarmPhase.Choosing) return this._shownThisRun.has(SwarmTip.Augment) ? undefined : SwarmTip.Augment;
        if (!this._shownThisRun.has(SwarmTip.Move)) return SwarmTip.Move;
        if (this._shownThisRun.has(SwarmTip.Bomb) || state.bombs <= NO_BOMBS) return undefined;
        return this.enemiesNearLocalShip() >= tips.bombNearbyEnemies ? SwarmTip.Bomb : undefined;
    }

    private enemiesNearLocalShip(): number {
        this._localOwner = localGhostOwnerOf(this.world);
        this._shipModel = FIRST_SHIP_MODEL;
        this._ships.stream(SHIP_ROWS).consume(({ship, position, owner}) => {
            if ((owner?.connectionId ?? NO_GHOST_OWNER) !== this._localOwner) return;
            this._shipX = position.x;
            this._shipY = position.y;
            this._shipModel = ship.model;
        });
        const radius = shipLoadoutOf(this.world, this._shipModel).bombRadiusUnits;
        this._nearbyRadiusSquared = radius * radius;
        this._nearbyEnemies = 0;
        this._enemies.stream(ENEMY_ROWS).consumeSpans(({start, end, cols}) => {
            const positions = cols.position!;
            for (let i = start; i < end; i++) {
                const p = i * POSITION_STRIDE, dx = positions[p + POSITION_X] - this._shipX, dy = positions[p + POSITION_Y] - this._shipY;
                if (dx * dx + dy * dy <= this._nearbyRadiusSquared) this._nearbyEnemies++;
            }
        });
        return this._nearbyEnemies;
    }

    private show(tip: SwarmTip, tips: TipsConfig): void {
        this._shownThisRun.add(tip);
        this._current = tip;
        this._remainingMs = tipConfigOf(tips, tip).shownMs;
        this.write(tip, tips);
        commandBufferOf(this.world).setEnabledState(this._tip, SHOWN);
    }

    private write(tip: SwarmTip, tips: TipsConfig): void {
        const text = this.world.entityManager.getComponent<UiText>(this._tipText, UiText);
        this._shownDevice = lastInputDeviceOf(this.world);
        this._shownHints = controlHintsOf(this.world);
        if (text === undefined) return;
        const hints = hintValuesFor(this._shownHints, this._shownDevice);
        text.text = formatHudLines(tipConfigOf(tips, tip).lines, hints).join(LINE_SEPARATOR);
        text.foreground = tips.color;
    }

    private hide(): void {
        if (this._current === undefined) return;
        this._current = undefined;
        if (this._tip !== NULL_ENTITY) commandBufferOf(this.world).setEnabledState(this._tip, HIDDEN);
    }
}
