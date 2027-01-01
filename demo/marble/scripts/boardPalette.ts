import {BeforeTranslationSystemGroup, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {activeRenderBackend, Color} from "@jsengine/engine/rendering";
import {AmbientLight, DirectionalLight, RenderMesh} from "@jsengine/engine/rendering/3d";
import {Backdrop, PlainFloor, UNPAINTED_LEVEL_SET, Wall} from "./components";
import {levelSetOf} from "./levelSets";
import {LevelSelect, NO_SET_CHOSEN, TitlePage} from "./menuComponents";
import {SwitchGate} from "./pieceComponents";
import {MarbleTitleSystem} from "./titleMenu";
import {MarbleConfig, MarbleState} from "../generated/resources";
import type {LevelSetLook, LevelSetPalette} from "../generated/resources";

const BACKDROP_ROWS = {write: {backdrop: Backdrop, mesh: RenderMesh}};
const SELECT_ROWS = {read: {select: LevelSelect}};
const MESH_ROWS = {write: {mesh: RenderMesh}};
const PLAIN_BACKEND = "cells";
const BACKDROP_BACKEND = "gpu";
const SUN_ROWS = {write: {light: DirectionalLight}};
const AMBIENT_ROWS = {write: {light: AmbientLight}};

export class BoardPaletteSystem extends System {
    private readonly backdrops = this.createEntityQuery([Backdrop, RenderMesh]);
    private readonly floors = this.createEntityQuery([PlainFloor, RenderMesh]);
    private readonly walls = this.createEntityQuery([Wall, RenderMesh], [SwitchGate]);
    private readonly selects = this.createEntityQuery([LevelSelect]);
    private readonly suns = this.createEntityQuery([DirectionalLight]);
    private readonly ambients = this.createEntityQuery([AmbientLight]);
    private levelSet = UNPAINTED_LEVEL_SET;
    private palette!: LevelSetPalette;
    private look: LevelSetLook | undefined;
    private paintColor = Color.BLACK;
    private boardStale = false;
    private looksShown = false;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [MarbleTitleSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleState);
        this.requireAnyForUpdate(this.backdrops);
    }

    onUpdate(): void {
        const config = this.world.resources.get(MarbleConfig);
        this.levelSet = levelSetOf(config, this.world.resources.get(MarbleState).levelIndex);
        this.selects.stream(SELECT_ROWS).consume(this.followLevelsPage);
        const palette = config.levelSets[this.levelSet]?.palette;
        if (palette === undefined) return;
        this.palette = palette;
        this.boardStale = false;
        this.looksShown = activeRenderBackend(this.world) !== PLAIN_BACKEND;
        this.look = config.levelSets[this.levelSet]?.look;
        this.backdrops.stream(BACKDROP_ROWS).consume(this.tintBackdrop);
        if (!this.boardStale) return;
        if (this.looksShown && this.look !== undefined) this.light(this.look);
        this.paintColor = palette.floorColor;
        this.floors.stream(MESH_ROWS).consume(this.paint);
        this.paintColor = palette.wallColor;
        this.walls.stream(MESH_ROWS).consume(this.paint);
    }

    private light(look: LevelSetLook): void {
        this.suns.stream(SUN_ROWS).consume(({light}) => {
            light.color = look.sunColor;
            light.intensity = look.sunIntensity;
        });
        this.ambients.stream(AMBIENT_ROWS).consume(({light}) => {
            light.color = look.ambientColor;
            light.intensity = look.ambientIntensity;
        });
    }

    private readonly followLevelsPage = ({select}: {select: Readonly<Pick<LevelSelect, "page" | "setIndex">>}): void => {
        if (select.page === TitlePage.Levels && select.setIndex !== NO_SET_CHOSEN) this.levelSet = select.setIndex;
    };

    private readonly tintBackdrop = ({backdrop, mesh}: {backdrop: Backdrop; mesh: RenderMesh}): typeof Unchanged | undefined => {
        if (backdrop.paintedLevelSet === this.levelSet) return Unchanged;
        backdrop.paintedLevelSet = this.levelSet;
        mesh.color = this.palette.backdropTint;
        mesh.mesh = activeRenderBackend(this.world) === BACKDROP_BACKEND ? this.look?.backdrop : undefined;
        this.boardStale = true;
        return undefined;
    };

    private readonly paint = ({mesh}: {mesh: RenderMesh}): typeof Unchanged | undefined => {
        if (mesh.color === this.paintColor) return Unchanged;
        mesh.color = this.paintColor;
        return undefined;
    };
}
