import {ENTITIES_INCLUDING_DISABLED, System, Unchanged} from "@jsengine/engine/core";
import type {Component, ComponentCtor, EntityQuery, SystemCtor} from "@jsengine/engine/core";
import {hintTextFor, lastInputDeviceOf} from "@jsengine/engine/input";
import type {InputDevice} from "@jsengine/engine/input";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {TextColor} from "@jsengine/engine/rendering";
import {formatHudText, showUiNode, UI_LOOKS, uiLookOf, UiText} from "@jsengine/engine/ui";
import {BannerText, HelpText, StatusText} from "./components";
import {FIRST_LEVEL_INDEX, LEVEL_NUMBER_OFFSET, secondsText} from "./levels";
import {MarbleFlowSystem} from "./marbleFlow";
import {runningFalls, runningTotalMs} from "./marathon";
import {marathonFirstLevel, marathonLevelCount} from "./marathonCourses";
import {MarathonStatusText} from "./menuComponents";
import {marbleProgressOf} from "./progress";
import {BannerTone, MarbleConfig, MarbleMarathon, MarblePhase, MarbleState} from "../generated/config";

const NO_BANNER = "";
const NO_TIME_MS = 0;
const UNNAMED_LEVEL = "";
const CELEBRATION_OVER_MS = 0;
const NO_COUNT = 0;
const NO_TEXT = "";
const NO_LEVEL = -1;
const HELP_ROWS = {read: {help: HelpText}};
const LABEL_ROWS = {write: {label: UiText}};

type StatusValues = {
    level: string;
    time: string;
    falls: number;
};

type MarathonValues = {
    level: number;
    count: number;
    time: string;
    falls: number;
};

function finishSplitShown(state: MarbleState): boolean {
    return state.phase === MarblePhase.Won && state.celebrationRemainingMs > CELEBRATION_OVER_MS && state.bannerTone !== BannerTone.Plain;
}

export function bannerColorOf(state: MarbleState, config: MarbleConfig): TextColor {
    if (state.bannerTone === BannerTone.Ahead) return config.ghostRace.aheadColor;
    return state.bannerTone === BannerTone.Behind ? config.ghostRace.behindColor : config.bannerColor;
}

function openingLineOf(state: MarbleState, config: MarbleConfig, device: InputDevice, clearedLevels: number): string {
    if (state.levelIndex === FIRST_LEVEL_INDEX || clearedLevels === NO_COUNT) return hintTextFor(config.hints.start, device);
    return config.levels[state.levelIndex]?.intro ?? NO_BANNER;
}

export function bannerOf(state: MarbleState, config: MarbleConfig, device: InputDevice, clearedLevels: number): string {
    if (finishSplitShown(state)) return state.bannerRemainingMs > NO_TIME_MS ? state.bannerText : NO_BANNER;
    if (state.phase !== MarblePhase.Playing || state.paused) return NO_BANNER;
    if (state.bannerRemainingMs > NO_TIME_MS) return state.bannerText;
    return state.elapsedMs === NO_TIME_MS ? openingLineOf(state, config, device, clearedLevels) : NO_BANNER;
}

export function marathonShownIn(marathonOrNone: MarbleMarathon | undefined, state: MarbleState): marathonOrNone is MarbleMarathon {
    return marathonOrNone !== undefined && marathonOrNone.active && (state.phase === MarblePhase.Playing || state.phase === MarblePhase.Won);
}

function levelLabelOf(state: MarbleState, config: MarbleConfig): string {
    const name = config.levels[state.levelIndex]?.name ?? UNNAMED_LEVEL;
    return formatHudText(config.levelText, {number: state.levelIndex + LEVEL_NUMBER_OFFSET, name});
}

interface LabelRow {
    readonly label: UiText;
}

export class MarbleHudSystem extends System {
    private readonly statuses = this.createEntityQuery([StatusText, UiText]);
    private readonly helps = this.createEntityQuery([HelpText]);
    private readonly banners = this.createEntityQuery([BannerText, UiText]);
    private readonly marathonStatuses = this.createEntityQuery([MarathonStatusText, UiText]);
    private readonly statusValues: StatusValues = {level: UNNAMED_LEVEL, time: NO_TEXT, falls: NO_COUNT};
    private readonly marathonValues: MarathonValues = {level: NO_COUNT, count: NO_COUNT, time: NO_TEXT, falls: NO_COUNT};
    private _statusFormat = NO_TEXT;
    private _statusLevelIndex = NO_LEVEL;
    private _statusText = NO_TEXT;
    private _marathonFormat = NO_TEXT;
    private _marathonText = NO_TEXT;
    private _text = NO_TEXT;
    private _color: TextColor = TextColor.DEFAULT;

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [MarbleFlowSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleState);
    }

    onUpdate(): void {
        const config = this.world.resources.get(MarbleConfig), state = this.world.resources.get(MarbleState);
        this.showHelp(state.phase === MarblePhase.Playing && !state.paused);
        if (uiLookOf(this.world) === UI_LOOKS.window) return;
        this.write(this.statuses, this.statusTextOf(state, config), TextColor.DEFAULT, this.writeText);
        const clearedLevels = marbleProgressOf(this.world).data.records.size;
        this.write(this.banners, bannerOf(state, config, lastInputDeviceOf(this.world), clearedLevels), bannerColorOf(state, config), this.writeBanner);
        this.write(this.marathonStatuses, this.marathonTextOf(this.world.resources.tryGet(MarbleMarathon), state, config), TextColor.DEFAULT, this.writeText);
    }

    private showHelp(shown: boolean): void {
        this.helps.stream(HELP_ROWS, ENTITIES_INCLUDING_DISABLED).consume(({entity}) => showUiNode(this.world, entity, shown));
    }

    private statusTextOf(state: MarbleState, config: MarbleConfig): string {
        const values = this.statusValues, time = secondsText(state.elapsedMs);
        if (this._statusFormat === config.statusText && this._statusLevelIndex === state.levelIndex && values.time === time && values.falls === state.falls) return this._statusText;
        this._statusFormat = config.statusText;
        this._statusLevelIndex = state.levelIndex;
        values.level = levelLabelOf(state, config);
        values.time = time;
        values.falls = state.falls;
        this._statusText = formatHudText(config.statusText, values);
        return this._statusText;
    }

    private marathonTextOf(marathonOrNone: MarbleMarathon | undefined, state: MarbleState, config: MarbleConfig): string {
        if (!marathonShownIn(marathonOrNone, state)) return NO_BANNER;
        const values = this.marathonValues, format = config.marathon.texts.hudText, level = state.levelIndex - marathonFirstLevel(config, marathonOrNone.setIndex) + LEVEL_NUMBER_OFFSET;
        const time = secondsText(runningTotalMs(config, marathonOrNone, state)), falls = runningFalls(config, marathonOrNone, state), count = marathonLevelCount(config, marathonOrNone.setIndex);
        if (this._marathonFormat === format && values.level === level && values.count === count && values.time === time && values.falls === falls) return this._marathonText;
        this._marathonFormat = format;
        values.level = level;
        values.count = count;
        values.time = time;
        values.falls = falls;
        this._marathonText = formatHudText(format, values);
        return this._marathonText;
    }

    private write<IncSpec extends readonly ComponentCtor<Component>[]>(query: EntityQuery<IncSpec>, text: string, color: TextColor, writer: (row: LabelRow) => typeof Unchanged | undefined): void {
        this._text = text;
        this._color = color;
        query.stream(LABEL_ROWS).consume(writer);
    }

    private readonly writeText = ({label}: LabelRow): typeof Unchanged | undefined => {
        if (label.text === this._text) return Unchanged;
        label.text = this._text;
        return undefined;
    };

    private readonly writeBanner = ({label}: LabelRow): typeof Unchanged | undefined => {
        if (label.text === this._text && label.foreground === this._color) return Unchanged;
        label.text = this._text;
        label.foreground = this._color;
        return undefined;
    };
}
