import {commandBufferOf, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import type {TextColor} from "@jsengine/engine/rendering";
import {FrameRate} from "@jsengine/engine/datatypes";
import {formatHudLines, formatHudText, UiText} from "@jsengine/engine/ui";
import type {HudValues} from "@jsengine/engine/ui";
import {GhostOwner, localGhostOwnerOf, NO_GHOST_OWNER} from "@jsengine/engine/network";
import type {Int} from "@jsengine/engine/scene";
import {MS_PER_SECOND, SECONDS_PER_MINUTE} from "@jsengine/engine/math";
import {Boss, BossPhase, Enemy, Ship, SwarmHud} from "./components";
import {SwarmConfig, SwarmPhase, SwarmState} from "../generated/config";
import type {AugmentConfig, BossBar, BossesConfig, BossKind, ControlHint, EnemySpawn, GameOverBanner, SwarmHudConfig, TitleBanner, WaveBanner} from "../generated/config";
import {ShipContactSystem} from "./combat";
import {augmentsOwned, picksOf, shipLoadoutOf} from "./augments";
import {comboMultiplierOf} from "./feel";
import {bossKindAt, bossStatsOf, isBossWave} from "./bosses";

const UNSHOWN = -1;
const NO_TEXT = "";
const LINE_SEPARATOR = "\n";
const CHOICE_SEPARATOR = ",";
const BANNER_SHOWN = true;
const BANNER_HIDDEN = false;
const NOT_PICKED = 0;
const FIRST_CHOICE_KEY = 1;
const NO_MAGAZINE = 0;
const NO_COMBO = 0;
const LAST_LIFE = 1;
const BLINK_PHASES = 2;
const MIN_AUGMENTS_PER_LINE = 1;
const SECONDS_DIGITS = 2;
const ZERO_DIGIT = "0";
const NO_INCOMING_LINE = "";
const NO_HIT_POINTS = 0;
const FULL_FRACTION = 1;
const CHOICES_KEY_SEPARATOR = "|";
const OWN_SHIP_ROWS = {read: {ship: Ship}, optional: {owner: GhostOwner}};
const BOSS_ROWS = {read: {boss: Boss, enemy: Enemy}};

type BannerKind = "none" | "title" | "wave" | "augmentChoice" | "gameOver";

function widestLength(lines: readonly string[]): number {
    let width = 0;
    for (const line of lines) width = Math.max(width, line.length);
    return width;
}

function controlLines(controls: readonly ControlHint[], keyColumns: number): string[] {
    const lines = controls.map(control => control.keys.padEnd(keyColumns) + control.effect);
    const width = widestLength(lines);
    return lines.map(line => line.padEnd(width));
}

function runTimeText(runTimeMs: number): string {
    const seconds = Math.floor(runTimeMs / MS_PER_SECOND);
    return `${Math.floor(seconds / SECONDS_PER_MINUTE)}:${String(seconds % SECONDS_PER_MINUTE).padStart(SECONDS_DIGITS, ZERO_DIGIT)}`;
}

function stateValues(state: SwarmState, pilot: string): HudValues {
    return {pilot, score: state.score, wave: state.wave, lives: state.lives, bombs: state.bombs, kills: state.kills, bestCombo: state.bestCombo, time: runTimeText(state.runTimeMs)};
}

function onLastLife(state: SwarmState): boolean {
    return state.lives === LAST_LIFE && (state.phase === SwarmPhase.Playing || state.phase === SwarmPhase.Choosing);
}

function titleLines(title: TitleBanner, values: HudValues): string[] {
    return [...formatHudLines(title.lines, values), ...controlLines(title.controls, title.controlKeyColumns), ...formatHudLines(title.promptLines, values)];
}

function bombEarnedLines(banner: WaveBanner, state: SwarmState, values: HudValues): string[] {
    return state.lastClearEarnedBomb ? formatHudLines(banner.bombEarnedLines, values) : [];
}

function newEnemyLines(banner: WaveBanner, enemies: readonly EnemySpawn[], wave: number): string[] {
    const lines: string[] = [];
    for (const enemy of enemies) {
        if (enemy.firstWave !== wave || enemy.incoming === NO_INCOMING_LINE) continue;
        lines.push(...formatHudLines(banner.newEnemyLines, {name: enemy.name, incoming: enemy.incoming}));
    }
    return lines;
}

function bossLines(banner: WaveBanner, bosses: BossesConfig, wave: number): string[] {
    if (!isBossWave(bosses, wave)) return [];
    const stats = bossStatsOf(bosses, bossKindAt(bosses, wave));
    return formatHudLines(banner.bossLines, {name: stats.name, warning: stats.warning});
}

function waveLines(banner: WaveBanner, swarmConfig: SwarmConfig, state: SwarmState, values: HudValues): string[] {
    return [
        ...formatHudLines(banner.lines, values),
        ...bombEarnedLines(banner, state, values),
        ...newEnemyLines(banner, swarmConfig.waves.enemies, state.wave),
        ...bossLines(banner, swarmConfig.bosses, state.wave),
    ];
}

export function bossBarText(bar: BossBar, hitPoints: number, maxHitPoints: number, name: string): string {
    const fraction = maxHitPoints > NO_HIT_POINTS ? Math.min(FULL_FRACTION, Math.max(NO_HIT_POINTS, hitPoints) / maxHitPoints) : NO_HIT_POINTS;
    const filled = Math.ceil(bar.cells * fraction);
    return formatHudText(bar.format, {bar: bar.filled.repeat(filled) + bar.empty.repeat(bar.cells - filled), name, hitPoints, maxHitPoints});
}

function ownedAugmentTexts(format: string, augments: readonly AugmentConfig[], picks: readonly Int[]): string[] {
    const texts: string[] = [];
    for (let index = 0; index < augments.length; index++) {
        const count = picksOf(picks, index);
        if (count > NOT_PICKED) texts.push(formatHudText(format, {name: augments[index].name, tag: augments[index].tag, count}));
    }
    return texts;
}

function gameOverLines(banner: GameOverBanner, augments: readonly AugmentConfig[], state: SwarmState, values: HudValues): string[] {
    const lines = formatHudLines(banner.lines, values);
    const owned = ownedAugmentTexts(banner.augmentFormat, augments, state.augmentPicks);
    lines.push(...formatHudLines(owned.length === 0 ? banner.noAugmentLines : banner.augmentLines, values));
    const perLine = Math.max(MIN_AUGMENTS_PER_LINE, banner.augmentsPerLine);
    for (let first = 0; first < owned.length; first += perLine) lines.push(owned.slice(first, first + perLine).join(banner.augmentSeparator));
    lines.push(...formatHudLines(banner.promptLines, values));
    return lines;
}

function augmentChoiceLines(config: SwarmHudConfig, augments: readonly AugmentConfig[], state: SwarmState, values: HudValues): string[] {
    const banner = config.augmentChoice;
    const lines = [...formatHudLines(banner.lines, values), ...bombEarnedLines(config.wave, state, values)];
    state.augmentChoices.forEach((index, choice) => {
        const augment = augments[index];
        if (augment === undefined) return;
        const owned = picksOf(state.augmentPicks, index);
        lines.push(...formatHudLines(banner.choiceLines, {...values, key: choice + FIRST_CHOICE_KEY, name: augment.name, upside: augment.upside, downside: augment.downside, owned}));
    });
    lines.push(...formatHudLines(banner.promptLines, values));
    return lines;
}

export class SwarmHudSystem extends System {
    private _hud = this.createEntityQuery([SwarmHud]);
    private _enemies = this.createEntityQuery([Enemy]);
    private _ships = this.createEntityQuery([Ship]);
    private _bosses = this.createEntityQuery([Boss, Enemy]);
    private _status: Entity = NULL_ENTITY;
    private _stats: Entity = NULL_ENTITY;
    private _banner: Entity = NULL_ENTITY;
    private _bossBar: Entity = NULL_ENTITY;
    private _bossHitPoints = NO_HIT_POINTS;
    private _bossMaxHitPoints = NO_HIT_POINTS;
    private _bossKind: BossKind | undefined;
    private _bossInSecondPhase = false;
    private _bossBarShown = false;
    private _shownBossHitPoints = UNSHOWN;
    private _shownBossMaxHitPoints = UNSHOWN;
    private _shownBossKind: BossKind | undefined;
    private _shownBossInSecondPhase: boolean | undefined;
    private readonly _fps = new FrameRate();
    private _statsShown = false;
    private _shownPhase: SwarmPhase | undefined;
    private _shownScore = UNSHOWN;
    private _shownWave = UNSHOWN;
    private _shownLives = UNSHOWN;
    private _shownBombs = UNSHOWN;
    private _shownPilot: string | undefined;
    private _shownMagazine = UNSHOWN;
    private _shownMagazineCapacity = UNSHOWN;
    private _shownAugmentsOwned = UNSHOWN;
    private _shownCombo = UNSHOWN;
    private _shownLastLife: boolean | undefined;
    private _lastLifeBlinkMs = 0;
    private _shownBanner: BannerKind | undefined;
    private _shownBannerWave = UNSHOWN;
    private _shownBannerPilot: string | undefined;
    private _shownChoices = NO_TEXT;
    private _localOwner = NO_GHOST_OWNER;
    private _localMagazine = NO_MAGAZINE;

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ShipContactSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
    }

    onUpdate(): void {
        this.bindTo(this._hud.tryGetSingleton({hud: SwarmHud})?.hud);
        const state = this.world.resources.get(SwarmState);
        const swarmConfig = this.world.resources.get(SwarmConfig);
        const config = swarmConfig.hud, pilot = swarmConfig.pilotName;
        this.refreshStatus(state, swarmConfig, pilot);
        this.refreshStats(config);
        this.refreshBanner(state, swarmConfig, pilot);
        this.refreshBossBar(state, swarmConfig);
    }

    private localMagazineShots(): number {
        this._localOwner = localGhostOwnerOf(this.world);
        this._localMagazine = NO_MAGAZINE;
        this._ships.stream(OWN_SHIP_ROWS).consume(({ship, owner}) => {
            if ((owner?.connectionId ?? NO_GHOST_OWNER) === this._localOwner) this._localMagazine = ship.magazineShots;
        });
        return Math.floor(this._localMagazine);
    }

    private bindTo(hud: SwarmHud | undefined): void {
        const status = hud?.status ?? NULL_ENTITY, stats = hud?.stats ?? NULL_ENTITY, banner = hud?.banner ?? NULL_ENTITY, bossBar = hud?.bossBar ?? NULL_ENTITY;
        if (bossBar !== this._bossBar) {
            this._bossBar = bossBar;
            this._bossBarShown = false;
            this._shownBossKind = undefined;
        }
        if (status !== this._status) {
            this._status = status;
            this._shownPhase = undefined;
        }
        if (stats !== this._stats) {
            this._stats = stats;
            this._statsShown = false;
        }
        if (banner !== this._banner) {
            this._banner = banner;
            this._shownBanner = undefined;
        }
    }

    private refreshStatus(state: SwarmState, swarmConfig: SwarmConfig, pilot: string): void {
        const capacity = shipLoadoutOf(this.world).magazineCapacity;
        const magazine = capacity > NO_MAGAZINE ? this.localMagazineShots() : NO_MAGAZINE;
        const owned = augmentsOwned(state.augmentPicks);
        const lastLife = onLastLife(state);
        this._lastLifeBlinkMs = lastLife ? this._lastLifeBlinkMs + this.world.time.deltaTimeMs : 0;
        const lastLifeShown = lastLife && Math.floor(this._lastLifeBlinkMs / swarmConfig.hud.lastLife.blinkIntervalMs) % BLINK_PHASES === 0;
        if (state.phase === this._shownPhase && state.score === this._shownScore && state.wave === this._shownWave
            && state.lives === this._shownLives && state.bombs === this._shownBombs && pilot === this._shownPilot
            && magazine === this._shownMagazine && capacity === this._shownMagazineCapacity && owned === this._shownAugmentsOwned
            && state.combo === this._shownCombo && lastLifeShown === this._shownLastLife) return;
        this._shownPhase = state.phase;
        this._shownScore = state.score;
        this._shownWave = state.wave;
        this._shownLives = state.lives;
        this._shownBombs = state.bombs;
        this._shownPilot = pilot;
        this._shownMagazine = magazine;
        this._shownMagazineCapacity = capacity;
        this._shownAugmentsOwned = owned;
        this._shownCombo = state.combo;
        this._shownLastLife = lastLifeShown;
        this.paint(this._status, lastLife ? swarmConfig.hud.lastLife.color : swarmConfig.hud.statusColor);
        this.showText(this._status, state.phase === SwarmPhase.Title ? NO_TEXT : this.statusText(state, swarmConfig, pilot, magazine, capacity, lastLifeShown));
    }

    private statusText(state: SwarmState, swarmConfig: SwarmConfig, pilot: string, magazine: number, capacity: number, lastLifeShown: boolean): string {
        const config = swarmConfig.hud;
        let format = config.statusFormat;
        if (state.combo > NO_COMBO) format += config.comboFormat;
        if (capacity > NO_MAGAZINE) format += config.magazineFormat;
        if (lastLifeShown) format += config.lastLife.format;
        const multiplier = comboMultiplierOf(state.combo, swarmConfig.feel.combo);
        const lines = [formatHudText(format, {...stateValues(state, pilot), combo: state.combo, multiplier, magazine, capacity})];
        const tags = ownedAugmentTexts(config.augmentTagFormat, swarmConfig.augments.list, state.augmentPicks);
        if (tags.length > 0) lines.push(tags.join(config.augmentTagSeparator));
        return lines.join(LINE_SEPARATOR);
    }

    private refreshStats(config: SwarmHudConfig): void {
        const rateUpdated = this._fps.addFrame(this.world.time.frameDeltaTimeMs, config.statsRefreshMs);
        if (this._statsShown && !rateUpdated) return;
        this._statsShown = true;
        this.showText(this._stats, formatHudText(config.statsFormat, {enemies: this._enemies.enabledEntityCount(), fps: Math.round(this._fps.perSecond)}));
    }

    private gatherBosses(): void {
        this._bossHitPoints = NO_HIT_POINTS;
        this._bossMaxHitPoints = NO_HIT_POINTS;
        this._bossKind = undefined;
        this._bossInSecondPhase = false;
        this._bosses.stream(BOSS_ROWS).consume(({boss, enemy}) => {
            this._bossHitPoints += Math.max(NO_HIT_POINTS, enemy.hitPoints);
            this._bossMaxHitPoints = Math.max(this._bossMaxHitPoints, boss.maxHitPoints);
            this._bossKind = boss.kind;
            if (boss.phase === BossPhase.Second) this._bossInSecondPhase = true;
        });
    }

    private refreshBossBar(state: SwarmState, swarmConfig: SwarmConfig): void {
        this.gatherBosses();
        const kind = this._bossKind, shown = state.phase === SwarmPhase.Playing && this._bossHitPoints > NO_HIT_POINTS && kind !== undefined;
        if (shown !== this._bossBarShown) {
            this._bossBarShown = shown;
            if (this._bossBar !== NULL_ENTITY) commandBufferOf(this.world).setEnabledState(this._bossBar, shown);
        }
        if (!shown || kind === undefined) return;
        if (this._bossHitPoints === this._shownBossHitPoints && this._bossMaxHitPoints === this._shownBossMaxHitPoints
            && kind === this._shownBossKind && this._bossInSecondPhase === this._shownBossInSecondPhase) return;
        this._shownBossHitPoints = this._bossHitPoints;
        this._shownBossMaxHitPoints = this._bossMaxHitPoints;
        this._shownBossKind = kind;
        this._shownBossInSecondPhase = this._bossInSecondPhase;
        const bar = swarmConfig.hud.bossBar;
        this.paint(this._bossBar, this._bossInSecondPhase ? bar.phaseTwoColor : bar.color);
        this.showText(this._bossBar, bossBarText(bar, this._bossHitPoints, this._bossMaxHitPoints, bossStatsOf(swarmConfig.bosses, kind).name));
    }

    private refreshBanner(state: SwarmState, swarmConfig: SwarmConfig, pilot: string): void {
        const banner = this.bannerOf(state);
        const choices = banner === "augmentChoice" ? state.augmentChoices.join(CHOICE_SEPARATOR) + CHOICES_KEY_SEPARATOR + augmentsOwned(state.augmentPicks) : NO_TEXT;
        if (banner === this._shownBanner && state.wave === this._shownBannerWave && pilot === this._shownBannerPilot && choices === this._shownChoices) return;
        this._shownBanner = banner;
        this._shownBannerWave = state.wave;
        this._shownBannerPilot = pilot;
        this._shownChoices = choices;
        const config = swarmConfig.hud;
        const values = stateValues(state, pilot);
        switch (banner) {
            case "title":
                this.showBanner(config.title.color, titleLines(config.title, values));
                break;
            case "wave":
                this.showBanner(config.wave.color, waveLines(config.wave, swarmConfig, state, values));
                break;
            case "augmentChoice":
                this.showBanner(config.augmentChoice.color, augmentChoiceLines(config, swarmConfig.augments.list, state, values));
                break;
            case "gameOver":
                this.showBanner(config.gameOver.color, gameOverLines(config.gameOver, swarmConfig.augments.list, state, values));
                break;
            case "none":
                this.setBannerShown(BANNER_HIDDEN);
                break;
        }
    }

    private showBanner(color: TextColor, lines: readonly string[]): void {
        this.paint(this._banner, color);
        this.showText(this._banner, lines.join(LINE_SEPARATOR));
        this.setBannerShown(BANNER_SHOWN);
    }

    private setBannerShown(shown: boolean): void {
        if (this._banner !== NULL_ENTITY) commandBufferOf(this.world).setEnabledState(this._banner, shown);
    }

    private showText(entity: Entity, text: string): void {
        const label = this.world.entityManager.getComponent<UiText>(entity, UiText);
        if (label !== undefined && label.text !== text) label.text = text;
    }

    private paint(entity: Entity, color: TextColor): void {
        const label = this.world.entityManager.getComponent<UiText>(entity, UiText);
        if (label !== undefined && label.foreground !== color) label.foreground = color;
    }

    private bannerOf(state: SwarmState): BannerKind {
        if (state.phase === SwarmPhase.Title) return "title";
        if (state.phase === SwarmPhase.GameOver) return "gameOver";
        if (state.phase === SwarmPhase.Choosing) return "augmentChoice";
        if (state.phase === SwarmPhase.Playing && state.intermissionRemainingMs > 0) return "wave";
        return "none";
    }
}
