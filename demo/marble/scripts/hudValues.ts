import {Component} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {lastInputDeviceOf} from "@jsengine/engine/input";
import type {TextColor} from "@jsengine/engine/rendering";
import {formatHudText} from "@jsengine/engine/ui";
import {MarbleConfig, MarbleMarathon, MarbleMedal, MarbleState, MarbleUiStyle} from "../generated/resources";
import {MARBLE_CATEGORY} from "./components";
import {gemTotalOf} from "./gems";
import {LEVEL_NUMBER_OFFSET, secondsText} from "./levels";
import {bannerColorOf, bannerOf, marathonShownIn} from "./marbleHud";
import {runningFalls, runningTotalMs} from "./marathon";
import {marathonFirstLevel, marathonLevelCount} from "./marathonCourses";
import {marbleProgressOf, medalFor, medalTimeMs} from "./progress";

const NO_TEXT = "";
const NO_GEMS = 0;

export const HudValueKind = {
    Time: "time",
    Target: "target",
    TargetMedal: "targetMedal",
    LevelNumber: "levelNumber",
    LevelName: "levelName",
    Falls: "falls",
    Gems: "gems",
    GemIcon: "gemIcon",
    Banner: "banner",
} as const;

export type HudValueKind = typeof HudValueKind[keyof typeof HudValueKind];

export class HudValue extends Component {
    public static readonly category = MARBLE_CATEGORY;

    public value: HudValueKind = HudValueKind.Time;
}

export class HudBannerPill extends Component {
    public static readonly category = MARBLE_CATEGORY;
}

export class HudBesidePause extends Component {
    public static readonly category = MARBLE_CATEGORY;

    public x = 0;
    public xOnTouch = 0;
}

export class HudValues {
    public readonly texts = new Map<HudValueKind, string>();
    public readonly colors = new Map<HudValueKind, TextColor>();
    public targetMedal: MarbleMedal = MarbleMedal.None;
    public gemsFound = false;
    public inMarathon = false;
    private _signature = NO_TEXT;

    public read(world: World): void {
        const resources = world.resources, state = resources.get(MarbleState), config = resources.get(MarbleConfig), marathon = resources.tryGet(MarbleMarathon);
        const inMarathon = marathonShownIn(marathon, state), times = config.levels[state.levelIndex]?.medalTimes;
        this.inMarathon = inMarathon;
        this.texts.set(HudValueKind.Time, secondsText(state.elapsedMs));
        this.targetMedal = times === undefined || inMarathon ? MarbleMedal.None : medalFor(times, state.elapsedMs);
        const totalText = inMarathon ? secondsText(runningTotalMs(config, marathon, state)) : NO_TEXT;
        const falls = inMarathon ? runningFalls(config, marathon, state) : state.falls;
        this.readBanner(world, state, config);
        const signature = `${state.levelIndex} ${falls} ${state.gems} ${this.targetMedal} ${totalText}`;
        if (signature === this._signature) return;
        this._signature = signature;
        this.readLevel(resources.get(MarbleUiStyle), state, config, falls);
        const style = resources.get(MarbleUiStyle);
        if (inMarathon) this.readMarathon(style, state, config, marathon, totalText);
        else if (times !== undefined && this.targetMedal !== MarbleMedal.None) {
            this.texts.set(HudValueKind.Target, formatHudText(style.hud.targetText, {medal: config.medalNames[this.targetMedal], time: secondsText(medalTimeMs(times, this.targetMedal))}));
        } else this.texts.set(HudValueKind.Target, config.medalNames[MarbleMedal.None]);
    }

    private readBanner(world: World, state: MarbleState, config: MarbleConfig): void {
        this.texts.set(HudValueKind.Banner, bannerOf(state, config, lastInputDeviceOf(world), marbleProgressOf(world).data.records.size));
        this.colors.set(HudValueKind.Banner, bannerColorOf(state, config));
    }

    private readLevel(style: MarbleUiStyle, state: MarbleState, config: MarbleConfig, falls: number): void {
        const total = gemTotalOf(config, state.levelIndex), texts = this.texts;
        this.gemsFound = state.gems > NO_GEMS;
        texts.set(HudValueKind.LevelNumber, formatHudText(style.hud.levelText, {number: state.levelIndex + LEVEL_NUMBER_OFFSET}));
        texts.set(HudValueKind.LevelName, config.levels[state.levelIndex]?.name ?? NO_TEXT);
        texts.set(HudValueKind.Falls, formatHudText(style.hud.fallsText, {falls}));
        texts.set(HudValueKind.Gems, formatHudText(style.hud.gemsText, {gems: state.gems, total}));
        this.colors.set(HudValueKind.Gems, state.gems >= total ? config.hudPace.allGemsColor : style.button.text);
    }

    private readMarathon(style: MarbleUiStyle, state: MarbleState, config: MarbleConfig, marathon: MarbleMarathon, total: string): void {
        const level = state.levelIndex - marathonFirstLevel(config, marathon.setIndex) + LEVEL_NUMBER_OFFSET;
        this.texts.set(HudValueKind.LevelNumber, formatHudText(style.hud.marathonText, {level, count: marathonLevelCount(config, marathon.setIndex)}));
        this.texts.set(HudValueKind.Target, formatHudText(style.hud.marathonTotalText, {time: total}));
    }
}
