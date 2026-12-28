import {EntityQuery} from "../../src/engine/core";
import type {DebugWorld, Entity} from "../../src/engine/core";
import {NOT_IN_TREE, UiBox, UiRect, UiTreeIndex} from "../../src/engine/ui";

export interface PanelArea {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}

export interface ScreenUnits {
    readonly columns: number;
    readonly rows: number;
}

export interface Overflow {
    readonly name: string;
    readonly columns: number;
    readonly rows: number;
}

const NO_AREA: PanelArea = {x: Number.NaN, y: Number.NaN, width: Number.NaN, height: Number.NaN};
const SCREEN_START = 0;
const OVERFLOW_TOLERANCE_UNITS = 0.01;
const WITH_ENTITIES = {includeEntity: true} as const;
const WITH_DISABLED = {includeEntity: true, includeDisabled: true} as const;

export function panelArea(world: DebugWorld, name: string): PanelArea {
    const tree = world.resources.get(UiTreeIndex);
    let area = NO_AREA;
    new EntityQuery(world, [UiRect]).stream({read: {rect: UiRect}}, {includeEntity: true}).consume(row => {
        const node = tree.indexOf(row.entity);
        if (node === NOT_IN_TREE || world.entityManager.nameOf(row.entity) !== name) return;
        const scale = tree.scaleOf(node);
        area = {x: row.rect.x * scale, y: row.rect.y * scale, width: row.rect.width * scale, height: row.rect.height * scale};
    });
    return area;
}

export function panelEntity(world: DebugWorld, name: string): Entity | undefined {
    let found: Entity | undefined;
    new EntityQuery(world, [UiBox]).stream({read: {box: UiBox}}, WITH_DISABLED).consume(row => {
        if (world.entityManager.nameOf(row.entity) === name) found = row.entity;
    });
    return found;
}

export function panelShown(world: DebugWorld, name: string): boolean {
    const entity = panelEntity(world, name);
    return entity !== undefined && world.resources.get(UiTreeIndex).indexOf(entity) !== NOT_IN_TREE;
}

export function partsOutside(world: DebugWorld, panelName: string, screen: ScreenUnits): Overflow[] {
    const tree = world.resources.get(UiTreeIndex), panel = panelEntity(world, panelName), outside: Overflow[] = [];
    if (panel === undefined) return [{name: panelName, columns: Number.NaN, rows: Number.NaN}];
    const panelNode = tree.indexOf(panel), frame = panelArea(world, panelName);
    const right = Math.min(screen.columns, frame.x + frame.width), bottom = Math.min(screen.rows, frame.y + frame.height);
    const left = Math.max(SCREEN_START, frame.x), top = Math.max(SCREEN_START, frame.y);
    new EntityQuery(world, [UiRect]).stream({read: {rect: UiRect}}, WITH_ENTITIES).consume(({entity, rect}) => {
        const node = tree.indexOf(entity);
        if (node === NOT_IN_TREE || node < panelNode || node >= tree.subtreeEnd[panelNode]) return;
        const scale = tree.scaleOf(node);
        const columns = Math.max(left - rect.x * scale, (rect.x + rect.width) * scale - right), rows = Math.max(top - rect.y * scale, (rect.y + rect.height) * scale - bottom);
        if (columns > OVERFLOW_TOLERANCE_UNITS || rows > OVERFLOW_TOLERANCE_UNITS) outside.push({name: world.entityManager.nameOf(entity) ?? "unnamed", columns, rows});
    });
    return outside;
}

export function overflowText(outside: readonly Overflow[]): string {
    return outside.map(part => `${part.name} by ${part.columns.toFixed(1)} columns, ${part.rows.toFixed(1)} rows`).join("; ");
}

export function fitsScreen(area: PanelArea, columns: number, rows: number): boolean {
    return area.x >= 0 && area.y >= 0 && area.x + area.width <= columns && area.y + area.height <= rows && area.width > 0 && area.height > 0;
}
