import type {Entity} from "../../engine/core";
import {TileMap} from "../../engine/tileMaps/tileMap";
import {paintTiles} from "../../engine/tileMaps/tilePainting";
import {connectedTiles} from "../../engine/tileMaps/tileSpans";
import type {EditorEntityBounds, EditorPaletteTile, EditorProjection, EditorRequest, EditorResult, EditorVec3, EditorViewInfo, EmitterPreviewAction, EmitterPreviewState} from "../editorProtocol";
import type {SceneViewId} from "../project/dockPanelIds";
import {FakeInspectedWorld} from "./fakeInspectedWorld";

export const FAKE_SCENE_VIEW: SceneViewId = "scene";
export const FAKE_SCREEN_WIDTH = 40;
export const FAKE_SCREEN_HEIGHT = 20;
export const FAKE_SCREEN_ORIGIN_X = 10;
export const FAKE_SCREEN_ORIGIN_Y = 5;
export const FAKE_ROWS_PER_WORLD_UNIT = 0.5;

const TILE_MAP = "TileMap";
const FIRST_LOOK = 1;
const LOCAL_POSITION = "LocalPosition";
const VEC3_KEY = "xyz";
const IDENTITY_ROTATION = [0, 0, 0, 1] as const;
const ORIGIN: EditorVec3 = [0, 0, 0];
const NO_ENTITIES: readonly Entity[] = [];

export function fakeOrthographicWorldToScreen(): number[] {
    return [1, 0, 0, 0, 0, -FAKE_ROWS_PER_WORLD_UNIT, 0, 0, 0, 0, 1, 0, FAKE_SCREEN_ORIGIN_X, FAKE_SCREEN_ORIGIN_Y, 0, 1];
}

export class FakeSceneWorld extends FakeInspectedWorld {
    public projection: EditorProjection = "orthographic";
    public hits: readonly Entity[] = [];
    public viewProblemOrNone: string | undefined = undefined;
    public emitterPreview: EmitterPreviewState = {emitters: 0, paused: false};
    public readonly emitterActions: EmitterPreviewAction[] = [];
    public failsToConnectTiles = false;
    public paletteTiles: readonly EditorPaletteTile[] = [];
    private readonly tileMaps = new Map<Entity, TileMap>();

    public addTileMap(name: string, rows: string[]): {readonly entity: Entity, readonly map: TileMap} {
        const map = Object.assign(new TileMap(), {rows}), entity = this.addInspected(name, [{typeName: TILE_MAP, fields: {tileSet: {path: "assets/tiles.asset.json"}}}]);
        this.tileMaps.set(entity, map);
        return {entity, map};
    }

    public viewInfo(entities: readonly Entity[] = NO_ENTITIES): EditorViewInfo {
        return {
            view: FAKE_SCENE_VIEW,
            projection: this.projection,
            worldToScreen: fakeOrthographicWorldToScreen(),
            screenWidth: FAKE_SCREEN_WIDTH,
            screenHeight: FAKE_SCREEN_HEIGHT,
            camera: {position: ORIGIN, rotation: IDENTITY_ROTATION},
            bounds: entities.map(entity => this.pointBoundsOf(entity)),
            colliders: [],
            tileMaps: entities.flatMap(entity => {
                const map = this.tileMaps.get(entity);
                return map === undefined ? [] : [{entity, left: 0, top: 0, tileWidth: 1, tileHeight: 1, size: {firstColumn: map.firstColumn, firstRow: map.firstRow, columns: map.columns, rows: map.rowCount}, look: FIRST_LOOK}];
            }),
            sceneViews: [FAKE_SCENE_VIEW],
        };
    }

    protected override answer(request: EditorRequest): EditorResult {
        switch (request.op) {
            case "getViewInfo":
                if (this.viewProblemOrNone !== undefined) throw new Error(this.viewProblemOrNone);
                return this.viewInfo(request.entities);
            case "setEditorCamera":
                return this.viewInfo();
            case "pickEntities":
                return {entities: this.hits};
            case "paintTiles":
                return paintTiles(this.tileMaps.get(request.entity)!, request.runs, request);
            case "getConnectedTiles": {
                if (this.failsToConnectTiles) throw new Error("the world does not answer");
                const map = this.tileMaps.get(request.entity)!;
                return {letter: map.letterAt(map.cellIn(request.column, request.row)), spans: connectedTiles(map, request)};
            }
            case "getTilePalette":
                return {tiles: this.paletteTiles};
            case "controlEmitterPreview":
                this.emitterActions.push(request.action);
                return this.emitterPreview = {...this.emitterPreview, paused: request.action === "pause" || request.action === "step"};
            default:
                return super.answer(request);
        }
    }

    private pointBoundsOf(entity: Entity): EditorEntityBounds {
        const position = (this.fieldOf(entity, LOCAL_POSITION, VEC3_KEY) ?? ORIGIN) as EditorVec3;
        return {entity, min: position, max: position, pivot: position, rotation: IDENTITY_ROTATION};
    }
}
