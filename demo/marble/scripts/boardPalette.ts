import {BeforeTranslationSystemGroup, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {activeRenderBackend, BLACK_RGB} from "@jsengine/engine/rendering";
import {RenderMesh} from "@jsengine/engine/rendering/3d";
import {Backdrop, PlainFloor, UNPAINTED_LEVEL_SET, Wall} from "./components";
import {levelSetOf} from "./levelSets";
import {LevelSelect, NO_SET_CHOSEN, TitlePage} from "./menuComponents";
import {SwitchGate} from "./pieceComponents";
import {MarbleTitleSystem} from "./titleMenu";
import {MarbleConfig, MarbleState} from "../generated/config";
import type {LevelSetPalette} from "../generated/config";

const BACKDROP_ROWS = {write: {backdrop: Backdrop, mesh: RenderMesh}};
const SELECT_ROWS = {read: {select: LevelSelect}};
const MESH_ROWS = {write: {mesh: RenderMesh}};
const BACKDROP_BACKEND = "gpu";

export class BoardPaletteSystem extends System {
    private readonly backdrops = this.createEntityQuery([Backdrop, RenderMesh]);
    private readonly floors = this.createEntityQuery([PlainFloor, RenderMesh]);
    private readonly walls = this.createEntityQuery([Wall, RenderMesh], [SwitchGate]);
    private readonly selects = this.createEntityQuery([LevelSelect]);
    private levelSet = UNPAINTED_LEVEL_SET;
    private palette!: LevelSetPalette;
    private paintColor = BLACK_RGB;
    private boardStale = false;
    private backdropShown = false;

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
        this.backdropShown = activeRenderBackend(this.world) === BACKDROP_BACKEND;
        this.backdrops.stream(BACKDROP_ROWS).consume(this.tintBackdrop);
        if (!this.boardStale) return;
        this.paintColor = palette.floorColor;
        this.floors.stream(MESH_ROWS).consume(this.paint);
        this.paintColor = palette.wallColor;
        this.walls.stream(MESH_ROWS).consume(this.paint);
    }

    private readonly followLevelsPage = ({select}: {select: Readonly<Pick<LevelSelect, "page" | "setIndex">>}): void => {
        if (select.page === TitlePage.Levels && select.setIndex !== NO_SET_CHOSEN) this.levelSet = select.setIndex;
    };

    private readonly tintBackdrop = ({backdrop, mesh}: {backdrop: Backdrop; mesh: RenderMesh}): typeof Unchanged | undefined => {
        if (backdrop.paintedLevelSet === this.levelSet) return Unchanged;
        backdrop.paintedLevelSet = this.levelSet;
        mesh.color = this.palette.backdropTint;
        if (!this.backdropShown) mesh.mesh = undefined;
        this.boardStale = true;
        return undefined;
    };

    private readonly paint = ({mesh}: {mesh: RenderMesh}): typeof Unchanged | undefined => {
        if (mesh.color === this.paintColor) return Unchanged;
        mesh.color = this.paintColor;
        return undefined;
    };
}
