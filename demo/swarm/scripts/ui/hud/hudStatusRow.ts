import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, EntityQuery, World} from "@jsengine/engine/core";
import {FrameRate} from "@jsengine/engine/datatypes";
import type {HudValues} from "@jsengine/engine/ui";
import type {Enemy} from "../../enemies/enemyComponents";
import {SwarmPhase} from "../../../generated/config";
import {augmentsOwned} from "../../augments/augmentPicks";
import {shipLoadoutOf} from "../../augments/shipLoadouts";
import {comboMultiplierOf} from "../../fx/killScoring";
import {fittedAugmentTagLine, fittedStatusRow} from "./statusLine";
import type {StatusSegments} from "./statusLine";
import {onLastLife, stateValues} from "./hudValues";
import type {HudFrame} from "./hudValues";
import {paintLabel, showLabelText} from "./hudLabels";

const UNSHOWN = -1;
const NO_TEXT = "";
const LINE_SEPARATOR = "\n";
const NO_MAGAZINE = 0;
const NO_COMBO = 0;
const BLINK_PHASES = 2;

export class HudStatusRow {
    private _status: Entity = NULL_ENTITY;
    private _stats: Entity = NULL_ENTITY;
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
    private _shownCustomRun: boolean | undefined;
    private _shownFps: boolean | undefined;
    private _shownColumns = UNSHOWN;
    private _statsValues: HudValues = {};
    private _lastLifeBlinkMs = 0;

    public bindTo(status: Entity, stats: Entity): void {
        if (status !== this._status) {
            this._status = status;
            this._shownPhase = undefined;
        }
        if (stats !== this._stats) {
            this._stats = stats;
            this._statsShown = false;
        }
    }

    public refresh(world: World, frame: HudFrame, enemies: EntityQuery<(typeof Enemy)[], []>, columns: number): void {
        const state = frame.state, swarmConfig = frame.swarmConfig, pilot = frame.pilot, names = frame.names, config = swarmConfig.hud;
        const rateUpdated = this._fps.addFrame(world.time.frameDeltaTimeMs, config.statsRefreshMs);
        const capacity = shipLoadoutOf(world, frame.localModel).magazineCapacity;
        const magazine = capacity > NO_MAGAZINE ? Math.floor(frame.localMagazine) : NO_MAGAZINE;
        const owned = augmentsOwned(frame.ownedPicks);
        const lastLife = onLastLife(state);
        this._lastLifeBlinkMs = lastLife ? this._lastLifeBlinkMs + world.time.deltaTimeMs : 0;
        const lastLifeShown = lastLife && Math.floor(this._lastLifeBlinkMs / config.lastLife.blinkIntervalMs) % BLINK_PHASES === 0;
        if (this._statsShown && !rateUpdated && state.phase === this._shownPhase && state.score === this._shownScore && state.wave === this._shownWave
            && state.lives === this._shownLives && state.bombs === this._shownBombs && pilot === this._shownPilot
            && names.difficulty === this._shownDifficulty && magazine === this._shownMagazine && capacity === this._shownMagazineCapacity
            && owned === this._shownAugmentsOwned && state.combo === this._shownCombo && lastLifeShown === this._shownLastLife && state.customRun === this._shownCustomRun
            && swarmConfig.showFps === this._shownFps && columns === this._shownColumns) return;
        if (rateUpdated || !this._statsShown) this._statsValues = {enemies: enemies.enabledEntityCount(), fps: Math.round(this._fps.perSecond)};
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
        this._shownCustomRun = state.customRun;
        this._shownFps = swarmConfig.showFps;
        paintLabel(world, this._status, lastLife ? config.lastLife.color : config.statusColor);
        if (state.phase === SwarmPhase.Title) {
            showLabelText(world, this._status, NO_TEXT);
            showLabelText(world, this._stats, NO_TEXT);
            return;
        }
        const multiplier = comboMultiplierOf(state.combo, swarmConfig.feel.combo);
        const values = {...stateValues(state, pilot, names), combo: state.combo, multiplier, magazine, capacity};
        const customRun = state.customRun;
        const reserved: StatusSegments = {combo: true, magazine: capacity > NO_MAGAZINE, lastLife, customRun};
        const shown: StatusSegments = {combo: state.combo > NO_COMBO, magazine: capacity > NO_MAGAZINE, lastLife: lastLifeShown, customRun};
        const statsFormats = swarmConfig.showFps ? config.fpsStatsFormats : config.statsFormats;
        const row = fittedStatusRow(config, values, reserved, shown, statsFormats, this._statsValues, columns);
        const lines = [row.status];
        const tagLine = fittedAugmentTagLine(config, swarmConfig.augments.list, frame.ownedPicks, columns);
        if (tagLine !== NO_TEXT) lines.push(tagLine);
        showLabelText(world, this._status, lines.join(LINE_SEPARATOR));
        showLabelText(world, this._stats, row.stats);
    }
}
