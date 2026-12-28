import {EntityQuery} from "../../src/engine/core";
import type {DebugWorld, Entity} from "../../src/engine/core";
import {coveredScreenEdgesOf} from "../../src/engine/rendering";
import {NO_PARENT_INDEX, NOT_IN_TREE, UiBox, UiInteractable, UiLayout, UiRect, UiText, UiTextField, uiTextMetricsOf, UiTreeIndex} from "../../src/engine/ui";
import {adornmentColumnsOf} from "../../src/engine/ui/layout/flexStyle";
import {UiContentBox} from "../../src/engine/ui/node/uiContentBox";
import {lineWidthUnits, textLines} from "../../src/engine/ui/text/textColumns";
import {visibleTextUnits} from "../../src/engine/ui/text/textMetrics";
import {wrapTextLines} from "../../src/engine/ui/text/wrapTextLines";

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

export interface ShownButton {
    readonly entity: Entity;
    readonly name: string;
    readonly area: PanelArea;
}

interface PanelPart extends ShownButton {
    readonly node: number;
}

const NO_TEXT = "";
const everyPart = (): boolean => true;
const NO_AREA: PanelArea = {x: Number.NaN, y: Number.NaN, width: Number.NaN, height: Number.NaN};
const SCREEN_START = 0;
const WHOLE_SCREEN = 1;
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

export function cutTexts(world: DebugWorld, panelName: string): string[] {
    const metrics = uiTextMetricsOf(world), entities = world.entityManager, content = new UiContentBox();
    return partsOf(world, panelName).flatMap(({entity, name}) => {
        const text = entities.getComponent<UiText>(entity, UiText), rect = entities.getComponent<UiRect>(entity, UiRect);
        if (text === undefined || rect === undefined || text.text.trim() === NO_TEXT) return [];
        content.measure(rect.x, rect.y, rect.width, rect.height, entities.getComponent<UiLayout>(entity, UiLayout), entities.getComponent<UiBox>(entity, UiBox));
        const width = content.width - adornmentColumnsOf(text), freeColumns = visibleTextUnits(width, metrics);
        const lines = text.wrap === "word" ? wrapTextLines(text.text, width, metrics) : textLines(text.text), neededColumns = Math.max(...lines.map(line => lineWidthUnits(line, metrics)));
        if (neededColumns <= freeColumns + OVERFLOW_TOLERANCE_UNITS && lines.length <= Math.ceil(content.height - OVERFLOW_TOLERANCE_UNITS)) return [];
        return [`${name} "${text.text}" needs ${neededColumns.toFixed(1)}x${lines.length} and has ${freeColumns.toFixed(1)}x${content.height.toFixed(1)}`];
    });
}

export function buttonsIn(world: DebugWorld, panelName: string): ShownButton[] {
    return partsOf(world, panelName).filter(({entity}) => world.entityManager.getComponent<UiInteractable>(entity, UiInteractable)?.disabled === false);
}

export function partsOutside(world: DebugWorld, panelName: string, screen: ScreenUnits): Overflow[] {
    const frame = panelArea(world, panelName), left = Math.max(SCREEN_START, frame.x), top = Math.max(SCREEN_START, frame.y);
    const right = Math.min(screen.columns, frame.x + frame.width), bottom = Math.min(screen.rows, frame.y + frame.height);
    return partsBeyond(world, panelName, {x: left, y: top, width: right - left, height: bottom - top});
}

export function problemsBesideCoveredEdges(world: DebugWorld, panelName: string, screen: ScreenUnits): string {
    const covered = partsUnderCoveredEdge(world, panelName, screen), overlapping = overlappingParts(world, panelName);
    return [...(covered.length === 0 ? [] : [`covered: ${overflowText(covered)}`]), ...(overlapping.length === 0 ? [] : [`overlapping: ${overlapping.join("; ")}`])].join("; ");
}

export function partsUnderCoveredEdge(world: DebugWorld, panelName: string, screen: ScreenUnits): Overflow[] {
    return partsBeyond(world, panelName, uncoveredArea(world, screen), entity => entity === panelEntity(world, panelName) || isReadOrTapped(world, entity));
}

export function uncoveredArea(world: DebugWorld, {columns, rows}: ScreenUnits): PanelArea {
    const {left, top, right, bottom} = coveredScreenEdgesOf(world);
    return {x: left * columns, y: top * rows, width: (WHOLE_SCREEN - left - right) * columns, height: (WHOLE_SCREEN - top - bottom) * rows};
}

export function overlappingParts(world: DebugWorld, panelName: string): string[] {
    const parts = partsOf(world, panelName).filter(({entity}) => isReadOrTapped(world, entity)), overlaps: string[] = [];
    for (const [index, first] of parts.entries()) {
        for (const second of parts.slice(index + 1)) {
            if (!isWithin(world, second.node, first.node) && !isWithin(world, first.node, second.node) && overlap(first.area, second.area)) overlaps.push(`${first.name} and ${second.name}`);
        }
    }
    return overlaps;
}

function partsBeyond(world: DebugWorld, panelName: string, {x, y, width, height}: PanelArea, counts: (entity: Entity) => boolean = everyPart): Overflow[] {
    if (!panelShown(world, panelName)) return [{name: panelName, columns: Number.NaN, rows: Number.NaN}];
    return partsOf(world, panelName).filter(({entity}) => counts(entity)).map(({name, area}) => ({
        name, columns: Math.max(x - area.x, area.x + area.width - x - width), rows: Math.max(y - area.y, area.y + area.height - y - height),
    })).filter(({columns, rows}) => columns > OVERFLOW_TOLERANCE_UNITS || rows > OVERFLOW_TOLERANCE_UNITS);
}

function partsOf(world: DebugWorld, panelName: string): PanelPart[] {
    const tree = world.resources.get(UiTreeIndex), panel = panelEntity(world, panelName), panelNode = panel === undefined ? NOT_IN_TREE : tree.indexOf(panel), parts: PanelPart[] = [];
    if (panelNode === NOT_IN_TREE) return parts;
    new EntityQuery(world, [UiRect]).stream({read: {rect: UiRect}}, WITH_ENTITIES).consume(({entity, rect}) => {
        const node = tree.indexOf(entity);
        if (node === NOT_IN_TREE || node < panelNode || node >= tree.subtreeEnd[panelNode]) return;
        const scale = tree.scaleOf(node);
        parts.push({entity, node, name: world.entityManager.nameOf(entity) ?? "unnamed", area: {x: rect.x * scale, y: rect.y * scale, width: rect.width * scale, height: rect.height * scale}});
    });
    return parts;
}

function isReadOrTapped(world: DebugWorld, entity: Entity): boolean {
    const entities = world.entityManager, text = entities.getComponent<UiText>(entity, UiText)?.text.trim() ?? NO_TEXT;
    return text !== NO_TEXT || entities.hasComponent(entity, UiInteractable) || entities.hasComponent(entity, UiTextField);
}

function isWithin(world: DebugWorld, node: number, ancestor: number): boolean {
    const {parentIndex} = world.resources.get(UiTreeIndex);
    let parent = node;
    while (parent !== NO_PARENT_INDEX && parent !== ancestor) parent = parentIndex[parent];
    return parent === ancestor;
}

function overlap(first: PanelArea, second: PanelArea): boolean {
    const columns = Math.min(first.x + first.width, second.x + second.width) - Math.max(first.x, second.x);
    const rows = Math.min(first.y + first.height, second.y + second.height) - Math.max(first.y, second.y);
    return columns > OVERFLOW_TOLERANCE_UNITS && rows > OVERFLOW_TOLERANCE_UNITS;
}

export function overflowText(outside: readonly Overflow[]): string {
    return outside.map(part => `${part.name} by ${part.columns.toFixed(1)} columns, ${part.rows.toFixed(1)} rows`).join("; ");
}

export function fitsScreen(area: PanelArea, columns: number, rows: number): boolean {
    return area.width > 0 && area.height > 0 && Math.min(area.x, area.y, columns - area.x - area.width, rows - area.y - area.height) >= -OVERFLOW_TOLERANCE_UNITS;
}
