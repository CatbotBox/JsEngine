import {commandBufferOf, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {WHITE_RGB} from "@jsengine/engine/rendering";
import type {TextColor} from "@jsengine/engine/rendering";
import {FrameRate} from "@jsengine/engine/datatypes";
import {formatHudLines, formatHudText, UI_SIZE_MODES, UiImage, UiSize, UiText, wholeColumnsIn} from "@jsengine/engine/ui";
import type {HudValues} from "@jsengine/engine/ui";
import {GhostOwner, localGhostOwnerOf, NO_GHOST_OWNER} from "@jsengine/engine/network";
import type {Int} from "@jsengine/engine/scene";
import {MS_PER_SECOND, SECONDS_PER_MINUTE} from "@jsengine/engine/math";
import {Boss, BossPhase, Enemy, FIRST_SHIP_MODEL, Ship, SwarmHud} from "../../components";
import {SwarmConfig, SwarmPhase, SwarmRunOptions, SwarmState} from "../../../generated/config";
import type {AugmentConfig, BossBar, BossesConfig, BossKind, ControlHint, EnemySpawn, GameOverBanner, ShipModel, TitleBanner, WaveBanner} from "../../../generated/config";
import {ShipContactSystem} from "../../combat/combat";
import {augmentsOwned, effectivePicksOf, picksOf, shipLoadoutOf} from "../../augments/augments";
import {comboMultiplierOf} from "../../fx/feel";
import {bossKindAt, bossStatsOf, isBossWave} from "../../bosses/bosses";
import {difficultyAt, shipModelAt} from "../../flow/runOptions";
import {isNetworked} from "../../session";
import {HighScoreMode} from "../../progress/highScores";
import {gameOverScoreLines, NO_NEW_ENTRY, titleScoreLines} from "../../progress/highScoreText";
import {swarmProgressOf} from "../../progress/progress";
import {titleMenuOf, TitleScores} from "../title/titleMenu";
import {difficultySelectionLines, selectionPromptLines, shipSelectionLines, titleChoiceOf} from "../title/titleText";
import {lastInputDeviceOf} from "../../input/inputDevice";
import type {SwarmInputDevice} from "../../input/inputDevice";
import {augmentChoiceKeyFor, hintValuesFor} from "../../input/controlHints";
import {quitConfirmArmed} from "../../flow/quitConfirm";
import {ShipPreviewImages} from "../title/shipPreview";
import {screenRowsOf} from "../title/titleLogo";
import {SwarmArena} from "../../arena/arena";
import {fittedAugmentTagLine, fittedStatusRow} from "./statusLine";
import type {StatusSegments} from "./statusLine";

const UNSHOWN = -1;
const NO_TEXT = "";
const LINE_SEPARATOR = "\n";
const CHOICE_SEPARATOR = ",";
const BANNER_SHOWN = true;
const BANNER_HIDDEN = false;
const NOT_PICKED = 0;
const KEY_EFFECT_GAP = 2;
const NO_MAGAZINE = 0;
const NO_COMBO = 0;
const NO_REROLLS = 0;
const LAST_LIFE = 1;
const BLINK_PHASES = 2;
const MIN_AUGMENTS_PER_LINE = 1;
const SECONDS_DIGITS = 2;
const ZERO_DIGIT = "0";
const NO_INCOMING_LINE = "";
const NO_HIT_POINTS = 0;
const FULL_FRACTION = 1;
const CHOICES_KEY_SEPARATOR = "|";
const UNBOUNDED_COLUMNS = Number.POSITIVE_INFINITY;
const OWN_SHIP_ROWS = {read: {ship: Ship}, optional: {owner: GhostOwner}};
const BOSS_ROWS = {read: {boss: Boss, enemy: Enemy}};

type BannerKind = "none" | "title" | "wave" | "augmentChoice" | "gameOver";

interface RunNames {
    readonly ship: string;
    readonly difficulty: string;
}

function widestLength(lines: readonly string[]): number {
    let width = 0;
    for (const line of lines) width = Math.max(width, line.length);
    return width;
}

function controlLines(controls: readonly ControlHint[], keyColumns: number, values: HudValues): string[] {
    const rows = controls.map(control => ({keys: formatHudText(control.keys, values), effect: formatHudText(control.effect, values)})).filter(row => row.keys !== NO_TEXT);
    const columns = Math.max(keyColumns, widestLength(rows.map(row => row.keys)) + KEY_EFFECT_GAP);
    const lines = rows.map(row => row.keys.padEnd(columns) + row.effect);
    const width = widestLength(lines);
    return lines.map(line => line.padEnd(width));
}

function runTimeText(runTimeMs: number): string {
    const seconds = Math.floor(runTimeMs / MS_PER_SECOND);
    return `${Math.floor(seconds / SECONDS_PER_MINUTE)}:${String(seconds % SECONDS_PER_MINUTE).padStart(SECONDS_DIGITS, ZERO_DIGIT)}`;
}

function stateValues(state: SwarmState, pilot: string, names: RunNames): HudValues {
    return {
        pilot, score: state.score, wave: state.wave, lives: state.lives, bombs: state.bombs, kills: state.kills, bestCombo: state.bestCombo,
        time: runTimeText(state.runTimeMs), rerolls: state.rerolls, ship: names.ship, difficulty: names.difficulty,
    };
}

export function onLastLife(state: SwarmState): boolean {
    return state.lives === LAST_LIFE && (state.phase === SwarmPhase.Playing || state.phase === SwarmPhase.Choosing);
}

function titleLines(title: TitleBanner, values: HudValues, promptLines: readonly string[] | undefined, scoreLines: readonly string[] | undefined): string[] {
    const lines = scoreLines ?? controlLines(title.controls, title.controlKeyColumns, values);
    return promptLines === undefined ? [...lines] : [...lines, ...promptLines];
}

function promptLinesOf(promptLines: readonly string[], armedPromptLines: readonly string[], quitArmed: boolean, values: HudValues): string[] {
    return formatHudLines(quitArmed ? armedPromptLines : promptLines, values);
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

function gameOverLines(banner: GameOverBanner, augments: readonly AugmentConfig[], state: SwarmState, values: HudValues, scoreLines: readonly string[], promptLines: readonly string[]): string[] {
    const lines = formatHudLines(banner.lines, values);
    const owned = ownedAugmentTexts(banner.augmentFormat, augments, state.augmentPicks);
    lines.push(...formatHudLines(owned.length === 0 ? banner.noAugmentLines : banner.augmentLines, values));
    const perLine = Math.max(MIN_AUGMENTS_PER_LINE, banner.augmentsPerLine);
    for (let first = 0; first < owned.length; first += perLine) lines.push(owned.slice(first, first + perLine).join(banner.augmentSeparator));
    lines.push(...scoreLines);
    lines.push(...promptLines);
    return lines;
}

function augmentChoiceLines(swarmConfig: SwarmConfig, state: SwarmState, ownedPicks: readonly Int[], values: HudValues, device: SwarmInputDevice): string[] {
    const config = swarmConfig.hud, banner = config.augmentChoice, augments = swarmConfig.augments.list;
    const lines = [...formatHudLines(banner.lines, values), ...bombEarnedLines(config.wave, state, values)];
    state.augmentChoices.forEach((index, choice) => {
        const augment = augments[index];
        if (augment === undefined) return;
        const owned = picksOf(ownedPicks, index), key = augmentChoiceKeyFor(config.hints, device, choice);
        lines.push(...formatHudLines(banner.choiceLines, {...values, key, name: augment.name, upside: augment.upside, downside: augment.downside, owned}));
    });
    const rerollValues = {...values, skipBombs: swarmConfig.augments.skipBombs};
    lines.push(...formatHudLines(state.rerolls > NO_REROLLS ? banner.rerollLines : banner.noRerollLines, rerollValues));
    lines.push(...formatHudLines(banner.promptLines, values));
    return lines;
}

export class SwarmHudSystem extends System {
    private _hud = this.createEntityQuery([SwarmHud]);
    private _enemies = this.createEntityQuery([Enemy]);
    private _ships = this.createEntityQuery([Ship]);
    private _bosses = this.createEntityQuery([Boss, Enemy]);
    private _hudNode: Entity = NULL_ENTITY;
    private _status: Entity = NULL_ENTITY;
    private _stats: Entity = NULL_ENTITY;
    private _banner: Entity = NULL_ENTITY;
    private _bossBar: Entity = NULL_ENTITY;
    private _selection: Entity = NULL_ENTITY;
    private _shipText: Entity = NULL_ENTITY;
    private _difficultyText: Entity = NULL_ENTITY;
    private _promptText: Entity = NULL_ENTITY;
    private _shipPreview: Entity = NULL_ENTITY;
    private _selectionShown: boolean | undefined;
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
    private _shownDifficulty: string | undefined;
    private _shownMagazine = UNSHOWN;
    private _shownMagazineCapacity = UNSHOWN;
    private _shownAugmentsOwned = UNSHOWN;
    private _shownCombo = UNSHOWN;
    private _shownLastLife: boolean | undefined;
    private _shownColumns = UNSHOWN;
    private _statsValues: HudValues = {};
    private _lastLifeBlinkMs = 0;
    private _shownBanner: BannerKind | undefined;
    private _shownBannerWave = UNSHOWN;
    private _shownBannerPilot: string | undefined;
    private _shownBannerShip: string | undefined;
    private _shownBannerDifficulty: string | undefined;
    private _shownChoices = NO_TEXT;
    private _shownBannerDevice: SwarmInputDevice | undefined;
    private _localOwner = NO_GHOST_OWNER;
    private _localMagazine = NO_MAGAZINE;
    private _localModel = FIRST_SHIP_MODEL;
    private _ownedPicks: readonly Int[] = [];
    private _ownedPicksSource: readonly Int[] | undefined;
    private _ownedPicksModel: ShipModel | undefined;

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
        const options = this.world.resources.tryGet(SwarmRunOptions);
        const config = swarmConfig.hud, pilot = swarmConfig.pilotName;
        this.gatherLocalShip(options?.ship ?? FIRST_SHIP_MODEL);
        const model = shipModelAt(swarmConfig, this._localModel);
        this.refreshOwnedPicks(swarmConfig, state, model);
        const names: RunNames = {ship: model.name, difficulty: difficultyAt(swarmConfig, state.difficulty).name};
        this.refreshStatusRow(state, swarmConfig, pilot, names);
        this.refreshBanner(state, swarmConfig, pilot, names, options);
        this.refreshBossBar(state, swarmConfig);
    }

    private gatherLocalShip(fallbackModel: number): void {
        this._localOwner = localGhostOwnerOf(this.world);
        this._localMagazine = NO_MAGAZINE;
        this._localModel = fallbackModel;
        this._ships.stream(OWN_SHIP_ROWS).consume(({ship, owner}) => {
            if ((owner?.connectionId ?? NO_GHOST_OWNER) !== this._localOwner) return;
            this._localMagazine = ship.magazineShots;
            this._localModel = ship.model;
        });
    }

    private refreshOwnedPicks(swarmConfig: SwarmConfig, state: SwarmState, model: ShipModel): void {
        if (state.augmentPicks === this._ownedPicksSource && model === this._ownedPicksModel) return;
        this._ownedPicksSource = state.augmentPicks;
        this._ownedPicksModel = model;
        this._ownedPicks = effectivePicksOf(swarmConfig, state.augmentPicks, model);
    }

    private bindTo(hud: SwarmHud | undefined): void {
        const status = hud?.status ?? NULL_ENTITY, stats = hud?.stats ?? NULL_ENTITY, banner = hud?.banner ?? NULL_ENTITY, bossBar = hud?.bossBar ?? NULL_ENTITY;
        const selection = hud?.selection ?? NULL_ENTITY;
        this._hudNode = hud?.hud ?? NULL_ENTITY;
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
        if (banner !== this._banner || selection !== this._selection) {
            this._banner = banner;
            this._selection = selection;
            this._shipText = hud?.shipText ?? NULL_ENTITY;
            this._difficultyText = hud?.difficultyText ?? NULL_ENTITY;
            this._promptText = hud?.promptText ?? NULL_ENTITY;
            this._shipPreview = hud?.shipPreview ?? NULL_ENTITY;
            this._selectionShown = undefined;
            this._shownBanner = undefined;
        }
    }

    private hudColumns(uiScale: number): number {
        const size = this.world.entityManager.getComponent<UiSize>(this._hudNode, UiSize);
        if (size !== undefined && size.widthMode === UI_SIZE_MODES.fixed) return wholeColumnsIn(size.width);
        const arena = this.world.resources.tryGet(SwarmArena);
        return arena !== undefined && arena.viewIsOnScreen ? wholeColumnsIn(arena.view.widthUnits / uiScale) : UNBOUNDED_COLUMNS;
    }

    private refreshStatusRow(state: SwarmState, swarmConfig: SwarmConfig, pilot: string, names: RunNames): void {
        const config = swarmConfig.hud;
        const rateUpdated = this._fps.addFrame(this.world.time.frameDeltaTimeMs, config.statsRefreshMs);
        const capacity = shipLoadoutOf(this.world, this._localModel).magazineCapacity;
        const magazine = capacity > NO_MAGAZINE ? Math.floor(this._localMagazine) : NO_MAGAZINE;
        const owned = augmentsOwned(this._ownedPicks);
        const lastLife = onLastLife(state);
        this._lastLifeBlinkMs = lastLife ? this._lastLifeBlinkMs + this.world.time.deltaTimeMs : 0;
        const lastLifeShown = lastLife && Math.floor(this._lastLifeBlinkMs / config.lastLife.blinkIntervalMs) % BLINK_PHASES === 0;
        const columns = this.hudColumns(swarmConfig.uiScale);
        if (this._statsShown && !rateUpdated && state.phase === this._shownPhase && state.score === this._shownScore && state.wave === this._shownWave
            && state.lives === this._shownLives && state.bombs === this._shownBombs && pilot === this._shownPilot
            && names.difficulty === this._shownDifficulty && magazine === this._shownMagazine && capacity === this._shownMagazineCapacity
            && owned === this._shownAugmentsOwned && state.combo === this._shownCombo && lastLifeShown === this._shownLastLife && columns === this._shownColumns) return;
        if (rateUpdated || !this._statsShown) this._statsValues = {enemies: this._enemies.enabledEntityCount(), fps: Math.round(this._fps.perSecond)};
        this._statsShown = true;
        this._shownColumns = columns;
        this._shownPhase = state.phase;
        this._shownScore = state.score;
        this._shownWave = state.wave;
        this._shownLives = state.lives;
        this._shownBombs = state.bombs;
        this._shownPilot = pilot;
        this._shownDifficulty = names.difficulty;
        this._shownMagazine = magazine;
        this._shownMagazineCapacity = capacity;
        this._shownAugmentsOwned = owned;
        this._shownCombo = state.combo;
        this._shownLastLife = lastLifeShown;
        this.paint(this._status, lastLife ? config.lastLife.color : config.statusColor);
        if (state.phase === SwarmPhase.Title) {
            this.showText(this._status, NO_TEXT);
            this.showText(this._stats, NO_TEXT);
            return;
        }
        const multiplier = comboMultiplierOf(state.combo, swarmConfig.feel.combo);
        const values = {...stateValues(state, pilot, names), combo: state.combo, multiplier, magazine, capacity};
        const reserved: StatusSegments = {combo: true, magazine: capacity > NO_MAGAZINE, lastLife};
        const shown: StatusSegments = {combo: state.combo > NO_COMBO, magazine: capacity > NO_MAGAZINE, lastLife: lastLifeShown};
        const row = fittedStatusRow(config, values, reserved, shown, this._statsValues, columns);
        const lines = [row.status];
        const tagLine = fittedAugmentTagLine(config, swarmConfig.augments.list, this._ownedPicks, columns);
        if (tagLine !== NO_TEXT) lines.push(tagLine);
        this.showText(this._status, lines.join(LINE_SEPARATOR));
        this.showText(this._stats, row.stats);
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

    private choicesKeyOf(banner: BannerKind, state: SwarmState, swarmConfig: SwarmConfig, options: SwarmRunOptions | undefined): string {
        if (banner === "augmentChoice") {
            return [state.augmentChoices.join(CHOICE_SEPARATOR), augmentsOwned(this._ownedPicks), state.rerolls].join(CHOICES_KEY_SEPARATOR);
        }
        const revision = swarmProgressOf(this.world).revision, quitArmed = quitConfirmArmed(this.world);
        if (banner === "title") {
            if (options === undefined) return String(quitArmed);
            const menu = titleMenuOf(this.world);
            return [menu.ship, menu.difficulty, menu.scores, revision, this.titleTableRows(swarmConfig), quitArmed].join(CHOICES_KEY_SEPARATOR);
        }
        if (banner === "gameOver") return [revision, this.highScoreModeNow(), quitArmed].join(CHOICES_KEY_SEPARATOR);
        return NO_TEXT;
    }

    private highScoreModeNow(): HighScoreMode {
        return isNetworked(this.world) ? HighScoreMode.Coop : HighScoreMode.Solo;
    }

    private titleTableRows(swarmConfig: SwarmConfig): number {
        const scores = swarmConfig.hud.highScores;
        return screenRowsOf(this.world, swarmConfig.uiScale) >= scores.titleFullTableScreenRows ? scores.tableSize : scores.titleCompactRows;
    }

    private titleScores(swarmConfig: SwarmConfig, options: SwarmRunOptions | undefined, hints: HudValues): string[] | undefined {
        if (options === undefined) return undefined;
        const menu = titleMenuOf(this.world);
        if (menu.scores === TitleScores.Hidden) return undefined;
        const mode = menu.scores === TitleScores.Coop ? HighScoreMode.Coop : HighScoreMode.Solo;
        const book = swarmProgressOf(this.world).highScores, difficulty = difficultyAt(swarmConfig, menu.difficulty).name;
        return titleScoreLines(swarmConfig.hud.highScores, book, mode, difficulty, this.titleTableRows(swarmConfig), hints);
    }

    private gameOverScores(swarmConfig: SwarmConfig, difficulty: string): string[] {
        const progress = swarmProgressOf(this.world), mode = this.highScoreModeNow(), recorded = progress.newHighScore;
        const newEntry = recorded !== undefined && recorded.mode === mode && recorded.difficulty === difficulty ? recorded.rank : NO_NEW_ENTRY;
        return gameOverScoreLines(swarmConfig.hud.highScores, progress.highScores, mode, difficulty, newEntry);
    }

    private refreshBanner(state: SwarmState, swarmConfig: SwarmConfig, pilot: string, names: RunNames, options: SwarmRunOptions | undefined): void {
        const banner = this.bannerOf(state);
        const choices = this.choicesKeyOf(banner, state, swarmConfig, options), device = lastInputDeviceOf(this.world);
        if (banner === this._shownBanner && state.wave === this._shownBannerWave && pilot === this._shownBannerPilot && names.ship === this._shownBannerShip
            && names.difficulty === this._shownBannerDifficulty && choices === this._shownChoices && device === this._shownBannerDevice) return;
        this._shownBanner = banner;
        this._shownBannerWave = state.wave;
        this._shownBannerPilot = pilot;
        this._shownBannerShip = names.ship;
        this._shownBannerDifficulty = names.difficulty;
        this._shownChoices = choices;
        this._shownBannerDevice = device;
        const config = swarmConfig.hud, hints = hintValuesFor(config.hints, device), quitArmed = quitConfirmArmed(this.world);
        const values = {...hints, ...stateValues(state, pilot, names)};
        const showsSelection = banner === "title" && options !== undefined && this._selection !== NULL_ENTITY;
        switch (banner) {
            case "title": {
                const promptLines = showsSelection ? undefined : promptLinesOf(config.title.promptLines, config.quitConfirm.titlePromptLines, quitArmed, values);
                this.showBanner(config.title.color, titleLines(config.title, values, promptLines, this.titleScores(swarmConfig, options, hints)));
                if (showsSelection) this.showSelection(swarmConfig, hints, quitArmed);
                break;
            }
            case "wave":
                this.showBanner(config.wave.color, waveLines(config.wave, swarmConfig, state, values));
                break;
            case "augmentChoice":
                this.showBanner(config.augmentChoice.color, augmentChoiceLines(swarmConfig, state, this._ownedPicks, values, device));
                break;
            case "gameOver": {
                const promptLines = promptLinesOf(config.gameOver.promptLines, config.quitConfirm.gameOverPromptLines, quitArmed, values);
                this.showBanner(config.gameOver.color, gameOverLines(config.gameOver, swarmConfig.augments.list, state, values, this.gameOverScores(swarmConfig, names.difficulty), promptLines));
                break;
            }
            case "none":
                this.setBannerShown(BANNER_HIDDEN);
                break;
        }
        this.setSelectionShown(showsSelection);
    }

    private showSelection(swarmConfig: SwarmConfig, hints: HudValues, quitArmed: boolean): void {
        const title = swarmConfig.hud.title, choice = titleChoiceOf(this.world, swarmConfig);
        this.paint(this._shipText, choice.shipUnlocked ? title.color : title.lockedColor);
        this.showText(this._shipText, shipSelectionLines(swarmConfig, choice, hints).join(LINE_SEPARATOR));
        this.paint(this._difficultyText, choice.difficultyUnlocked ? title.color : title.lockedColor);
        this.showText(this._difficultyText, difficultySelectionLines(swarmConfig, choice, hints).join(LINE_SEPARATOR));
        this.paint(this._promptText, quitArmed || (choice.shipUnlocked && choice.difficultyUnlocked) ? title.color : title.lockedColor);
        this.showText(this._promptText, selectionPromptLines(swarmConfig, choice, hints, quitArmed).join(LINE_SEPARATOR));
        const preview = this.world.entityManager.getComponent<UiImage>(this._shipPreview, UiImage);
        if (preview === undefined) return;
        const sprite = shipModelAt(swarmConfig, choice.ship).sprite, tint = choice.shipUnlocked ? WHITE_RGB : title.lockedTint;
        const image = sprite === undefined ? undefined : this.world.resources.getOrCreate(ShipPreviewImages).enlargedOf(sprite, title.shipPreviewScale);
        if (preview.image !== image) preview.image = image;
        if (preview.tint !== tint) preview.tint = tint;
    }

    private setSelectionShown(shown: boolean): void {
        if (this._selection === NULL_ENTITY || shown === this._selectionShown) return;
        this._selectionShown = shown;
        commandBufferOf(this.world).setEnabledState(this._selection, shown);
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
