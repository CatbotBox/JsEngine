import {BeforeTranslationSystemGroup, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {MS_PER_SECOND} from "@jsengine/engine/math";
import {formatHudText, UiText} from "@jsengine/engine/ui";
import {MarbleConfig, MarbleMedal, MarbleState, TitlePanel} from "../generated/config";
import type {StatsTexts} from "../generated/config";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";
import {MarbleMenuAction, MarbleMenuButton, StatsLine, StatsValue} from "./menuComponents";
import {chosenMenuButton, MenuButtonFinder} from "./menus";
import {clearedLevelCount, gemCountTotal, levelsWithMedal, marbleProgressOf, mostGemsTotal} from "./progress";
import {backPressed} from "./resetConfirm";
import type {MarbleProgressData} from "./saveDocument";
import {TitlePanelControl} from "./titlePanels";
import {MarbleTitleSystem} from "./titleMenu";

const STATS_PREFAB_FIELD = "MarbleConfig.stats.prefab";
const SECONDS_PER_MINUTE = 60;
const MINUTES_PER_HOUR = 60;
const NO_HOURS = 0;
const NOTHING_SHOWN = -1;
const VALUE_ROWS = {read: {value: StatsValue}, write: {label: UiText}};

export function playTimeText(texts: StatsTexts, playTimeMs: number): string {
    const totalSeconds = Math.floor(playTimeMs / MS_PER_SECOND), totalMinutes = Math.floor(totalSeconds / SECONDS_PER_MINUTE);
    const hours = Math.floor(totalMinutes / MINUTES_PER_HOUR), minutes = totalMinutes % MINUTES_PER_HOUR, seconds = totalSeconds % SECONDS_PER_MINUTE;
    return hours > NO_HOURS ? formatHudText(texts.hoursText, {hours, minutes}) : formatHudText(texts.minutesText, {minutes, seconds});
}

export function statsValueText(config: MarbleConfig, progress: MarbleProgressData, line: StatsLine): string {
    const texts = config.stats.texts, stats = progress.stats;
    switch (line) {
        case StatsLine.PlayTime:
            return playTimeText(texts, stats.playTimeMs);
        case StatsLine.Falls:
            return formatHudText(texts.countText, {count: stats.falls});
        case StatsLine.LevelsCleared:
            return formatHudText(texts.outOfText, {count: clearedLevelCount(config, progress), total: config.levels.length});
        case StatsLine.Medals:
            return formatHudText(texts.medalsText, {
                gold: levelsWithMedal(config, progress, MarbleMedal.Gold),
                silver: levelsWithMedal(config, progress, MarbleMedal.Silver),
                bronze: levelsWithMedal(config, progress, MarbleMedal.Bronze),
            });
        case StatsLine.Gems:
            return formatHudText(texts.outOfText, {count: mostGemsTotal(config, progress), total: gemCountTotal(config)});
        case StatsLine.Marathons:
            return formatHudText(texts.countText, {count: stats.marathonsFinished});
        case StatsLine.Runs:
            return formatHudText(texts.countText, {count: stats.runCount});
    }
}

export class MarbleStatsSystem extends System {
    private readonly _buttons = this.createEntityQuery([MarbleMenuButton]);
    private readonly _values = this.createEntityQuery([StatsValue, UiText]);
    private readonly _control = new TitlePanelControl({
        kind: TitlePanel.Stats,
        openAction: MarbleMenuAction.OpenStats,
        prefabField: STATS_PREFAB_FIELD,
        prefabOf: config => config.stats.prefab,
    }, new MenuButtonFinder(this._buttons));
    private _actions!: ProjectInputActions;
    private _config!: MarbleConfig;
    private _progress!: MarbleProgressData;
    private _shownRevision = NOTHING_SHOWN;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [MarbleTitleSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleState);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const state = this.world.resources.get(MarbleState), input = this.world.resources.get(Input), actions = this._actions;
        if (!this._control.isOpen) {
            if (this._control.openWhenChosen(this.world, state, input, actions.menuConfirm)) this._shownRevision = NOTHING_SHOWN;
            return;
        }
        if (!this._control.ready(this.world, state)) return;
        if (backPressed(input, actions) || chosenMenuButton(this.world, input, actions.menuConfirm)?.action === MarbleMenuAction.ClosePanel) {
            this._control.closeWithSound(this.world, state);
            return;
        }
        this._control.navigate(this.world, input, actions);
        this.refresh();
    }

    private refresh(): void {
        const progress = marbleProgressOf(this.world);
        if (progress.revision === this._shownRevision) return;
        this._shownRevision = progress.revision;
        this._config = this.world.resources.get(MarbleConfig);
        this._progress = progress.data;
        this._values.stream(VALUE_ROWS).consume(this.showValue);
    }

    private readonly showValue = ({value, label}: {value: Readonly<Pick<StatsValue, "line">>; label: UiText}): typeof Unchanged | undefined => {
        const text = statsValueText(this._config, this._progress, value.line);
        if (label.text === text) return Unchanged;
        label.text = text;
        return undefined;
    };
}
