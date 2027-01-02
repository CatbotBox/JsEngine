import {join} from "path";
import {isSceneJsonObject} from "../../engine/scene";
import type {SceneDocument, SceneJsonObject, SceneJsonValue} from "../../engine/scene";
import {EMPTY_LETTER, FARTHEST_TILE, MOST_TILES_PER_STROKE, paintTiles, tileArea, TileMap} from "../../engine/tileMaps";
import type {ReplacedRun, TileArea} from "../../engine/tileMaps";
import {usageError} from "../cliArguments";
import {limitedNames} from "../output/textLimits";
import {displayPath} from "../project";
import {readDataAssetDocument} from "./projectFiles";
import type {EditOutcome, SceneDocumentEditor} from "./sceneEdits";
import {sceneEntityNamed} from "./sceneEntities";
import {entityLabel} from "./sceneInspection";

interface TileRectangleArgument {
    readonly column: number;
    readonly row: number;
    readonly columns: number;
    readonly rows: number;
}

interface NamedTile {
    readonly letter: string;
    readonly name: string;
}

export interface TilePaintRequest {
    readonly entityNameOrId: string;
    readonly placeText: string;
    readonly tileText: string;
}

const TILE_MAP = "TileMap";
const AREAS_FIELD = "TileMap.areas";
const PLACE = /^(-?\d+),(-?\d+)(?::(-?\d+),(-?\d+))?$/;
const MAX_TILES_LISTED = 20;
const EMPTY_TILE: NamedTile = {letter: EMPTY_LETTER, name: "empty"};

function rectangleOf(text: string): TileRectangleArgument {
    const numbers = PLACE.exec(text);
    if (numbers === null) throw usageError(`"${text}" is no place on a tile map; give column,row or column,row:column,row, e.g. 4,5:8,6`);
    const [firstColumn, firstRow, lastColumn, lastRow] = [numbers[1], numbers[2], numbers[3] ?? numbers[1], numbers[4] ?? numbers[2]].map(Number);
    const column = Math.min(firstColumn, lastColumn), row = Math.min(firstRow, lastRow);
    const rectangle = {column, row, columns: Math.abs(lastColumn - firstColumn) + 1, rows: Math.abs(lastRow - firstRow) + 1};
    if ([firstColumn, firstRow, lastColumn, lastRow].some(place => Math.abs(place) >= FARTHEST_TILE)) throw usageError(`"${text}" is outside the world; tiles go up to ${FARTHEST_TILE - 1}`);
    if (rectangle.columns * rectangle.rows > MOST_TILES_PER_STROKE) throw usageError(`"${text}" is more than ${MOST_TILES_PER_STROKE} tiles; paint it in parts`);
    return rectangle;
}

function tilesOfSet(map: SceneJsonObject, projectFolder: string, label: string): NamedTile[] {
    const tileSet = map.tileSet;
    const path = isSceneJsonObject(tileSet) ? tileSet.path : undefined;
    if (typeof path !== "string") throw usageError(`the TileMap of ${label} has no tile set; set TileMap.tileSet to {"path": "<file>"} first`);
    const {tiles} = readDataAssetDocument({folder: projectFolder, path: join(projectFolder, path), projectPath: path}).fields;
    if (!Array.isArray(tiles)) throw usageError(`${displayPath(join(projectFolder, path))} lists no tiles`);
    return tiles.flatMap(tile => isSceneJsonObject(tile) && typeof tile.letter === "string" ? [{letter: tile.letter, name: String(tile.name ?? "")}] : []);
}

function tileCalled(text: string, tiles: readonly NamedTile[]): NamedTile {
    const found = [...tiles, EMPTY_TILE].find(tile => tile.letter === text) ?? tiles.find(tile => tile.name === text);
    if (found !== undefined) return found;
    const known = [...tiles, EMPTY_TILE].map(tile => `${tile.letter} ${tile.name}`.trim());
    throw usageError(`the tile set has no tile "${text}"; it has ${limitedNames(known, MAX_TILES_LISTED)}`);
}

function areaOf(json: SceneJsonValue): TileArea[] {
    if (!isSceneJsonObject(json) || !Array.isArray(json.rows)) return [];
    return [tileArea(json.rows.map(String), Number(json.column ?? 0), Number(json.row ?? 0))];
}

function replacedText(replaced: readonly ReplacedRun[]): string {
    const counts = new Map<string, number>();
    for (const {over, length} of replaced) counts.set(over, (counts.get(over) ?? 0) + length);
    return limitedNames([...counts].map(([letter, count]) => `${count} ${letter}`), MAX_TILES_LISTED);
}

export function paintSceneTiles(editor: SceneDocumentEditor, document: SceneDocument, projectFolder: string, documentLabel: string, request: TilePaintRequest): EditOutcome {
    const {entityNameOrId, placeText, tileText} = request;
    const record = sceneEntityNamed(document, entityNameOrId, documentLabel);
    const label = entityLabel(record);
    const saved = record.components[TILE_MAP];
    if (saved === undefined) {
        const maps = document.entities.filter(entity => entity.components[TILE_MAP] !== undefined).map(entityLabel);
        throw usageError(`${label} has no ${TILE_MAP}${maps.length === 0 ? "" : `; these have: ${limitedNames(maps, MAX_TILES_LISTED)}`}`);
    }
    const {column, row, columns, rows} = rectangleOf(placeText);
    const tile = tileCalled(tileText, tilesOfSet(saved, projectFolder, label));
    const map = new TileMap();
    map.areas = (Array.isArray(saved.areas) ? saved.areas : []).flatMap(areaOf);
    const {replaced} = paintTiles(map, Array.from({length: rows}, (_, index) => ({column, row: row + index, length: columns, letter: tile.letter})));
    const changedTiles = replaced.reduce((sum, run) => sum + run.length, 0);
    editor.setField(entityNameOrId, AREAS_FIELD, map.areas.map(area => ({column: area.column, row: area.row, rows: [...area.rows]})));
    const before = changedTiles === 0 ? "" : ` (was ${replacedText(replaced)})`;
    return {
        summary: `painted ${changedTiles} of ${columns * rows} tile(s) of ${label} ${tile.letter} ${tile.name}${before}`,
        json: {op: "paint", entity: {id: record.id, name: record.name}, column, row, columns, rows, letter: tile.letter, changedTiles},
    };
}
