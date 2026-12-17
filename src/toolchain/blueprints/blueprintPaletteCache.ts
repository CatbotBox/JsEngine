import {createHash} from "crypto";
import type {BlueprintDocument} from "../../engine/blueprints/blueprintDocument";
import type {BlueprintPaletteEntry} from "../../editor/project/blueprintReportApi";
import type {BlueprintCatalog} from "./blueprintCatalog";
import {blueprintPaletteOf} from "./blueprintPalette";
import {BlueprintScope} from "./blueprintScope";

export interface KeyedPalette {
    readonly key: string;
    readonly palette: readonly BlueprintPaletteEntry[];
}

const PALETTE_KEY_DIGEST = "sha256";
const PALETTE_KEY_ENCODING = "hex";
const PALETTES_KEPT_PER_CATALOG = 16;

const palettesByCatalog = new WeakMap<BlueprintCatalog, Map<string, KeyedPalette>>();

export function keyedPalette(palette: readonly BlueprintPaletteEntry[]): KeyedPalette {
    return {key: createHash(PALETTE_KEY_DIGEST).update(JSON.stringify(palette)).digest(PALETTE_KEY_ENCODING), palette};
}

function scopeKeyOf(document: BlueprintDocument, path: string): string {
    return JSON.stringify([path, document.component.name, document.component.requires, document.variables]);
}

function palettesKeptFor(catalog: BlueprintCatalog): Map<string, KeyedPalette> {
    const kept = palettesByCatalog.get(catalog) ?? new Map<string, KeyedPalette>();
    palettesByCatalog.set(catalog, kept);
    return kept;
}

export function keyedPaletteOf(document: BlueprintDocument, catalog: BlueprintCatalog, path: string): KeyedPalette {
    const kept = palettesKeptFor(catalog);
    const scopeKey = scopeKeyOf(document, path);
    const found = kept.get(scopeKey);
    if (found !== undefined) return found;
    const computed = keyedPalette(blueprintPaletteOf(new BlueprintScope(document, catalog, path)));
    kept.set(scopeKey, computed);
    for (const oldest of [...kept.keys()].slice(0, kept.size - PALETTES_KEPT_PER_CATALOG)) kept.delete(oldest);
    return computed;
}
