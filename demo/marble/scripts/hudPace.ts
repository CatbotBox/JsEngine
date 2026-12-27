import {commandBufferOf, NULL_ENTITY, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {TextColor} from "@jsengine/engine/rendering";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {destroyWithDescendants} from "@jsengine/engine/translation";
import {formatHudText, UI_LOOKS, uiLookOf, UiOffset, UiRect, UiText} from "@jsengine/engine/ui";
import {GemCountText, MedalPaceText, StatusText} from "./components";
import {GemPickupSystem, gemTotalOf} from "./gems";
import {secondsText} from "./levels";
import {marathonRunning} from "./marathon";
import {MarbleHudSystem} from "./marbleHud";
import {medalFor, medalTimeMs} from "./progress";
import {MARBLE_CONFIG_FILE} from "./sceneFlow";
import {MarbleConfig, MarbleMedal, MarblePhase, MarbleState} from "../generated/config";

const HUD_PACE_PREFAB_FIELD = "MarbleConfig.hudPace.prefab";
const NO_TEXT = "";
const NO_GEMS = 0;
const NO_TARGET_MS = 0;
const NO_COLUMNS = 0;
const STATUS_ROWS = {read: {offset: UiOffset, rect: UiRect}};
const GEM_ROWS = {write: {label: UiText, offset: UiOffset}};
const PACE_ROWS = {write: {label: UiText}};

export class MarbleHudPaceSystem extends System {
    private readonly statuses = this.createEntityQuery([StatusText, UiOffset, UiRect]);
    private readonly gemCounts = this.createEntityQuery([GemCountText, UiText, UiOffset]);
    private readonly paces = this.createEntityQuery([MedalPaceText, UiText]);
    private _labels: Entity = NULL_ENTITY;
    private _statusEndColumn = NO_COLUMNS;
    private _gems = NO_GEMS;
    private _gemTotal = NO_GEMS;
    private _gemsText = NO_TEXT;
    private _gemsColor: TextColor = TextColor.DEFAULT;
    private _gemsColumn = NO_COLUMNS;
    private _paceMedal: MarbleMedal = MarbleMedal.None;
    private _paceTargetMs = NO_TARGET_MS;
    private _paceText = NO_TEXT;
    private _paceColor: TextColor = TextColor.DEFAULT;

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [MarbleHudSystem, GemPickupSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleState);
    }

    onUpdate(): void {
        if (uiLookOf(this.world) === UI_LOOKS.window) return;
        const config = this.world.resources.get(MarbleConfig), state = this.world.resources.get(MarbleState);
        if (state.phase === MarblePhase.Title) this.removeLabels();
        if (state.phase !== MarblePhase.Playing && state.phase !== MarblePhase.Won) return;
        if (!this.world.entityManager.exists(this._labels)) {
            const prefab = requirePrefab(config.hudPace.prefab, HUD_PACE_PREFAB_FIELD, MARBLE_CONFIG_FILE);
            this._labels = this.world.resources.get(PrefabSpawner).spawn(commandBufferOf(this.world), prefab).root;
            return;
        }
        this.chooseGems(state, config);
        this.choosePace(state, config);
        this.statuses.stream(STATUS_ROWS).consume(this.measureStatus);
        this._gemsColumn = this._statusEndColumn + config.hudPace.gemsGapColumns;
        this.gemCounts.stream(GEM_ROWS).consume(this.writeGems);
        this.paces.stream(PACE_ROWS).consume(this.writePace);
    }

    private removeLabels(): void {
        if (this.world.entityManager.exists(this._labels)) destroyWithDescendants(this.world, commandBufferOf(this.world), this._labels);
        this._labels = NULL_ENTITY;
    }

    private chooseGems(state: MarbleState, config: MarbleConfig): void {
        const total = gemTotalOf(config, state.levelIndex);
        this._gemsColor = total > NO_GEMS && state.gems >= total ? config.hudPace.allGemsColor : TextColor.BRIGHT_WHITE;
        if (this._gems === state.gems && this._gemTotal === total) return;
        this._gems = state.gems;
        this._gemTotal = total;
        this._gemsText = total === NO_GEMS ? NO_TEXT : formatHudText(config.hudPace.gemsText, {gems: state.gems, total});
    }

    private choosePace(state: MarbleState, config: MarbleConfig): void {
        const times = config.levels[state.levelIndex]?.medalTimes;
        const medal = times === undefined || marathonRunning(this.world) ? MarbleMedal.None : medalFor(times, state.elapsedMs);
        const targetMs = times === undefined || medal === MarbleMedal.None ? NO_TARGET_MS : medalTimeMs(times, medal);
        this._paceColor = config.medalColors[medal];
        if (this._paceMedal === medal && this._paceTargetMs === targetMs) return;
        this._paceMedal = medal;
        this._paceTargetMs = targetMs;
        this._paceText = medal === MarbleMedal.None ? NO_TEXT : formatHudText(config.hudPace.paceText, {medal: config.medalNames[medal], time: secondsText(targetMs)});
    }

    private readonly measureStatus = ({offset, rect}: {offset: Readonly<Pick<UiOffset, "x">>; rect: Readonly<Pick<UiRect, "width">>}): void => {
        this._statusEndColumn = offset.x + rect.width;
    };

    private readonly writeGems = ({label, offset}: {label: UiText; offset: UiOffset}): typeof Unchanged | undefined => {
        if (label.text === this._gemsText && label.foreground === this._gemsColor && offset.x === this._gemsColumn) return Unchanged;
        label.text = this._gemsText;
        label.foreground = this._gemsColor;
        offset.x = this._gemsColumn;
        return undefined;
    };

    private readonly writePace = ({label}: {label: UiText}): typeof Unchanged | undefined => {
        if (label.text === this._paceText && label.foreground === this._paceColor) return Unchanged;
        label.text = this._paceText;
        label.foreground = this._paceColor;
        return undefined;
    };
}
