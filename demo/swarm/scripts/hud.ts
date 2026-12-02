import {commandBufferOf, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import type {TextColor} from "@jsengine/engine/rendering";
import {FrameRate} from "@jsengine/engine/datatypes";
import {formatHudLines, formatHudText, UiText} from "@jsengine/engine/ui";
import type {HudValues} from "@jsengine/engine/ui";
import {GhostOwner, localGhostOwnerOf, NO_GHOST_OWNER} from "@jsengine/engine/network";
import type {Int} from "@jsengine/engine/scene";
import {Enemy, Ship, SwarmHud} from "./components";
import {SwarmConfig, SwarmPhase, SwarmState} from "../generated/config";
import type {AugmentConfig, ControlHint, SwarmHudConfig, TitleBanner, WaveBanner} from "../generated/config";
import {ShipContactSystem} from "./combat";
import {augmentsOwned, picksOf, shipLoadoutOf} from "./augments";

const UNSHOWN = -1;
const NO_TEXT = "";
const LINE_SEPARATOR = "\n";
const CHOICE_SEPARATOR = ",";
const BANNER_SHOWN = true;
const BANNER_HIDDEN = false;
const NOT_PICKED = 0;
const FIRST_CHOICE_KEY = 1;
const NO_MAGAZINE = 0;
const OWN_SHIP_ROWS = {read: {ship: Ship}, optional: {owner: GhostOwner}};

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

function stateValues(state: SwarmState, pilot: string): HudValues {
    return {pilot, score: state.score, wave: state.wave, lives: state.lives, bombs: state.bombs, kills: state.kills};
}

function titleLines(title: TitleBanner, values: HudValues): string[] {
    return [...formatHudLines(title.lines, values), ...controlLines(title.controls, title.controlKeyColumns), ...formatHudLines(title.promptLines, values)];
}

function bombEarnedLines(banner: WaveBanner, state: SwarmState, values: HudValues): string[] {
    return state.lastClearEarnedBomb ? formatHudLines(banner.bombEarnedLines, values) : [];
}

function waveLines(banner: WaveBanner, state: SwarmState, values: HudValues): string[] {
    return [...formatHudLines(banner.lines, values), ...bombEarnedLines(banner, state, values)];
}

function ownedAugmentTexts(format: string, augments: readonly AugmentConfig[], picks: readonly Int[]): string[] {
    const texts: string[] = [];
    for (let index = 0; index < augments.length; index++) {
        const count = picksOf(picks, index);
        if (count > NOT_PICKED) texts.push(formatHudText(format, {name: augments[index].name, tag: augments[index].tag, count}));
    }
    return texts;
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
    private _status: Entity = NULL_ENTITY;
    private _stats: Entity = NULL_ENTITY;
    private _banner: Entity = NULL_ENTITY;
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
        const status = hud?.status ?? NULL_ENTITY, stats = hud?.stats ?? NULL_ENTITY, banner = hud?.banner ?? NULL_ENTITY;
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
        if (state.phase === this._shownPhase && state.score === this._shownScore && state.wave === this._shownWave
            && state.lives === this._shownLives && state.bombs === this._shownBombs && pilot === this._shownPilot
            && magazine === this._shownMagazine && capacity === this._shownMagazineCapacity && owned === this._shownAugmentsOwned) return;
        this._shownPhase = state.phase;
        this._shownScore = state.score;
        this._shownWave = state.wave;
        this._shownLives = state.lives;
        this._shownBombs = state.bombs;
        this._shownPilot = pilot;
        this._shownMagazine = magazine;
        this._shownMagazineCapacity = capacity;
        this._shownAugmentsOwned = owned;
        this.showText(this._status, state.phase === SwarmPhase.Title ? NO_TEXT : this.statusText(state, swarmConfig, pilot, magazine, capacity));
    }

    private statusText(state: SwarmState, swarmConfig: SwarmConfig, pilot: string, magazine: number, capacity: number): string {
        const config = swarmConfig.hud;
        const format = capacity > NO_MAGAZINE ? config.statusFormat + config.magazineFormat : config.statusFormat;
        const lines = [formatHudText(format, {...stateValues(state, pilot), magazine, capacity})];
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

    private refreshBanner(state: SwarmState, swarmConfig: SwarmConfig, pilot: string): void {
        const banner = this.bannerOf(state);
        const choices = banner === "augmentChoice" ? state.augmentChoices.join(CHOICE_SEPARATOR) : NO_TEXT;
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
                this.showBanner(config.wave.color, waveLines(config.wave, state, values));
                break;
            case "augmentChoice":
                this.showBanner(config.augmentChoice.color, augmentChoiceLines(config, swarmConfig.augments.list, state, values));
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
        if (state.phase === SwarmPhase.Choosing) return "augmentChoice";
        if (state.phase === SwarmPhase.Playing && state.intermissionRemainingMs > 0) return "wave";
        return "none";
    }
}
