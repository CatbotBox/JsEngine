import {commandBufferOf, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {parseSceneDocument, PrefabAsset, PrefabSpawner} from "@jsengine/engine/scene";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {UiOffset, UiRect, UiSortOrder, UiText} from "@jsengine/engine/ui";
import {gameStatsLines} from "../../model/gameStats";
import type {ProjectGameView} from "../../model/projectGameView";
import type {ProjectWorldSurface} from "../../model/projectWorldFrames";
import gameStatsPrefab from "../prefabs/gameStats.prefab.json";
import {EditorAppGameView} from "./components";
import {EditorAppProject} from "./editorAppProject";
import {GameStatsPoll} from "./gameStatsPoll";
import {EditorAppGameStats} from "./menuComponents";
import {uiRootSortOrderOf} from "./viewPointerCover";

export const GAME_STATS_PREFAB_PATH = "prefabs/gameStats.prefab.json";

interface ViewStats {
    readonly poll: GameStatsPoll;
    readonly overlay: Entity;
    text: string;
    x: number;
    y: number;
    order: number;
}

const LINE_BREAK = "\n";
const NO_SIZE = 0;
const VIEW_COMPONENTS = {read: {marker: EditorAppGameView, rect: UiRect}};
const OVERLAY_COMPONENTS = {write: {text: UiText, offset: UiOffset, sortOrder: UiSortOrder}};
const WITH_ENTITY = {includeEntity: true as const};
const GAME_STATS_ORDER_ABOVE_VIEW = 10;

function surfaceSize(surface: ProjectWorldSurface): readonly [number, number] {
    return surface.kind === "cells" ? [surface.columns, surface.rows] : [surface.widthPx, surface.heightPx];
}

function statsTextOf(poll: GameStatsPoll, gameView: ProjectGameView): string {
    const frames = gameView.frames;
    const [viewportWidthPx, viewportHeightPx] = surfaceSize(frames.surface);
    return gameStatsLines({
        rates: poll.rates,
        entityCount: poll.latest?.entityCount ?? NO_SIZE,
        viewportWidthPx,
        viewportHeightPx,
        targetLabel: frames.backend,
    }).join(LINE_BREAK);
}

export class EditorAppGameStatsSystem extends System {
    private readonly _views = this.createEntityQuery([EditorAppGameView, UiRect]);
    private readonly _overlays = this.createEntityQuery([EditorAppGameStats, UiText, UiOffset, UiSortOrder]);
    private readonly _byView = new Map<Entity, ViewStats>();
    private readonly _byOverlay = new Map<Entity, ViewStats>();
    private readonly _seen = new Set<Entity>();
    private _prefab: PrefabAsset | undefined;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    onUpdate(): void {
        const project = this.world.resources.getOrCreate(EditorAppProject);
        const workspace = project.workspace;
        const statsShown = workspace?.gameViewOptions.stats === true && !workspace.closed && project.running;
        const seen = this._seen, elapsedMs = this.world.time.deltaTimeMs;
        seen.clear();
        if (statsShown) this._views.stream(VIEW_COMPONENTS, WITH_ENTITY).consume(({entity, marker, rect}) => {
            const gameView = project.gameViewOf(marker.client);
            if (gameView === undefined || rect.width <= NO_SIZE || rect.height <= NO_SIZE) return;
            seen.add(entity);
            const known = this._byView.get(entity), poll = known?.poll ?? new GameStatsPoll();
            poll.advance(elapsedMs, () => gameView.request({op: "getTickStats"}));
            const text = statsTextOf(poll, gameView), order = uiRootSortOrderOf(this.world, entity) + GAME_STATS_ORDER_ABOVE_VIEW;
            if (known === undefined) {
                this.overlay(entity, {poll, text, x: rect.x, y: rect.y, order});
                return;
            }
            known.text = text;
            known.x = rect.x;
            known.y = rect.y;
            known.order = order;
        });
        this.releaseUnseen();
        this.showOverlays();
    }

    private overlay(view: Entity, shown: Omit<ViewStats, "overlay">): void {
        const spawner = this.world.resources.tryGet(PrefabSpawner);
        if (spawner === undefined) throw new Error("The Game view stats need a PrefabSpawner to add their overlay");
        const spawned = spawner.spawn(commandBufferOf(this.world), this._prefab ??= new PrefabAsset(GAME_STATS_PREFAB_PATH, parseSceneDocument(gameStatsPrefab)));
        spawned.rootComponent(UiText).text = shown.text;
        Object.assign(spawned.rootComponent(UiOffset), {x: shown.x, y: shown.y});
        spawned.rootComponent(UiSortOrder).order = shown.order;
        const stats: ViewStats = {...shown, overlay: spawned.root};
        this._byView.set(view, stats);
        this._byOverlay.set(stats.overlay, stats);
    }

    private releaseUnseen(): void {
        for (const [view, stats] of this._byView) {
            if (this._seen.has(view)) continue;
            this._byView.delete(view);
            this._byOverlay.delete(stats.overlay);
            commandBufferOf(this.world).destroyEntity(stats.overlay);
        }
    }

    private showOverlays(): void {
        const byOverlay = this._byOverlay;
        this._overlays.stream(OVERLAY_COMPONENTS, WITH_ENTITY).consume(({entity, text, offset, sortOrder}) => {
            const stats = byOverlay.get(entity);
            if (stats === undefined || (text.text === stats.text && offset.x === stats.x && offset.y === stats.y && sortOrder.order === stats.order)) return Unchanged;
            text.text = stats.text;
            offset.x = stats.x;
            offset.y = stats.y;
            sortOrder.order = stats.order;
            return undefined;
        });
    }
}
