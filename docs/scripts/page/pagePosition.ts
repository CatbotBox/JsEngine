import type {Entity, World} from "@jsengine/engine/core";
import {UiRect, UiScroll} from "@jsengine/engine/ui";
import {NO_HEADING} from "../navigation/readerHistory";
import type {HistoryEntry, TextPosition} from "../navigation/readerHistory";
import type {ShownPage} from "../shell/reader";

const PAGE_START = 0;
const HEADROOM_ROWS = 0.75;
const EDGE_ROWS = 0.01;
const SHARE_ABOVE_KEYBOARD = 0.4;
const SHARE_ABOVE_TYPED = 0.2;

export function rectOf(world: World, entity: Entity): Readonly<UiRect> | undefined {
    return world.entityManager.exists(entity) ? world.entityManager.getComponent<UiRect>(entity, UiRect) : undefined;
}

export function isLaidOut(world: World, entity: Entity): boolean {
    return (rectOf(world, entity)?.height ?? PAGE_START) > PAGE_START;
}

export function scrollOf(world: World, entity: Entity): UiScroll | undefined {
    return world.entityManager.exists(entity) ? world.entityManager.getComponent<UiScroll>(entity, UiScroll) : undefined;
}

export function mostScroll(world: World, scroller: Entity): number {
    return Math.max(PAGE_START, (scrollOf(world, scroller)?.contentHeight ?? PAGE_START) - (rectOf(world, scroller)?.height ?? PAGE_START));
}

export function scrollTo(world: World, scroller: Entity, rows: number): number {
    const scroll = scrollOf(world, scroller), clamped = Math.max(PAGE_START, Math.min(rows, mostScroll(world, scroller)));
    if (scroll !== undefined && scroll.scrollY !== clamped) scroll.scrollY = clamped;
    return clamped;
}

export function rowsToSee(world: World, scroller: Entity, rect: Readonly<UiRect>): number | undefined {
    const view = rectOf(world, scroller), scrolled = scrollOf(world, scroller)?.scrollY;
    if (view === undefined || scrolled === undefined) return undefined;
    const top = rect.y - view.y + scrolled, isAbove = rect.y < view.y, fits = rect.height + HEADROOM_ROWS <= view.height;
    return isAbove || !fits ? top - HEADROOM_ROWS : top + rect.height + HEADROOM_ROWS - view.height;
}

export function rowsToType(world: World, scroller: Entity, typed: Entity): number | undefined {
    const view = rectOf(world, scroller), rect = rectOf(world, typed), scrolled = scrollOf(world, scroller)?.scrollY;
    if (view === undefined || rect === undefined || scrolled === undefined) return undefined;
    const top = rect.y - view.y;
    return top + rect.height <= view.height * SHARE_ABOVE_KEYBOARD ? undefined : scrolled + top - view.height * SHARE_ABOVE_TYPED;
}

function blockTop(world: World, {article, built}: ShownPage, block: number): number {
    const rect = rectOf(world, built.blocks[block].entity), top = rectOf(world, article);
    return (rect?.y ?? PAGE_START) - (top?.y ?? PAGE_START);
}

function blockHeight(world: World, {built}: ShownPage, block: number): number {
    return rectOf(world, built.blocks[block].entity)?.height ?? PAGE_START;
}

function lastBlockAbove(world: World, shown: ShownPage, rows: number): number {
    const {length} = shown.built.blocks;
    let last = 0;
    while (last + 1 < length && blockTop(world, shown, last + 1) <= rows + EDGE_ROWS) last++;
    return last;
}

export function headingReadIn(world: World, shown: ShownPage): string {
    const top = scrollOf(world, shown.scroller)?.scrollY ?? PAGE_START, {blocks} = shown.built;
    for (let block = lastBlockAbove(world, shown, top + HEADROOM_ROWS); block > 0; block--) {
        const {headingId} = blocks[block];
        if (headingId !== undefined) return headingId;
    }
    return NO_HEADING;
}

export function positionIn(world: World, shown: ShownPage): TextPosition | undefined {
    const top = scrollOf(world, shown.scroller)?.scrollY;
    if (top === undefined || shown.built.blocks.length === 0) return undefined;
    const block = lastBlockAbove(world, shown, top), height = blockHeight(world, shown, block);
    return {block, fraction: height === PAGE_START ? PAGE_START : (top - blockTop(world, shown, block)) / height};
}

function headingRows(world: World, shown: ShownPage, heading: string): number {
    return rowsOfBlock(world, shown, heading === NO_HEADING ? -1 : shown.built.blocks.findIndex(({headingId}) => headingId === heading));
}

function rowsOfBlock(world: World, shown: ShownPage, block: number): number {
    return block <= 0 ? PAGE_START : blockTop(world, shown, block) + shown.built.blocks[block].gapRows - HEADROOM_ROWS;
}

export function rowsOfEntry(world: World, shown: ShownPage, {place, position}: HistoryEntry): number {
    if (position === undefined || position.block >= shown.built.blocks.length) return headingRows(world, shown, place.heading);
    return blockTop(world, shown, position.block) + position.fraction * blockHeight(world, shown, position.block);
}
