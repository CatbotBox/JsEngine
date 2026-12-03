import {commandBufferOf, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, EntityQuery, World} from "@jsengine/engine/core";
import {formatHudText} from "@jsengine/engine/ui";
import {Boss, BossPhase} from "../../bosses/bossComponents";
import {Enemy} from "../../enemies/enemyComponents";
import {SwarmPhase} from "../../../generated/config";
import type {BossBar, BossKind} from "../../../generated/config";
import {bossStatsOf} from "../../bosses/bossWaves";
import {paintLabel, showLabelText} from "./hudLabels";
import type {HudFrame} from "./hudValues";

const UNSHOWN = -1;
const NO_HIT_POINTS = 0;
const FULL_FRACTION = 1;
const BOSS_ROWS = {read: {boss: Boss, enemy: Enemy}};

export function bossBarText(bar: BossBar, hitPoints: number, maxHitPoints: number, name: string): string {
    const fraction = maxHitPoints > NO_HIT_POINTS ? Math.min(FULL_FRACTION, Math.max(NO_HIT_POINTS, hitPoints) / maxHitPoints) : NO_HIT_POINTS;
    const filled = Math.ceil(bar.cells * fraction);
    return formatHudText(bar.format, {bar: bar.filled.repeat(filled) + bar.empty.repeat(bar.cells - filled), name, hitPoints, maxHitPoints});
}

export class HudBossBar {
    private _bar: Entity = NULL_ENTITY;
    private _hitPoints = NO_HIT_POINTS;
    private _maxHitPoints = NO_HIT_POINTS;
    private _kind: BossKind | undefined;
    private _inSecondPhase = false;
    private _shown = false;
    private _shownHitPoints = UNSHOWN;
    private _shownMaxHitPoints = UNSHOWN;
    private _shownKind: BossKind | undefined;
    private _shownInSecondPhase: boolean | undefined;

    public bindTo(bar: Entity): void {
        if (bar === this._bar) return;
        this._bar = bar;
        this._shown = false;
        this._shownKind = undefined;
    }

    public refresh(world: World, frame: HudFrame, bosses: EntityQuery<(typeof Boss | typeof Enemy)[], []>): void {
        this.gather(bosses);
        const kind = this._kind, shown = frame.state.phase === SwarmPhase.Playing && this._hitPoints > NO_HIT_POINTS && kind !== undefined;
        if (shown !== this._shown) {
            this._shown = shown;
            if (this._bar !== NULL_ENTITY) commandBufferOf(world).setEnabledState(this._bar, shown);
        }
        if (!shown || kind === undefined) return;
        if (this._hitPoints === this._shownHitPoints && this._maxHitPoints === this._shownMaxHitPoints
            && kind === this._shownKind && this._inSecondPhase === this._shownInSecondPhase) return;
        this._shownHitPoints = this._hitPoints;
        this._shownMaxHitPoints = this._maxHitPoints;
        this._shownKind = kind;
        this._shownInSecondPhase = this._inSecondPhase;
        const swarmConfig = frame.swarmConfig, bar = swarmConfig.hud.bossBar;
        paintLabel(world, this._bar, this._inSecondPhase ? bar.phaseTwoColor : bar.color);
        showLabelText(world, this._bar, bossBarText(bar, this._hitPoints, this._maxHitPoints, bossStatsOf(swarmConfig.bosses, kind).name));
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
