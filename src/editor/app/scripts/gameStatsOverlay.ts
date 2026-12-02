import {System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {UiOffset, UiRect, UiText} from "@jsengine/engine/ui";
import {gameStatsLines} from "../../model/gameStats";
import type {ProjectWorldSurface} from "../../model/projectWorldFrames";
import {EditorAppGameView} from "./components";
import {EditorAppProject} from "./editorAppProject";
import {GameStatsPoll} from "./gameStatsPoll";
import {EditorAppGameStats} from "./menuComponents";

const LINE_BREAK = "\n";
const NO_SIZE = 0;
const NO_TARGET = "";
const NO_TEXT = "";
const INCLUDE_DISABLED = true;
const OVERLAY_COMPONENTS = {write: {text: UiText, offset: UiOffset}};
const EVERY_OVERLAY = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED};
const VIEW_COMPONENTS = {read: {rect: UiRect}};

interface ShownArea {
    readonly x: number;
    readonly y: number;
}

function surfaceSize(surface: ProjectWorldSurface | undefined): readonly [number, number] {
    if (surface === undefined) return [NO_SIZE, NO_SIZE];
    return surface.kind === "cells" ? [surface.columns, surface.rows] : [surface.widthPx, surface.heightPx];
}

export class EditorAppGameStatsSystem extends System {
    private readonly _views = this.createEntityQuery([EditorAppGameView, UiRect]);
    private readonly _overlays = this.createEntityQuery([EditorAppGameStats, UiText, UiOffset]);
    private readonly _poll = new GameStatsPoll();
    private readonly _toggled: Entity[] = [];

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    onUpdate(): void {
        const project = this.world.resources.getOrCreate(EditorAppProject);
        const workspace = project.workspace;
        const area = workspace?.gameViewOptions.stats === true && !workspace.closed && project.running ? this.shownArea() : undefined;
        if (area === undefined) this._poll.reset();
        else this._poll.advance(this.world.time.deltaTimeMs, () => project.request({op: "getTickStats"}));
        const [viewportWidthPx, viewportHeightPx] = surfaceSize(project.session?.frames.surface);
        const lines = area === undefined ? NO_TEXT : gameStatsLines({
            rates: this._poll.rates,
            entityCount: workspace?.entities.length ?? NO_SIZE,
            viewportWidthPx,
            viewportHeightPx,
            targetLabel: project.session?.frames.backend ?? NO_TARGET,
        }).join(LINE_BREAK);
        const entityManager = this.entityManager, toggled = this._toggled;
        toggled.length = 0;
        this._overlays.stream(OVERLAY_COMPONENTS, EVERY_OVERLAY).consume(({entity, text, offset}) => {
            if (entityManager.isEnabled(entity) !== (area !== undefined)) toggled.push(entity);
            if (area === undefined || (text.text === lines && offset.x === area.x && offset.y === area.y)) return Unchanged;
            text.text = lines;
            offset.x = area.x;
            offset.y = area.y;
            return undefined;
        });
        for (const entity of toggled) entityManager.setEnabledState(entity, area !== undefined);
    }

    private shownArea(): ShownArea | undefined {
        let area: ShownArea | undefined;
        this._views.stream(VIEW_COMPONENTS).consume(({rect}) => {
            if (area === undefined && rect.width > NO_SIZE && rect.height > NO_SIZE) area = {x: rect.x, y: rect.y};
        });
        return area;
    }
}
