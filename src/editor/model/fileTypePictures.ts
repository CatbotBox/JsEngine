import {IMAGE_EXTENSIONS, normalizeProjectPath} from "./projectFiles";

export const BUILT_IN_PICTURES = [
    "folder",
    "folder-open",
    "file",
    "file-code",
    "file-json",
    "file-text",
    "file-image",
    "file-audio",
    "file-video",
    "file-archive",
    "box",
    "clapperboard",
    "film",
    "spline",
    "layout-grid",
    "database",
    "mountain",
    "map",
    "package",
    "component",
    "workflow",
    "settings",
    "type",
    "palette",
    "paintbrush",
    "cpu",
    "code-xml",
    "audio-lines",
    "music",
    "gamepad-2",
    "puzzle",
    "star",
    "tag",
    "sparkles",
] as const;

export type BuiltInPicture = typeof BUILT_IN_PICTURES[number];

const BUILT_IN_PICTURE_NAMES: ReadonlySet<string> = new Set(BUILT_IN_PICTURES);
const PARENT_SEGMENT = "..";
const PATH_SEPARATOR = "/";
const ABSOLUTE_PATH = /^([a-z]:)?[\\/]/i;

export function isBuiltInPicture(picture: string): picture is BuiltInPicture {
    return BUILT_IN_PICTURE_NAMES.has(picture);
}

export function isProjectImagePath(path: string): boolean {
    const lower = path.toLowerCase();
    return IMAGE_EXTENSIONS.some(extension => lower.endsWith(extension));
}

export function projectPictureOf(typed: string): string | undefined {
    const trimmed = typed.trim();
    if (ABSOLUTE_PATH.test(trimmed)) return undefined;
    const path = normalizeProjectPath(trimmed);
    const escapes = path.split(PATH_SEPARATOR).includes(PARENT_SEGMENT);
    return escapes || !isProjectImagePath(path) ? undefined : path;
}

export function pictureOf(typed: string): string | undefined {
    const trimmed = typed.trim();
    return isBuiltInPicture(trimmed) ? trimmed : projectPictureOf(trimmed);
}
