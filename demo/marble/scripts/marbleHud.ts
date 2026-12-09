import {System, Unchanged} from "@jsengine/engine/core";
import type {Component, ComponentCtor, EntityQuery} from "@jsengine/engine/core";
import {MS_PER_SECOND} from "@jsengine/engine/math";
import {formatHudText, UiText} from "@jsengine/engine/ui";
import {BannerText, StatusText} from "./components";
import {MarbleConfig, MarbleState} from "../generated/config";

const TIME_DECIMALS = 1;
const NO_BANNER = "";

function showText<IncSpec extends readonly ComponentCtor<Component>[]>(query: EntityQuery<IncSpec>, text: string): void {
    query.stream({write: {label: UiText}}).consume(row => {
        if (row.label.text === text) return Unchanged;
        row.label.text = text;
    });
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
        const values = {time: (state.elapsedMs / MS_PER_SECOND).toFixed(TIME_DECIMALS), falls: state.falls};
        showText(this.statuses, formatHudText(config.statusText, values));
        showText(this.banners, state.won ? formatHudText(config.wonText, values) : state.bannerRemainingMs > 0 ? config.checkpointText : NO_BANNER);
    }
}
