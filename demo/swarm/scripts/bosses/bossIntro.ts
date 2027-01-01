import {commandBufferOf, NetworkRoles, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {formatHudLines, showUiNode, UiText} from "@jsengine/engine/ui";
import {Boss} from "./bossComponents";
import {Enemy} from "../enemies/enemyComponents";
import {SwarmHud} from "../ui/hud/hudComponents";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../generated/resources";
import type {BossKind} from "../../generated/resources";
import {bossStatsOf} from "./bossWaves";
import {playBossIntroSound} from "../audio/cueSounds";
import {flashArenaForBoss} from "../arena/arenaPulses";

const NO_TIME_LEFT_MS = 0;
const NO_BOSSES = 0;
const NO_HIT_POINTS = 0;
const BLINK_PHASES = 2;
const LINE_SEPARATOR = "\n";
const SHOWN = true;
const HIDDEN = false;
const BOSS_ROWS = {read: {boss: Boss, enemy: Enemy}};
const HUD_ROW = {hud: SwarmHud};

export class BossIntroSystem extends System {
    private _bosses = this.createEntityQuery([Boss, Enemy]);
    private _huds = this.createEntityQuery([SwarmHud]);
    private _banner: Entity = NULL_ENTITY;
    private _liveBosses = NO_BOSSES;
    private _bossesSeen = NO_BOSSES;
    private _kind: BossKind | undefined;
    private _remainingMs = NO_TIME_LEFT_MS;
    private _shownMs = NO_TIME_LEFT_MS;
    private _shown = false;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
    }

    onUpdate(): void {
        const banner = this._huds.tryGetSingleton(HUD_ROW)?.hud.bossIntro ?? NULL_ENTITY;
        if (banner !== this._banner) {
            this._banner = banner;
            this._remainingMs = NO_TIME_LEFT_MS;
            this._shown = false;
            showUiNode(this.world, banner, HIDDEN);
        }
        const state = this.world.resources.get(SwarmState), playing = state.phase === SwarmPhase.Playing;
        this.countLiveBosses();
        if (playing && this._liveBosses > NO_BOSSES && this._bossesSeen === NO_BOSSES && this._kind !== undefined) this.begin(this._kind);
        this._bossesSeen = playing ? this._liveBosses : NO_BOSSES;
        if (!this._shown) return;
        this._remainingMs -= this.world.time.deltaTimeMs;
        this._shownMs += this.world.time.deltaTimeMs;
        if (!playing || this._remainingMs <= NO_TIME_LEFT_MS) {
            this.show(HIDDEN);
            return;
        }
        this.blink();
    }

    private countLiveBosses(): void {
        this._liveBosses = NO_BOSSES;
        this._kind = undefined;
        this._bosses.stream(BOSS_ROWS).consume(({boss, enemy}) => {
            if (enemy.hitPoints <= NO_HIT_POINTS) return;
            this._liveBosses++;
            this._kind = boss.kind;
        });
    }

    private begin(kind: BossKind): void {
        const config = this.world.resources.get(SwarmConfig);
        playBossIntroSound(this.world);
        flashArenaForBoss(this.world);
        const text = this.world.entityManager.getComponent<UiText>(this._banner, UiText);
        if (text === undefined) return;
        const intro = config.hud.bossIntro;
        text.text = formatHudLines(intro.lines, {name: bossStatsOf(config.bosses, kind).name}).join(LINE_SEPARATOR);
        text.foreground = intro.color;
        this._remainingMs = intro.shownMs;
        this._shownMs = NO_TIME_LEFT_MS;
        this.show(SHOWN);
    }

    private blink(): void {
        const intro = this.world.resources.get(SwarmConfig).hud.bossIntro;
        const text = this.world.entityManager.getComponent<UiText>(this._banner, UiText);
        if (text === undefined || intro.flashIntervalMs <= 0) return;
        const color = Math.floor(this._shownMs / intro.flashIntervalMs) % BLINK_PHASES === 0 ? intro.color : intro.flashColor;
        if (text.foreground !== color) text.foreground = color;
    }

    private show(shown: boolean): void {
        this._shown = shown;
        if (this._banner !== NULL_ENTITY) commandBufferOf(this.world).setEnabledState(this._banner, shown);
    }
}
