import type {ProjectFileUses} from "../project/projectFileUses";
import type {ChoiceList} from "./editorPrompts";

const ONE = 1;

function countText(count: number, single: string): string {
    return count === ONE ? `${ONE} ${single}` : `${count} ${single}s`;
}

export function usedByList({dataFiles, codeLines}: ProjectFileUses): ChoiceList | undefined {
    const counts = [...dataFiles.length > 0 ? [countText(dataFiles.length, "file")] : [], ...codeLines.length > 0 ? [countText(codeLines.length, "line") + " of code"] : []];
    if (counts.length === 0) return undefined;
    return {heading: `Used by ${counts.join(" and ")}:`, lines: [...dataFiles, ...codeLines.map(({path, line}) => `${path}:${line}`)]};
}
