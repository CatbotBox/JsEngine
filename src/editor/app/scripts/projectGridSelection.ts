import type {ListSelection, UiListSelection} from "@jsengine/engine/ui";
import type {ProjectItemRef} from "../../model/projectFiles";

export function gridSelectionPaths(items: readonly ProjectItemRef[], selection: Readonly<Pick<UiListSelection, "selected" | "cursor" | "anchor">>): ListSelection<string> {
    const paths: string[] = [];
    let primary: string | undefined;
    for (const index of selection.selected) {
        const item = items[index];
        if (item === undefined) continue;
        if (index === selection.cursor) primary = item.path;
        else paths.push(item.path);
    }
    if (primary !== undefined) paths.push(primary);
    return {selected: paths, anchor: items[selection.anchor]?.path};
}

export function gridIndicesOf(items: readonly ProjectItemRef[], paths: readonly string[]): number[] {
    const indexOfPath = new Map(items.map((item, index) => [item.path, index]));
    const indices: number[] = [];
    for (const path of paths) {
        const index = indexOfPath.get(path);
        if (index !== undefined) indices.push(index);
    }
    return indices;
}
