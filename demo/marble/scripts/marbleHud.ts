import {System, Unchanged} from "@jsengine/engine/core";
import type {Component, ComponentCtor, EntityQuery} from "@jsengine/engine/core";
import {MS_PER_SECOND} from "@jsengine/engine/math";
import {formatHudText, UiText} from "@jsengine/engine/ui";
import type {HudValues} from "@jsengine/engine/ui";
import {BannerText, StatusText} from "./components";
import {isLastLevel} from "./levels";
import {MarbleConfig, MarblePhase, MarbleState} from "../generated/config";

const TIME_DECIMALS = 1;
const NO_BANNER = "";
const NO_TIME_MS = 0;
const LEVEL_NUMBER_OFFSET = 1;
const UNNAMED_LEVEL = "";

function showText<IncSpec extends readonly ComponentCtor<Component>[]>(query: EntityQuery<IncSpec>, text: string): void {
    query.stream({write: {label: UiText}}).consume(row => {
        if (row.label.text === text) return Unchanged;
        row.label.text = text;
    });
}

function bannerOf(state: MarbleState, config: MarbleConfig, values: HudValues): string {
    if (state.phase === MarblePhase.Won) return formatHudText(isLastLevel(config, state.levelIndex) ? config.finalWonText : config.wonText, values);
    if (state.phase !== MarblePhase.Playing) return NO_BANNER;
    if (state.bannerRemainingMs > NO_TIME_MS) return state.bannerText;
    return state.elapsedMs === NO_TIME_MS ? config.startText : NO_BANNER;
}

function levelLabelOf(state: MarbleState, config: MarbleConfig): string {
    const name = config.levels[state.levelIndex]?.name ?? UNNAMED_LEVEL;
    return formatHudText(config.levelText, {number: state.levelIndex + LEVEL_NUMBER_OFFSET, name});
}

export class MarbleHudSystem extends System {
    private readonly statuses = this.createEntityQuery([StatusText, UiText]);
    private readonly banners = this.createEntityQuery([BannerText, UiText]);

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleState);
    }

    onUpdate(): void {
        const config = this.world.resources.get(MarbleConfig), state = this.world.resources.get(MarbleState);
        const values: HudValues = {level: levelLabelOf(state, config), time: (state.elapsedMs / MS_PER_SECOND).toFixed(TIME_DECIMALS), falls: state.falls};
        showText(this.statuses, formatHudText(config.statusText, values));
        showText(this.banners, bannerOf(state, config, values));
    }
}
