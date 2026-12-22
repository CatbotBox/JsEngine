import {commandBufferOf, INCLUDING_DISABLED, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {activeRenderBackend, PresentationStats, RenderingSystemGroup} from "@jsengine/engine/rendering";
import {MeshRenderStats, RenderMesh} from "@jsengine/engine/rendering/3d";
import {FrameRate, RateWindow, WindowedCount} from "@jsengine/engine/datatypes";
import {formatCompact, formatHudLines, formatHudText, UiText} from "@jsengine/engine/ui";
import {BYTES_PER_KB, BYTES_PER_MB} from "@jsengine/engine/math";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {Demo3dHud, ModelGrid, ModelGridSlot} from "./components";
import type {CatalogModel} from "./modelCatalog";
import {modelDownloadsIn} from "./modelDownloads";
import type {ModelDownloadQuery} from "./modelDownloads";
import {ModelDownloadTask} from "./modelDownloadTask";
import {Demo3dSession, sessionOf, stateOf} from "./session";
import {Demo3dConfig, Demo3dState} from "../generated/config";
import type {Demo3dHudConfig, RenderPacingPreset} from "../generated/config";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";

const FIRST_MODEL = 0;
const NO_TEXT = "";
const LINE_SEPARATOR = "\n";

function failureText(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

function renderPacingOf(config: Demo3dConfig, state: Demo3dState): RenderPacingPreset | undefined {
    return config.renderPacing[state.renderPacingIndex];
}

export class Demo3dHudSystem extends System {
    private _hud = this.createEntityQuery([Demo3dHud]);
    private _grids = this.createEntityQuery([ModelGrid]);
    private _placed = this.createEntityQuery([ModelGridSlot, RenderMesh]);
    private _downloads: ModelDownloadQuery = this.createEntityQuery([ModelDownloadTask]);
    private _rateWindow!: RateWindow;
    private readonly _fps = new FrameRate();
    private readonly _ticks = new WindowedCount();
    private readonly _submits = new WindowedCount();
    private readonly _uploadedBytes = new WindowedCount();
    private _actions!: ProjectInputActions;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(Demo3dConfig);
        this.requireResourceForUpdate(Demo3dSession);
        this.requireResourceForUpdate(Demo3dState);
        this._actions = projectInputActionsOf(this.world);
        this._rateWindow = new RateWindow(this.world.time.elapsedTimeMs);
    }

    onUpdate(): void {
        const session = sessionOf(this.world);
        const config = this.world.resources.get(Demo3dConfig);
        const hud = this._hud.tryGetSingleton({hud: Demo3dHud}, INCLUDING_DISABLED)?.hud;
        if (this.world.resources.get(Input).actionPressed(this._actions.toggleHud)) this.toggleHud(hud?.hud ?? NULL_ENTITY);
        this.refreshPreview(hud?.preview ?? NULL_ENTITY, session, config.hud);
        this.measureRates(config.hud.rateWindowMs);
        this._fps.addFrame(this.world.time.frameDeltaTimeMs, config.hud.rateWindowMs);
        const pacing = renderPacingOf(config, stateOf(this.world));
        this.showText(hud?.fpsCounter ?? NULL_ENTITY, formatHudLines(config.hud.fpsLines, {
            fps: this._fps.perSecond.toFixed(config.hud.rateDecimals),
            ticks: this._ticks.perSecond.toFixed(config.hud.rateDecimals),
            pacing: this.pacingLabel(pacing, config.hud),
        }).join(LINE_SEPARATOR));
        const stats = this.world.resources.tryGet(MeshRenderStats);
        const lodLevels = stats === undefined ? NO_TEXT : formatHudText(config.hud.lodLevelsFormat, {
            levels: Array.from(stats.lodLevelCounts.subarray(0, config.hud.lodLevelsShown)).join(config.hud.lodLevelSeparator),
        });
        const statsLines = formatHudLines(config.hud.statsLines, {
            entities: this.world.enabledEntityCount,
            drawn: formatCompact(stats === undefined ? 0 : stats.trianglesDrawn),
            source: formatCompact(this.placedSourceTriangles()),
            lodLevels,
        });
        if (activeRenderBackend(this.world) !== "gpu") {
            const rasterWorkers = stats === undefined ? 0 : stats.rasterWorkers;
            statsLines.push(formatHudText(config.hud.rasterWorkersLine, {
                rasterWorkers: rasterWorkers === 0 ? config.hud.singleThreadedRasterText : rasterWorkers,
            }));
        }
        if (this.world.resources.tryGet(PresentationStats) !== undefined) {
            statsLines.push(formatHudText(config.hud.presentationLine, {
                submits: this._submits.perSecond.toFixed(config.hud.rateDecimals),
                upload: (this._uploadedBytes.deltaPer(this._submits) / BYTES_PER_KB).toFixed(config.hud.rateDecimals),
            }));
        }
        this.showText(hud?.entityCounter ?? NULL_ENTITY, statsLines.join(LINE_SEPARATOR));
    }

    private toggleHud(hud: Entity): void {
        if (hud !== NULL_ENTITY) commandBufferOf(this.world).setEnabledState(hud, !this.world.entityManager.isEnabled(hud));
    }

    private showText(entity: Entity, text: string): void {
        const label = this.world.entityManager.getComponent<UiText>(entity, UiText);
        if (label !== undefined && label.text !== text) label.text = text;
    }

    private pacingLabel(pacing: RenderPacingPreset | undefined, hud: Demo3dHudConfig): string {
        const label = pacing?.label ?? NO_TEXT;
        const limit = this.world.loopTiming.renderRateLimit;
        return Number.isFinite(limit) ? formatHudText(hud.pacingWithCpuLimitFormat, {label, limit}) : label;
    }

    private refreshPreview(preview: Entity, session: Demo3dSession, hud: Demo3dHudConfig): void {
        const catalog = session.catalog;
        const spawned = this._placed.entityCountIncludingDisabled();
        const lines = modelDownloadsIn(this.world, this._downloads).map(({task}) => this.downloadLine(catalog.modelFrom(task.prefab.sourcePath)?.name ?? task.prefab.sourcePath, task, hud));
        const selected = this.selectedModel(session);
        lines.push(selected === undefined
            ? formatHudText(hud.noModelsFormat, {spawned})
            : formatHudText(hud.nextModelFormat, {model: selected.name, spawned}));
        this.showText(preview, lines.join(LINE_SEPARATOR));
    }

    private placedSourceTriangles(): number {
        let triangles = 0;
        this._placed.stream({read: {renderMesh: RenderMesh}}, INCLUDING_DISABLED).consume(({renderMesh}) => {
            triangles += renderMesh.mesh?.triangleCount ?? 0;
        });
        return triangles;
    }

    private selectedModel(session: Demo3dSession): CatalogModel | undefined {
        const models = session.catalog.models;
        const selectedIndex = this._grids.tryGetSingleton({grid: ModelGrid}, INCLUDING_DISABLED)?.grid.selectedModelIndex ?? FIRST_MODEL;
        return models[selectedIndex] ?? models[FIRST_MODEL];
    }

    private downloadLine(name: string, download: ModelDownloadTask, hud: Demo3dHudConfig): string {
        if (download.state === "failed") return formatHudText(hud.downloadFailedFormat, {model: name, failure: failureText(download.error)});
        const progress = download.progress;
        const queued = download.queuedSpawns === 0 ? NO_TEXT : formatHudText(hud.queuedSpawnsFormat, {queued: download.queuedSpawns});
        return formatHudText(hud.downloadFormat, {
            model: name,
            loaded: (progress.loadedBytes / BYTES_PER_MB).toFixed(hud.megabyteDecimals),
            total: (progress.totalBytes / BYTES_PER_MB).toFixed(hud.megabyteDecimals),
            queued,
        });
    }

    private measureRates(minimumWindowMs: number): void {
        const time = this.world.time;
        if (!this._rateWindow.tryClose(time.elapsedTimeMs, minimumWindowMs)) return;
        const windowMs = this._rateWindow.lengthMs;
        this._ticks.closeWindow(time.tickCount, windowMs);
        const stats = this.world.resources.tryGet(PresentationStats);
        if (stats === undefined) return;
        this._submits.closeWindow(stats.submittedFrames, windowMs);
        this._uploadedBytes.closeWindow(stats.uploadedBytes, windowMs);
    }
}
