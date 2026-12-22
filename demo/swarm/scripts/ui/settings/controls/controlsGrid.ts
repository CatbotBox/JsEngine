import type {Entity, World} from "@jsengine/engine/core";
import {NOT_IN_TREE, UiFocus, UiTreeIndex} from "@jsengine/engine/ui";
import {playUiNavigateSound} from "../../../audio/cueSounds";
import {SwarmControlCell, SwarmControlsButton} from "./controlsComponents";

export interface GridStep {
    readonly columns: number;
    readonly rows: number;
}

interface GridPlace {
    readonly row: number;
    readonly column: number;
}

const FIRST_PLACE: GridPlace = {row: 0, column: 0};

function gridOf(world: World, menu: Entity): Entity[][] {
    const tree = world.resources.tryGet(UiTreeIndex), menuNode = tree?.indexOf(menu) ?? NOT_IN_TREE, entityManager = world.entityManager;
    if (tree === undefined || menuNode === NOT_IN_TREE) return [];
    const rows = new Map<Entity, Entity[]>(), buttons: Entity[] = [];
    for (let node = menuNode; node < tree.subtreeEnd[menuNode]; node++) {
        const entity = tree.entities[node], cell = entityManager.getComponent<SwarmControlCell>(entity, SwarmControlCell);
        if (entityManager.hasComponent(entity, SwarmControlsButton)) buttons.push(entity);
        if (cell === undefined) continue;
        const row = rows.get(cell.row);
        if (row === undefined) rows.set(cell.row, [entity]);
        else row.push(entity);
    }
    return [...rows.values(), buttons].filter(row => row.length > 0);
}

function placeOf(grid: readonly Entity[][], entity: Entity): GridPlace | undefined {
    const row = grid.findIndex(entities => entities.includes(entity));
    return grid[row] === undefined ? undefined : {row, column: grid[row].indexOf(entity)};
}

function wrapped(index: number, count: number): number {
    return (index + count) % count;
}

export function moveControlsFocus(world: World, menu: Entity, step: GridStep): void {
    const grid = gridOf(world, menu), focus = world.resources.getOrCreate(UiFocus);
    if (grid.length === 0) return;
    const from = placeOf(grid, focus.focused);
    const row = grid[from === undefined ? FIRST_PLACE.row : wrapped(from.row + step.rows, grid.length)];
    const column = from === undefined ? FIRST_PLACE.column : wrapped(Math.min(from.column, row.length - 1) + step.columns, row.length);
    focus.focus(row[column]);
    playUiNavigateSound(world);
}
