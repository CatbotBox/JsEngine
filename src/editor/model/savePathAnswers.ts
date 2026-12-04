import type {ChosenSavePath, SavePathOptions} from "./editorPrompts";

export type SavePathAnswer =
    | {readonly kind: "chosen", readonly chosen: ChosenSavePath}
    | {readonly kind: "problem", readonly problem: string};

const NOT_LISTED = -1;
const FIRST_FOLDER = 0;

export function savePathFolderLabels(options: SavePathOptions): string[] {
    return options.folders.map(folder => folder.length === 0 ? options.rootLabel : folder);
}

export function savePathFolderIndex(options: SavePathOptions): number {
    const index = options.folders.indexOf(options.folder);
    return index === NOT_LISTED ? FIRST_FOLDER : index;
}

export function savePathFolderAt(options: SavePathOptions, index: number): string {
    return options.folders[index] ?? options.folder;
}

export function savePathAnswerOf(options: SavePathOptions, folder: string, nameText: string): SavePathAnswer {
    const problem = options.validate?.(folder, nameText);
    return problem === undefined ? {kind: "chosen", chosen: {folder, name: nameText.trim()}} : {kind: "problem", problem};
}
