import {commandBufferOf, NetworkRoles, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {hintValuesFor, lastInputDeviceOf} from "@jsengine/engine/input";
import type {InputDevice} from "@jsengine/engine/input";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {GhostOwner, localGhostOwnerOf, NO_GHOST_OWNER} from "@jsengine/engine/network";
import {LocalPosition} from "@jsengine/engine/translation";
import {formatHudLines, showUiNode, UiText} from "@jsengine/engine/ui";
import {Enemy} from "../../enemies/enemyComponents";
import {FIRST_SHIP_MODEL, Ship} from "../../player/shipComponents";
import {SwarmHud} from "./hudComponents";
import {SwarmTip, tipDisplayOf} from "./tipDisplay";
import type {SwarmTipDisplay} from "./tipDisplay";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../../generated/resources";
import type {ControlHints, TipConfig, TipsConfig} from "../../../generated/resources";
import {isPlayPhase} from "../../session";
import {isTipUnseen, markTipsSeen, swarmProgressOf} from "../../progress/progress";
import {SwarmProgressSystem} from "../../progress/progressSystem";
import {shipLoadoutOf} from "../../augments/shipLoadouts";
import {controlHintsOf} from "../../input/controls/reboundHints";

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
    private _tip: Entity = NULL_ENTITY;
    private _tipText: Entity = NULL_ENTITY;
    private _display!: SwarmTipDisplay;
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
        this._display = tipDisplayOf(this.world);
    }

    onUpdate(): void {
        const hud = this._huds.tryGetSingleton(HUD_ROW)?.hud, tip = hud?.tip ?? NULL_ENTITY;
        if (tip !== this._tip) {
            this._tip = tip;
            this._tipText = hud?.tipText ?? NULL_ENTITY;
            this._display.wanted = undefined;
            showUiNode(this.world, tip, HIDDEN);
        }
        const state = this.world.resources.get(SwarmState), playing = isPlayPhase(state.phase);
        if (playing) this._sawPlay = true;
        else if (this._sawPlay) {
            this._sawPlay = false;
            this.endRun();
        }
        if (!playing || this._tip === NULL_ENTITY) {
            this.hide();
            return;
        }
        const tips = this.world.resources.get(SwarmConfig).hud.tips;
        const display = this._display, next = this.dueTip(state, tips);
        if (next !== undefined && next !== display.wanted) this.show(next, tips);
        const wanted = display.wanted;
        if (wanted === undefined) return;
        if (!display.shownThisRun.has(wanted)) {
            if (next === undefined) {
                this.hide();
                return;
            }
            this._remainingMs = tipConfigOf(tips, wanted).shownMs;
        }
        this._remainingMs -= this.world.time.deltaTimeMs;
        if (this._remainingMs <= NO_TIME_LEFT_MS) {
            this.hide();
            return;
        }
        if (lastInputDeviceOf(this.world) !== this._shownDevice || controlHintsOf(this.world) !== this._shownHints) this.write(wanted, tips);
    }

    private endRun(): void {
        const {shownThisRun, hiddenThisRun} = this._display, hiddenBefore = swarmProgressOf(this.world).hiddenTips;
        const hidden = [...hiddenBefore, ...hiddenThisRun].filter(tip => !(shownThisRun as ReadonlySet<string>).has(tip));
        markTipsSeen(this.world, new Set(hidden));
        this._display.forgetRun();
    }

    private dueTip(state: SwarmState, tips: TipsConfig): SwarmTip | undefined {
        if (state.phase === SwarmPhase.Choosing) return this.isUnseen(SwarmTip.Augment) ? SwarmTip.Augment : undefined;
        if (this.isUnseen(SwarmTip.Move)) return SwarmTip.Move;
        if (!this.isUnseen(SwarmTip.Bomb) || state.bombs <= NO_BOMBS) return undefined;
        return this.enemiesNearLocalShip() >= tips.bombNearbyEnemies ? SwarmTip.Bomb : undefined;
    }

    private isUnseen(tip: SwarmTip): boolean {
        return !this._display.shownThisRun.has(tip) && isTipUnseen(this.world, tip);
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
        this._display.want(tip);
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
        if (this._display.wanted === undefined) return;
        this._display.wanted = undefined;
        if (this._tip !== NULL_ENTITY) commandBufferOf(this.world).setEnabledState(this._tip, HIDDEN);
    }
}
