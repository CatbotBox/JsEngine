import {compareText} from "../generate/projectSources";
import type {BlueprintImport} from "./blueprintCatalog";
import type {BlueprintNames} from "./blueprintNames";

interface ImportedName {
    readonly source: BlueprintImport;
    readonly local: string;
    usedAsValue: boolean;
}

function importKey(source: BlueprintImport): string {
    return `${source.module}\0${source.name}`;
}

function binding(imported: ImportedName): string {
    return imported.local === imported.source.name ? imported.local : `${imported.source.name} as ${imported.local}`;
}

function importLine(module: string, names: readonly ImportedName[], typeOnly: boolean): string {
    const bindings = names.map(binding).sort(compareText).join(", ");
    return `import ${typeOnly ? "type " : ""}{${bindings}} from ${JSON.stringify(module)};`;
}

export class BlueprintImports {
    private readonly imported = new Map<string, ImportedName>();

    public constructor(private readonly names: BlueprintNames) {
    }

    public value(source: BlueprintImport): string {
        const imported = this.named(source);
        imported.usedAsValue = true;
        return imported.local;
    }

    public type(source: BlueprintImport): string {
        return this.named(source).local;
    }

    public lines(): string[] {
        const byModule = new Map<string, ImportedName[]>();
        for (const imported of this.imported.values()) byModule.set(imported.source.module, [...(byModule.get(imported.source.module) ?? []), imported]);
        return [...byModule.keys()].sort(compareText).flatMap(module => {
            const names = byModule.get(module)!;
            const values = names.filter(imported => imported.usedAsValue), types = names.filter(imported => !imported.usedAsValue);
            return [
                ...(values.length === 0 ? [] : [importLine(module, values, false)]),
                ...(types.length === 0 ? [] : [importLine(module, types, true)]),
            ];
        });
    }

    private named(source: BlueprintImport): ImportedName {
        const key = importKey(source);
        const known = this.imported.get(key);
        if (known !== undefined) return known;
        const imported: ImportedName = {source, local: this.names.claim(source.name), usedAsValue: false};
        this.imported.set(key, imported);
        return imported;
    }
}
