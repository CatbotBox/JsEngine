import {NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {formatHudLines, formatHudText} from "@jsengine/engine/rendering/text";
import type {HudValues} from "@jsengine/engine/rendering/text";
import type {TextColor} from "@jsengine/engine/rendering";
import {AverageStat} from "@jsengine/engine/datatypes";
import {UiText} from "@jsengine/engine/ui";
import {Enemy, SwarmHud} from "./components";
import {HUD_PRIORITY} from "./frameOrder";
import {SwarmPhase, SwarmState} from "./resources";
import {MS_PER_SECOND, SwarmConfig} from "./config";
import type {ControlHint, SwarmHudConfig, TitleBanner, WaveBanner} from "./config";
import {commandBufferOf} from "./simulation";

const UNSHOWN = -1;
const NO_FPS_SAMPLES = 0;
const REFRESH_ON_FIRST_FRAME_MS = Number.POSITIVE_INFINITY;
const NO_TEXT = "";
const LINE_SEPARATOR = "\n";
const BANNER_SHOWN = true;
const BANNER_HIDDEN = false;

type BannerKind = "none" | "title" | "wave" | "gameOver";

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

function stateValues(state: SwarmState, pilot: string): HudValues {
    return {pilot, score: state.score, wave: state.wave, lives: state.lives, bombs: state.bombs, kills: state.kills};
}

function titleLines(title: TitleBanner, values: HudValues): string[] {
    return [...formatHudLines(title.lines, values), ...controlLines(title.controls, title.controlKeyColumns), ...formatHudLines(title.promptLines, values)];
}

function waveLines(banner: WaveBanner, state: SwarmState, values: HudValues): string[] {
    const lines = formatHudLines(banner.lines, values);
    if (state.lastClearEarnedBomb) lines.push(...formatHudLines(banner.bombEarnedLines, values));
    return lines;
}

export class SwarmHudSystem extends System {
    private _hud = this.createEntityQuery([SwarmHud]);
    private _enemies = this.createEntityQuery([Enemy]);
    private _status: Entity = NULL_ENTITY;
    private _stats: Entity = NULL_ENTITY;
    private _banner: Entity = NULL_ENTITY;
    private readonly _fps = new AverageStat(NO_FPS_SAMPLES);
    private _sinceStatsRefreshMs = REFRESH_ON_FIRST_FRAME_MS;
    private _shownPhase: SwarmPhase | undefined;
    private _shownScore = UNSHOWN;
    private _shownWave = UNSHOWN;
    private _shownLives = UNSHOWN;
    private _shownBombs = UNSHOWN;
    private _shownPilot: string | undefined;
    private _shownBanner: BannerKind | undefined;
    private _shownBannerWave = UNSHOWN;
    private _shownBannerPilot: string | undefined;

    override priority(): number {
        return HUD_PRIORITY;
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
        this.refreshStatus(state, config, pilot);
        this.refreshStats(config);
        this.refreshBanner(state, config, pilot);
    }

    private bindTo(hud: SwarmHud | undefined): void {
        const status = hud?.status ?? NULL_ENTITY, stats = hud?.stats ?? NULL_ENTITY, banner = hud?.banner ?? NULL_ENTITY;
        if (status !== this._status) {
            this._status = status;
            this._shownPhase = undefined;
        }
        if (stats !== this._stats) {
            this._stats = stats;
            this._sinceStatsRefreshMs = REFRESH_ON_FIRST_FRAME_MS;
        }
        if (banner !== this._banner) {
            this._banner = banner;
            this._shownBanner = undefined;
        }
    }

    private refreshStatus(state: SwarmState, config: SwarmHudConfig, pilot: string): void {
        if (state.phase === this._shownPhase && state.score === this._shownScore && state.wave === this._shownWave
            && state.lives === this._shownLives && state.bombs === this._shownBombs && pilot === this._shownPilot) return;
        this._shownPhase = state.phase;
        this._shownScore = state.score;
        this._shownWave = state.wave;
        this._shownLives = state.lives;
        this._shownBombs = state.bombs;
        this._shownPilot = pilot;
        this.showText(this._status, state.phase === SwarmPhase.Title ? NO_TEXT : formatHudText(config.statusFormat, stateValues(state, pilot)));
    }

    private refreshStats(config: SwarmHudConfig): void {
        this._fps.resetIfWindowSizeChanged(config.fpsAverageFrames);
        const time = this.world.time;
        if (time.frameDeltaTimeMs > 0) this._fps.add(MS_PER_SECOND / time.frameDeltaTimeMs);
        this._sinceStatsRefreshMs += time.deltaTimeMs;
        if (this._sinceStatsRefreshMs < config.statsRefreshMs) return;
        this._sinceStatsRefreshMs = 0;
        this.showText(this._stats, formatHudText(config.statsFormat, {enemies: this._enemies.enabledEntityCount(), fps: Math.round(this._fps.getAvg())}));
    }

    private refreshBanner(state: SwarmState, config: SwarmHudConfig, pilot: string): void {
        const banner = this.bannerOf(state);
        if (banner === this._shownBanner && state.wave === this._shownBannerWave && pilot === this._shownBannerPilot) return;
        this._shownBanner = banner;
        this._shownBannerWave = state.wave;
        this._shownBannerPilot = pilot;
        const values = stateValues(state, pilot);
        switch (banner) {
            case "title":
                this.showBanner(config.title.color, titleLines(config.title, values));
                break;
            case "wave":
                this.showBanner(config.wave.color, waveLines(config.wave, state, values));
                break;
            case "gameOver":
                this.showBanner(config.gameOver.color, formatHudLines(config.gameOver.lines, values));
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
        if (state.phase === SwarmPhase.Playing && state.intermissionRemainingMs > 0) return "wave";
        return "none";
    }
}
