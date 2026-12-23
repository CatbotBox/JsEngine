import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, EntityQuery, World} from "@jsengine/engine/core";
import {FrameRate} from "@jsengine/engine/datatypes";
import {UiOffset} from "@jsengine/engine/ui";
import type {HudValues} from "@jsengine/engine/ui";
import type {Enemy} from "../../enemies/enemyComponents";
import {SwarmPhase} from "../../../generated/config";
import {augmentsOwned} from "../../augments/augmentPicks";
import {shipLoadoutOf} from "../../augments/shipLoadouts";
import {comboMultiplierOf} from "../../fx/killScoring";
import {isPlayPhase} from "../../session";
import {drawsInCells} from "../look/uiSpace";
import {ChangeWatch} from "./changeWatch";
import type {SwarmHud, SwarmHudVitals} from "./hudComponents";
import {fittedAugmentTagLine, fittedStatusRow} from "./statusLine";
import type {StatusSegments} from "./statusLine";
import {onLastLife, stateValues} from "./hudValues";
import type {HudFrame} from "./hudValues";
import {paintLabel, showLabelText} from "./hudLabels";
import {HudVitalsView} from "./hudVitals";

const NO_TEXT = "";
const LINE_SEPARATOR = "\n";
const NO_MAGAZINE = 0;
const NO_COMBO = 0;
const BLINK_PHASES = 2;
const STATUS_TEXT_ROWS = 2;
const NO_STATUS_TEXT_ROWS = 0.25;

export class HudStatusRow {
    private _status: Entity = NULL_ENTITY;
    private _stats: Entity = NULL_ENTITY;
    private _centre: Entity = NULL_ENTITY;
    private _vitals: SwarmHudVitals | undefined;
    private readonly _view = new HudVitalsView();
    private readonly _watch = new ChangeWatch();
    private readonly _fps = new FrameRate();
    private _statsValues: HudValues | undefined;
    private _lastLifeBlinkMs = 0;

    public bindTo(hud: SwarmHud | undefined, vitals: SwarmHudVitals | undefined): void {
        const status = hud?.status ?? NULL_ENTITY;
        this._vitals = vitals;
        if (status === this._status) return;
        this._status = status;
        this._stats = hud?.stats ?? NULL_ENTITY;
        this._centre = hud?.centre ?? NULL_ENTITY;
        this._watch.forget();
        this._view.forget();
    }

    public refresh(world: World, frame: HudFrame, enemies: EntityQuery<(typeof Enemy)[], []>, columns: number): void {
        const state = frame.state, swarmConfig = frame.swarmConfig, names = frame.names, config = swarmConfig.hud, watch = this._watch, inCells = drawsInCells(world);
        const rateUpdated = this._fps.addFrame(world.time.frameDeltaTimeMs, config.statsRefreshMs);
        const capacity = shipLoadoutOf(world, frame.localModel).magazineCapacity, carriesMagazine = capacity > NO_MAGAZINE;
        const magazine = carriesMagazine ? Math.floor(frame.localMagazine) : NO_MAGAZINE;
        const lastLife = onLastLife(state);
        this._lastLifeBlinkMs = lastLife ? this._lastLifeBlinkMs + world.time.deltaTimeMs : 0;
        const lastLifeShown = lastLife && Math.floor(this._lastLifeBlinkMs / config.lastLife.blinkIntervalMs) % BLINK_PHASES === 0;
        if (rateUpdated || this._statsValues === undefined) this._statsValues = {enemies: enemies.enabledEntityCount(), fps: Math.round(this._fps.perSecond)};
        watch.see(this._statsValues);
        watch.see(state.phase);
        watch.see(state.score);
        watch.see(state.wave);
        watch.see(state.lives);
        watch.see(state.bombs);
        watch.see(frame.pilot);
        watch.see(names.difficulty);
        watch.see(magazine);
        watch.see(capacity);
        watch.see(augmentsOwned(frame.ownedPicks));
        watch.see(state.combo);
        watch.see(lastLifeShown);
        watch.see(state.customRun);
        watch.see(swarmConfig.showFps);
        watch.see(columns);
        watch.see(inCells);
        if (!watch.takeChanged()) return;
        this.placeCentre(world, inCells);
        if (this._vitals !== undefined) this._view.setShown(world, this._vitals, !inCells && isPlayPhase(state.phase));
        const multiplier = comboMultiplierOf(state.combo, swarmConfig.feel.combo), customRun = state.customRun;
        const values = {...stateValues(state, frame.pilot, names), ...this._statsValues, combo: state.combo, multiplier, magazine, capacity};
        const shown: StatusSegments = {combo: state.combo > NO_COMBO, magazine: carriesMagazine, lastLife: lastLifeShown, customRun};
        const tagLineWithin = (fitting: number): string => fittedAugmentTagLine(config, swarmConfig.augments.list, frame.ownedPicks, fitting);
        const showsRow = state.phase !== SwarmPhase.Title && (inCells || this._vitals === undefined);
        const reserved: StatusSegments = {combo: true, magazine: carriesMagazine, lastLife, customRun};
        const statsFormats = swarmConfig.showFps ? config.fpsStatsFormats : config.statsFormats;
        const row = showsRow ? fittedStatusRow(config, values, reserved, shown, statsFormats, this._statsValues, columns) : undefined;
        paintLabel(world, this._status, lastLife ? config.lastLife.color : config.statusColor);
        showLabelText(world, this._status, row === undefined ? NO_TEXT : [row.status, tagLineWithin(columns)].filter(line => line !== NO_TEXT).join(LINE_SEPARATOR));
        showLabelText(world, this._stats, row?.stats ?? NO_TEXT);
        if (this._vitals !== undefined && row === undefined) this._view.show(world, this._vitals, config, {values, shown, onLastLife: lastLife, showsFps: swarmConfig.showFps, columns, tagLineWithin});
    }

    private placeCentre(world: World, inCells: boolean): void {
        const offset = world.entityManager.getComponent<UiOffset>(this._centre, UiOffset), y = inCells ? STATUS_TEXT_ROWS : NO_STATUS_TEXT_ROWS;
        if (offset !== undefined && offset.y !== y) offset.y = y;
    }
}
