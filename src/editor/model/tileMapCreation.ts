import {tileKindsOfPicture} from "../../engine/tileMaps/tileKindsOfPicture";
import {EMPTY_LETTER} from "../../engine/tileMaps/tileMap";
import {SpriteImage} from "../../engine/rendering/2d/spriteImage";
import type {DecodedImage} from "../../engine/assets/image/decodedImage";
import {DATA_ASSET_FILE_SUFFIX} from "../../engine/scene/dataAssetDocument";
import type {SceneJsonObject} from "../../engine/scene";
import type {CreateEntityRequest} from "../editorProtocol";
import {dataAssetText} from "./dataAssetDrafts";
import type {EditorWorkspace} from "./editorWorkspace";
import {FileExistenceCommand, newFileSnapshot} from "./fileUndo";
import {allProjectPaths, isImageKind, normalizeProjectPath, parentFolderOf, projectFileKind, stemOf, uniqueChildPath} from "./projectFiles";
import {decodeProjectImage} from "./projectImages";

export const TILE_SET_TYPE_NAME = "TileSet";
export const CREATE_TILE_SET_LABEL = "Create Tile Set";
export const CREATE_TILE_MAP_LABEL = "Create Tile Map";
export const NOT_A_PICTURE_REASON = "A tile set is made from a picture file";
export const NO_TILE_SET_TEXT = `The project has no tile set yet: right-click a picture in the Project panel and choose ${CREATE_TILE_SET_LABEL}`;
export const TILE_SIZE_PROBLEM = "Write the size of a tile in pixels, such as 16 or 16x24";

const TILE_MAP = "TileMap";
const LOCAL_POSITION = "LocalPosition";
const NEW_MAP_NAME = "Tile Map";
const NEW_MAP_COLUMNS = 20;
const NEW_MAP_ROWS = 12;
const USUAL_TILE_PX = [16, 32, 8];
const TILE_SIZE = /^\s*(\d+)\s*(?:[x×]\s*(\d+)\s*)?$/i;
const TILE_SET_STEM = "Tiles";

interface TileSize {
    readonly widthPx: number;
    readonly heightPx: number;
}

export function isTileSetPicture(path: string): boolean {
    return isImageKind(projectFileKind(path));
}

export function tileSizeOf(text: string, {width, height}: Pick<DecodedImage, "width" | "height">): TileSize | undefined {
    const match = TILE_SIZE.exec(text);
    if (match === null) return undefined;
    const widthPx = Number(match[1]), heightPx = Number(match[2] ?? match[1]);
    return widthPx > 0 && heightPx > 0 && widthPx <= width && heightPx <= height ? {widthPx, heightPx} : undefined;
}

export function guessedTileSize({width, height}: Pick<DecodedImage, "width" | "height">): string {
    return String(USUAL_TILE_PX.find(size => width % size === 0 && height % size === 0) ?? Math.min(USUAL_TILE_PX[0], width, height));
}

export function newTileMapRequest(tileSetPath: string, knownTypeNames: ReadonlySet<string>): CreateEntityRequest {
    const map = {tileSet: {path: tileSetPath}, rows: Array.from({length: NEW_MAP_ROWS}, () => EMPTY_LETTER.repeat(NEW_MAP_COLUMNS))};
    return {op: "createEntity", name: NEW_MAP_NAME, components: {...knownTypeNames.has(LOCAL_POSITION) ? {[LOCAL_POSITION]: {xyz: [0, 0, 0]}} : {}, [TILE_MAP]: map}};
}

export async function chosenTileSet(workspace: EditorWorkspace): Promise<string | undefined> {
    const paths = await workspace.assetChoices(TILE_SET_TYPE_NAME);
    if (paths.length === 0) workspace.notice("warn", NO_TILE_SET_TEXT);
    if (paths.length <= 1) return paths[0];
    return await workspace.prompts.askForChoice({title: CREATE_TILE_MAP_LABEL, message: "Which tiles do you want to paint with?", choices: paths.map(path => ({label: path, value: path}))});
}

export async function askAndCreateTileSet(workspace: EditorWorkspace, picturePath: string): Promise<string | undefined> {
    const picture = normalizeProjectPath(picturePath);
    const image = await workspace.run(async () => decodeProjectImage(picture, await workspace.files.read(picture)));
    if (image === undefined) return undefined;
    const answer = await workspace.prompts.askForText({
        title: CREATE_TILE_SET_LABEL, label: "Size of a tile in pixels", initialValue: guessedTileSize(image), confirmText: "Create",
        validate: text => tileSizeOf(text, image) === undefined ? TILE_SIZE_PROBLEM : undefined,
    });
    const size = answer === undefined ? undefined : tileSizeOf(answer, image);
    if (size === undefined) return undefined;
    return await workspace.run(async () => {
        const {fields} = await workspace.request({op: "defaultResourceFields", typeName: TILE_SET_TYPE_NAME});
        const kinds = tileKindsOfPicture(SpriteImage.fromPixels(image.width, image.height, image.rgba), size.widthPx, size.heightPx).map((kind): SceneJsonObject => ({...kind, numbers: []}));
        const text = dataAssetText({type: TILE_SET_TYPE_NAME}, {...fields, image: {path: picture}, tileWidthPx: size.widthPx, tileHeightPx: size.heightPx, tiles: kinds});
        const existing = allProjectPaths(await workspace.files.list()), path = uniqueChildPath(existing, parentFolderOf(picture), stemOf(picture) + TILE_SET_STEM, DATA_ASSET_FILE_SUFFIX);
        await workspace.files.write(path, text);
        workspace.record(new FileExistenceCommand(CREATE_TILE_SET_LABEL, [newFileSnapshot(path, text)], true));
        workspace.reveal(path);
        workspace.openDataAsset(path);
        workspace.notice("info", `Created the tile set ${path} with ${kinds.length === 1 ? "1 tile" : `${kinds.length} tiles`}`);
        return path;
    });
}
