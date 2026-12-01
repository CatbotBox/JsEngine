import {NULL_ENTITY, System} from "@jsengine/engine/core";
import {formatHudLines, formatHudText, HudLabel} from "@jsengine/engine/rendering/text";
import type {HudValues} from "@jsengine/engine/rendering/text";
import {AverageStat} from "@jsengine/engine/datatypes";
import {augmentsOwned} from "./augments";
import {Enemy, SwarmHud} from "./components";
import {HUD_PRIORITY} from "./frameOrder";
import {ShipLoadout, SwarmPhase, SwarmState} from "./resources";
import {MS_PER_SECOND, SwarmConfig} from "./config";
import type {AugmentConfig, ControlHint, SwarmHudConfig, TitleBanner, WaveBanner} from "./config";

const HALF = 0.5;
const UNSHOWN = -1;
const NO_FPS_SAMPLES = 0;
const NOT_PICKED = 0;
const FIRST_CHOICE_KEY = 1;
const REFRESH_ON_FIRST_FRAME_MS = Number.POSITIVE_INFINITY;
const NO_TEXT: string[] = [];
const BLANK_LINE = "";
const SPACE = " ";

type BannerKind = "none" | "title" | "wave" | "augmentChoice" | "gameOver";

function widestLength(lines: readonly string[]): number {
    let width = 0;
    for (const line of lines) width = Math.max(width, line.length);
    return width;
}

function centeredPanel(lines: readonly string[], paddingColumns: number): string[] {
    const width = widestLength(lines);
    const padding = SPACE.repeat(paddingColumns);
    const rows = [BLANK_LINE, ...lines, BLANK_LINE];
    return rows.map(line => padding + (SPACE.repeat(Math.floor((width - line.length) * HALF)) + line).padEnd(width) + padding);
}

function controlLines(controls: readonly ControlHint[], keyColumns: number): string[] {
    const lines = controls.map(control => control.keys.padEnd(keyColumns) + control.effect);
    const width = widestLength(lines);
    return lines.map(line => line.padEnd(width));
}

function stateValues(state: SwarmState): HudValues {
    return {score: state.score, wave: state.wave, lives: state.lives, bombs: state.bombs, kills: state.kills};
}

function titleLines(title: TitleBanner, values: HudValues): string[] {
    return [...formatHudLines(title.lines, values), ...controlLines(title.controls, title.controlKeyColumns), ...formatHudLines(title.promptLines, values)];
}

function bombEarnedLines(banner: WaveBanner, state: SwarmState, values: HudValues): string[] {
    return state.lastClearEarnedBomb ? formatHudLines(banner.bombEarnedLines, values) : NO_TEXT;
}

function waveLines(banner: WaveBanner, state: SwarmState, values: HudValues): string[] {
    return [...formatHudLines(banner.lines, values), ...bombEarnedLines(banner, state, values)];
}

function augmentChoiceLines(config: SwarmHudConfig, augments: readonly AugmentConfig[], state: SwarmState, values: HudValues): string[] {
    const banner = config.augmentChoice;
    const lines = [...formatHudLines(banner.lines, values), ...bombEarnedLines(config.wave, state, values)];
    state.augmentChoices.forEach((index, choice) => {
        const augment = augments[index];
        const choiceValues = {
            ...values,
            key: choice + FIRST_CHOICE_KEY,
            name: augment.name,
            upside: augment.upside,
            downside: augment.downside,
            owned: state.augmentPicks[index] ?? NOT_PICKED,
        };
        lines.push(...formatHudLines(banner.choiceLines, choiceValues));
    });
    lines.push(...formatHudLines(banner.promptLines, values));
    return lines;
}

function augmentTags(config: SwarmHudConfig, augments: readonly AugmentConfig[], state: SwarmState): string[] {
    const tags: string[] = [];
    augments.forEach((augment, index) => {
        const count = state.augmentPicks[index] ?? NOT_PICKED;
        if (count > NOT_PICKED) tags.push(formatHudText(config.augmentTagFormat, {tag: augment.tag, count}));
    });
    return tags;
}

function statusLines(config: SwarmHudConfig, augments: readonly AugmentConfig[], state: SwarmState, loadout: ShipLoadout): string[] {
    const hasMagazine = loadout.magazineCapacity > 0;
    const format = hasMagazine ? config.statusFormat + config.magazineFormat : config.statusFormat;
    const values = {...stateValues(state), magazine: Math.floor(state.magazineShots), capacity: loadout.magazineCapacity};
    const lines = [formatHudText(format, values)];
    const tags = augmentTags(config, augments, state);
    if (tags.length > 0) lines.push(tags.join(config.augmentTagSeparator));
    return lines;
}

export class SwarmHudSystem extends System {
    private _hud = this.createEntityQuery([SwarmHud]);
    private _enemies = this.createEntityQuery([Enemy]);
    private _status = new HudLabel();
    private _stats = new HudLabel();
    private _banner = new HudLabel();
    private readonly _fps = new AverageStat(NO_FPS_SAMPLES);
    private _sinceStatsRefreshMs = REFRESH_ON_FIRST_FRAME_MS;
    private _shownPhase: SwarmPhase | undefined;
    private _shownScore = UNSHOWN;
    private _shownWave = UNSHOWN;
    private _shownLives = UNSHOWN;
    private _shownBombs = UNSHOWN;
    private _shownMagazine = UNSHOWN;
    private _shownMagazineCapacity = UNSHOWN;
    private _shownAugmentsOwned = UNSHOWN;
    private _shownBanner: BannerKind | undefined;
    private _shownBannerWave = UNSHOWN;

    override priority(): number {
        return HUD_PRIORITY;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.world.resources.getOrCreate(ShipLoadout);
    }

    onUpdate(): void {
        const hud = this._hud.tryGetSingleton({hud: SwarmHud})?.hud;
        this._status.bindTo(this.world, hud?.status ?? NULL_ENTITY);
        this._stats.bindTo(this.world, hud?.stats ?? NULL_ENTITY);
        this._banner.bindTo(this.world, hud?.banner ?? NULL_ENTITY);
        const state = this.world.resources.get(SwarmState);
        const config = this.world.resources.get(SwarmConfig);
        this.refreshStatus(state, config);
        this.refreshStats(config.hud);
        this.refreshBanner(state, config);
    }

    private refreshStatus(state: SwarmState, config: SwarmConfig): void {
        const loadout = this.world.resources.get(ShipLoadout);
        const magazine = Math.floor(state.magazineShots), owned = augmentsOwned(state);
        if (state.phase === this._shownPhase && state.score === this._shownScore && state.wave === this._shownWave
            && state.lives === this._shownLives && state.bombs === this._shownBombs && magazine === this._shownMagazine
            && loadout.magazineCapacity === this._shownMagazineCapacity && owned === this._shownAugmentsOwned) return;
        this._shownPhase = state.phase;
        this._shownScore = state.score;
        this._shownWave = state.wave;
        this._shownLives = state.lives;
        this._shownBombs = state.bombs;
        this._shownMagazine = magazine;
        this._shownMagazineCapacity = loadout.magazineCapacity;
        this._shownAugmentsOwned = owned;
        this._status.show(state.phase === SwarmPhase.Title ? NO_TEXT : statusLines(config.hud, config.augments.list, state, loadout));
    }

    private refreshStats(config: SwarmHudConfig): void {
        this._fps.resetIfWindowSizeChanged(config.fpsAverageFrames);
        const time = this.world.time;
        if (time.frameDeltaTimeMs > 0) this._fps.add(MS_PER_SECOND / time.frameDeltaTimeMs);
        this._sinceStatsRefreshMs += time.deltaTimeMs;
        if (this._sinceStatsRefreshMs < config.statsRefreshMs) return;
        this._sinceStatsRefreshMs = 0;
        this._stats.show([formatHudText(config.statsFormat, {enemies: this._enemies.enabledEntityCount(), fps: Math.round(this._fps.getAvg())})]);
    }

    private refreshBanner(state: SwarmState, swarmConfig: SwarmConfig): void {
        const banner = this.bannerOf(state);
        if (banner === this._shownBanner && state.wave === this._shownBannerWave) return;
        this._shownBanner = banner;
        this._shownBannerWave = state.wave;
        const config = swarmConfig.hud;
        const values = stateValues(state);
        switch (banner) {
            case "title":
                this._banner.paint(config.title.color);
                this._banner.show(centeredPanel(titleLines(config.title, values), config.panelPaddingColumns));
                break;
            case "wave":
                this._banner.paint(config.wave.color);
                this._banner.show(centeredPanel(waveLines(config.wave, state, values), config.panelPaddingColumns));
                break;
            case "augmentChoice":
                this._banner.paint(config.augmentChoice.color);
                this._banner.show(centeredPanel(augmentChoiceLines(config, swarmConfig.augments.list, state, values), config.panelPaddingColumns));
                break;
            case "gameOver":
                this._banner.paint(config.gameOver.color);
                this._banner.show(centeredPanel(formatHudLines(config.gameOver.lines, values), config.panelPaddingColumns));
                break;
            case "none":
                this._banner.show(NO_TEXT);
                break;
        }
    }

    private bannerOf(state: SwarmState): BannerKind {
        if (state.phase === SwarmPhase.Title) return "title";
        if (state.phase === SwarmPhase.GameOver) return "gameOver";
        if (state.phase === SwarmPhase.Choosing) return "augmentChoice";
        if (state.phase === SwarmPhase.Playing && state.intermissionRemainingMs > 0) return "wave";
        return "none";
    }
}
