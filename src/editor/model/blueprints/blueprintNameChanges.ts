export interface BlueprintNameChanges {
    readonly renamed: ReadonlyMap<string, string>;
    readonly removed: readonly string[];
}

export function nameChanges(before: readonly string[], after: readonly string[]): BlueprintNameChanges {
    const renamed = new Map<string, string>(), removed: string[] = [];
    before.forEach((name, index) => {
        if (after.includes(name)) return;
        const inItsPlace = after[index];
        if (inItsPlace !== undefined && !before.includes(inItsPlace)) renamed.set(name, inItsPlace);
        else removed.push(name);
    });
    return {renamed, removed};
}

export function hasNameChanges(changes: BlueprintNameChanges): boolean {
    return changes.renamed.size > 0 || changes.removed.length > 0;
}
