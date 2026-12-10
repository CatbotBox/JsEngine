import {System, Unchanged} from "@jsengine/engine/core";
import type {Component, ComponentCtor, EntityQuery, SystemCtor} from "@jsengine/engine/core";
import {lastInputDeviceOf} from "@jsengine/engine/input";
import type {InputDevice} from "@jsengine/engine/input";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import type {TextColor} from "@jsengine/engine/rendering";
import {formatHudText, UiText} from "@jsengine/engine/ui";
import type {HudValues} from "@jsengine/engine/ui";
import {BannerText, StatusText} from "./components";
import {hintTextFor} from "./controlHints";
import {gemTotalOf} from "./gems";
import {LEVEL_NUMBER_OFFSET, secondsText} from "./levels";
import {MarbleFlowSystem} from "./marbleFlow";
import {runningFalls, runningTotalMs} from "./marathon";
import {MarathonStatusText} from "./menuComponents";
import {BannerTone, MarbleConfig, MarbleMarathon, MarblePhase, MarbleState} from "../generated/config";

const NO_BANNER = "";
const NO_TIME_MS = 0;
const UNNAMED_LEVEL = "";
const CELEBRATION_OVER_MS = 0;

function showText<IncSpec extends readonly ComponentCtor<Component>[]>(query: EntityQuery<IncSpec>, text: string): void {
    query.stream({write: {label: UiText}}).consume(row => {
        if (row.label.text === text) return Unchanged;
        row.label.text = text;
    });
}

function showBanner<IncSpec extends readonly ComponentCtor<Component>[]>(query: EntityQuery<IncSpec>, text: string, color: TextColor): void {
    query.stream({write: {label: UiText}}).consume(row => {
        if (row.label.text === text && row.label.foreground === color) return Unchanged;
        row.label.text = text;
        row.label.foreground = color;
    });
}

function finishSplitShown(state: MarbleState): boolean {
    return state.phase === MarblePhase.Won && state.celebrationRemainingMs > CELEBRATION_OVER_MS && state.bannerTone !== BannerTone.Plain;
}

function bannerColorOf(state: MarbleState, config: MarbleConfig): TextColor {
    if (state.bannerTone === BannerTone.Ahead) return config.ghostRace.aheadColor;
    return state.bannerTone === BannerTone.Behind ? config.ghostRace.behindColor : config.bannerColor;
}

function bannerOf(state: MarbleState, config: MarbleConfig, device: InputDevice): string {
    if (finishSplitShown(state)) return state.bannerRemainingMs > NO_TIME_MS ? state.bannerText : NO_BANNER;
    if (state.phase !== MarblePhase.Playing || state.paused) return NO_BANNER;
    if (state.bannerRemainingMs > NO_TIME_MS) return state.bannerText;
    return state.elapsedMs === NO_TIME_MS ? hintTextFor(config.hints.start, device) : NO_BANNER;
}

function marathonStatusOf(marathonOrNone: MarbleMarathon | undefined, state: MarbleState, config: MarbleConfig): string {
    if (marathonOrNone === undefined || !marathonOrNone.active || (state.phase !== MarblePhase.Playing && state.phase !== MarblePhase.Won)) return NO_BANNER;
    return formatHudText(config.marathon.texts.hudText, {
        level: state.levelIndex + LEVEL_NUMBER_OFFSET,
        count: config.levels.length,
        time: secondsText(runningTotalMs(marathonOrNone, state)),
        falls: runningFalls(marathonOrNone, state),
    });
}

function levelLabelOf(state: MarbleState, config: MarbleConfig): string {
    const name = config.levels[state.levelIndex]?.name ?? UNNAMED_LEVEL;
    return formatHudText(config.levelText, {number: state.levelIndex + LEVEL_NUMBER_OFFSET, name});
}

export class MarbleHudSystem extends System {
    private readonly statuses = this.createEntityQuery([StatusText, UiText]);
    private readonly banners = this.createEntityQuery([BannerText, UiText]);
    private readonly marathonStatuses = this.createEntityQuery([MarathonStatusText, UiText]);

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
        const values: HudValues = {level: levelLabelOf(state, config), time: secondsText(state.elapsedMs), falls: state.falls, gems: state.gems, total: gemTotalOf(config, state.levelIndex)};
        showText(this.statuses, formatHudText(config.statusText, values));
        showBanner(this.banners, bannerOf(state, config, lastInputDeviceOf(this.world)), bannerColorOf(state, config));
        showText(this.marathonStatuses, marathonStatusOf(this.world.resources.tryGet(MarbleMarathon), state, config));
    }
}
