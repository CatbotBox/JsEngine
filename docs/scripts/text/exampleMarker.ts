const EXAMPLE_MARKER = /^example:\s*(\S.*)$/s;
const PAGE_WORLD_MARKER = /^page:\s*([^\s#]+)#(\w+)$/;
const MARKER_WORDS = /\s+/;
const LIVE_NAME = /^(\w+(?:\.\w+)+)(?:>=(\d+(?:\.\d+)?))?$/;
const PAGE_SCENE = /^page#(\w+)$/;
const WORLD_SHAPE = /^([1-9]\d*):([1-9]\d*)$/;
const USUAL_SHAPE: WorldShape = {width: 5, height: 2};
const NAME_SEPARATOR = ".";
const SCENE_SEPARATOR = "#";
const EXAMPLE_DRAWINGS = ["text", "pixels", "3D"] as const;

export const CLIP_OWNER = "SpriteAnimationClip";

export interface LiveName {
    readonly owner: string;
    readonly path: readonly string[];
    readonly least?: number;
}

export interface WorldShape {
    readonly width: number;
    readonly height: number;
}

export type ExampleDrawing = typeof EXAMPLE_DRAWINGS[number];

export interface ExampleMarker {
    readonly folder: string;
    readonly scene: string | undefined;
    readonly shape: WorldShape;
    readonly drawings: readonly ExampleDrawing[];
    readonly pageScene: string | undefined;
}

function isExampleDrawing(word: string): word is ExampleDrawing {
    return (EXAMPLE_DRAWINGS as readonly string[]).includes(word);
}

function isMarkerWord(word: string): boolean {
    return isExampleDrawing(word) || WORLD_SHAPE.test(word) || PAGE_SCENE.test(word);
}

function shapeAmong(words: readonly string[]): WorldShape {
    const [, width, height] = words.map(word => WORLD_SHAPE.exec(word)).find(match => match !== null) ?? [];
    return width === undefined ? USUAL_SHAPE : {width: Number(width), height: Number(height)};
}

export function pageWorldMarkerOf(commentText: string): ExampleMarker | undefined {
    const [, folder, pageScene] = PAGE_WORLD_MARKER.exec(commentText.trim()) ?? [];
    return folder === undefined ? undefined : {folder, scene: pageScene, shape: USUAL_SHAPE, drawings: [], pageScene};
}

export function liveNameOf(text: string): LiveName {
    const [, name, least] = LIVE_NAME.exec(text) ?? [];
    if (name === undefined) throw new Error(`"${text}" is not written Component.field or Component.field>=number`);
    const [owner, ...path] = name.split(NAME_SEPARATOR);
    return least === undefined ? {owner, path} : {owner, path, least: Number(least)};
}

export function liveNameText({owner, path}: LiveName): string {
    return [owner, ...path].join(NAME_SEPARATOR);
}

export function exampleMarkerOf(commentText: string): ExampleMarker | undefined {
    const target = EXAMPLE_MARKER.exec(commentText)?.[1].trim();
    if (target === undefined) return undefined;
    const [place, ...words] = target.split(MARKER_WORDS);
    const [folder, scene] = place.split(SCENE_SEPARATOR), unknown = words.find(word => !isMarkerWord(word));
    if (unknown !== undefined) throw new Error(`"${unknown}" in the example marker of ${folder} is neither a shape nor a drawing`);
    return {
        folder,
        scene,
        shape: shapeAmong(words),
        drawings: words.filter(isExampleDrawing),
        pageScene: words.map(word => PAGE_SCENE.exec(word)?.[1]).find(found => found !== undefined),
    };
}
