import {commandBufferOf, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, EntityQuery, World} from "@jsengine/engine/core";
import {Boss, BossPhase} from "../../bosses/bossComponents";
import {Enemy} from "../../enemies/enemyComponents";
import {SwarmPhase} from "../../../generated/config";
import {bossStatsOf} from "../../bosses/bossWaves";
import type {BossKind} from "../../../generated/config";
import {ChangeWatch} from "./changeWatch";
import type {SwarmHud} from "./hudComponents";
import {fillTrack} from "./fillBar";
import {showLabelText} from "./hudLabels";
import type {HudFrame} from "./hudValues";

const NO_HIT_POINTS = 0;
const BOSS_ROWS = {read: {boss: Boss, enemy: Enemy}};

export class HudBossBar {
    private _bar: Entity = NULL_ENTITY;
    private _name: Entity = NULL_ENTITY;
    private _trough: Entity = NULL_ENTITY;
    private _fill: Entity = NULL_ENTITY;
    private _hitPoints = NO_HIT_POINTS;
    private _maxHitPoints = NO_HIT_POINTS;
    private _kind: BossKind | undefined;
    private _inSecondPhase = false;
    private _shown = false;
    private readonly _watch = new ChangeWatch();

    public bindTo(hud: SwarmHud | undefined): void {
        const bar = hud?.bossBar ?? NULL_ENTITY;
        if (bar === this._bar) return;
        this._bar = bar;
        this._name = hud?.bossName ?? NULL_ENTITY;
        this._trough = hud?.bossTrough ?? NULL_ENTITY;
        this._fill = hud?.bossFill ?? NULL_ENTITY;
        this._shown = false;
        this._watch.forget();
    }

    public refresh(world: World, frame: HudFrame, bosses: EntityQuery<(typeof Boss | typeof Enemy)[], []>): void {
        this.gather(bosses);
        const kind = this._kind, shown = frame.state.phase === SwarmPhase.Playing && this._hitPoints > NO_HIT_POINTS && kind !== undefined;
        if (shown !== this._shown) {
            this._shown = shown;
            if (this._bar !== NULL_ENTITY) commandBufferOf(world).setEnabledState(this._bar, shown);
        }
        if (!shown || kind === undefined) return;
        this._watch.see(this._hitPoints);
        this._watch.see(this._maxHitPoints);
        this._watch.see(kind);
        this._watch.see(this._inSecondPhase);
        if (!this._watch.takeChanged()) return;
        const swarmConfig = frame.swarmConfig, bar = swarmConfig.hud.bossBar;
        showLabelText(world, this._name, bossStatsOf(swarmConfig.bosses, kind).name);
        fillTrack(world, this._trough, this._fill, this._hitPoints / this._maxHitPoints, this._inSecondPhase ? bar.phaseTwoColor : bar.color);
    }

    private gather(bosses: EntityQuery<(typeof Boss | typeof Enemy)[], []>): void {
        this._hitPoints = NO_HIT_POINTS;
        this._maxHitPoints = NO_HIT_POINTS;
        this._kind = undefined;
        this._inSecondPhase = false;
        bosses.stream(BOSS_ROWS).consume(({boss, enemy}) => {
            this._hitPoints += Math.max(NO_HIT_POINTS, enemy.hitPoints);
            this._maxHitPoints = Math.max(this._maxHitPoints, boss.maxHitPoints);
            this._kind = boss.kind;
            if (boss.phase === BossPhase.Second) this._inSecondPhase = true;
        });
    }
}
