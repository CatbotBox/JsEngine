import {createHash} from "crypto";
import type {BlueprintDocument} from "../../engine/blueprints/blueprintDocument";
import type {BlueprintPaletteEntry} from "../../editor/project/blueprintReportApi";
import type {BlueprintCatalog} from "./blueprintCatalog";
import {orderableSystemsOf, requirableComponentsOf} from "./blueprintCatalogNames";
import {CUSTOM_EVENT_NODE_TYPE} from "./blueprintInteropNames";
import {blueprintPaletteOf} from "./blueprintPalette";
import {graphSystemGroupOf} from "./blueprintPrediction";
import {BlueprintScope} from "./blueprintScope";

export interface KeyedPalette {
    readonly key: string;
    readonly palette: readonly BlueprintPaletteEntry[];
    readonly components: readonly string[];
    readonly systems: readonly string[];
}

const PALETTE_KEY_DIGEST = "sha256";
const PALETTE_KEY_ENCODING = "hex";
const PALETTES_KEPT_PER_CATALOG = 16;
const NO_NAMES: readonly string[] = [];

const palettesByCatalog = new WeakMap<BlueprintCatalog, Map<string, KeyedPalette>>();

export function keyedPalette(palette: readonly BlueprintPaletteEntry[], components: readonly string[] = NO_NAMES, systems: readonly string[] = NO_NAMES): KeyedPalette {
    const key = createHash(PALETTE_KEY_DIGEST).update(JSON.stringify([palette, components, systems])).digest(PALETTE_KEY_ENCODING);
    return {key, palette, components, systems};
}

function functionSignaturesOf(document: BlueprintDocument): unknown[] {
    return document.functions.map(each => [each.name, each.exported, each.inputs, each.outputs]);
}

function customEventsOf(document: BlueprintDocument): unknown[] {
    return [document.nodes, ...document.functions.map(each => each.nodes)].flat()
        .filter(node => node.type === CUSTOM_EVENT_NODE_TYPE)
        .map(node => node.values);
}

function scopeKeyOf(document: BlueprintDocument, path: string): string {
    return JSON.stringify([path, document.component.name, document.component.requires, document.settings.predicted, document.variables, functionSignaturesOf(document), customEventsOf(document)]);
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
    const computed = keyedPalette(blueprintPaletteOf(new BlueprintScope(document, catalog, path)), requirableComponentsOf(catalog, path), orderableSystemsOf(catalog, path, graphSystemGroupOf(document.settings).name));
    kept.set(scopeKey, computed);
    for (const oldest of [...kept.keys()].slice(0, kept.size - PALETTES_KEPT_PER_CATALOG)) kept.delete(oldest);
    return computed;
}
