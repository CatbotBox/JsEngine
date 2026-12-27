import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, System, SystemCtor} from "@jsengine/engine/core";
import {HALF} from "@jsengine/engine/math";
import {NOT_IN_TREE, UiFocus, UiLayout, UiOffset, UiSize, UiTreeIndex} from "@jsengine/engine/ui";
import {UiLines} from "@jsengine/engine/ui/lines";
import {COLUMN_PX, CORNER_PX, drawsShapes, readerMetricsOf, RING_PX, ROW_PX} from "../look/readerMetrics";
import {paletteOf} from "../look/readerLook";
import {drawRoundedFrame} from "../look/roundedLines";
import {screenRectOf} from "../look/screenRect";
import {uiNodesOf} from "../look/uiNodes";
import {writeInto} from "../look/writeInto";
import {readerOf} from "../shell/reader";
import {ReaderSystem} from "../shell/readerSystem";
import type {TextColor} from "@jsengine/engine/rendering";
import {setShown} from "../shell/shellSize";
import {WorldSurface} from "./components";
import {liveWorldsOf} from "./liveWorlds";
import {ReaderWordSystem} from "./wordSystem";

const GAP_PX = 2;
const THICK_WITH_KEYS = 3;
const THICK = 2;
const SIDES = 2;
const AROUND_PX = GAP_PX + RING_PX + 1;
const NO_RADIUS_PX = 0;
const INSET_ON_CELLS_PX = COLUMN_PX * HALF;

interface RingPlace {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly thickness: number;
    readonly colour: TextColor;
}

export class ReaderFocusRingSystem extends ReaderSystem {
    private _screenRing: Entity = NULL_ENTITY;
    private _shownRing: Entity = NULL_ENTITY;
    private _drawn: RingPlace | undefined;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ReaderWordSystem];
    }

    onUpdate(): void {
        const {world} = this, {shown} = readerOf(world), focus = world.resources.getOrCreate(UiFocus), hasKeys = liveWorldsOf(world).withKeys !== undefined;
        const {focused} = focus, isVisible = focused !== NULL_ENTITY && this.entityManager.exists(focused) && (focus.focusVisible || hasKeys);
        const isDrawn = drawsShapes(world), takesRing = isVisible && (isDrawn || this.entityManager.hasComponent(focused, WorldSurface));
        const isInArticle = shown !== undefined && this.isInside(focused, shown.article);
        const ring = !takesRing ? NULL_ENTITY : isInArticle ? shown.ring : this.screenRing();
        if (ring !== this._shownRing) this.turnTo(ring);
        const edgeRows = shown?.built.keys.has(focused) === true ? readerMetricsOf(world).keyEdgeRows : 0;
        if (ring !== NULL_ENTITY) this.place(ring, isInArticle ? shown.article : this.shell.screen, focused, edgeRows, hasKeys ? THICK_WITH_KEYS : THICK);
    }

    private isInside(entity: Entity, parent: Entity): boolean {
        const tree = this.world.resources.tryGet(UiTreeIndex), node = tree?.indexOf(entity) ?? NOT_IN_TREE, top = tree?.indexOf(parent) ?? NOT_IN_TREE;
        return tree !== undefined && node !== NOT_IN_TREE && top !== NOT_IN_TREE && node > top && node < tree.subtreeEnd[top];
    }

    private screenRing(): Entity {
        if (this._screenRing === NULL_ENTITY) this._screenRing = uiNodesOf(this.world).drawing(this.shell.screen, "focus ring");
        return this._screenRing;
    }

    private turnTo(ring: Entity): void {
        const before = this._shownRing;
        if (before !== NULL_ENTITY && this.entityManager.exists(before)) setShown(this.world, before, false);
        this._shownRing = ring;
        this._drawn = undefined;
        if (ring !== NULL_ENTITY) setShown(this.world, ring, true);
    }

    private place(ring: Entity, origin: Entity, focused: Entity, edgeRows: number, thickness: number): void {
        const {world} = this, rect = screenRectOf(world, focused), from = screenRectOf(world, origin), isDrawn = drawsShapes(world);
        const aroundX = isDrawn ? AROUND_PX / COLUMN_PX : 0, aroundY = isDrawn ? AROUND_PX / ROW_PX : 0, colour = paletteOf(world).link;
        const {paddingLeft, paddingTop} = this.entityManager.getComponent<UiLayout>(origin, UiLayout)!;
        const x = rect.x - from.x - paddingLeft - aroundX, y = rect.y - from.y - paddingTop - aroundY, width = rect.width + SIDES * aroundX, height = rect.height + edgeRows + SIDES * aroundY;
        const drawn = this._drawn;
        if (drawn !== undefined && drawn.x === x && drawn.y === y && drawn.width === width && drawn.height === height && drawn.thickness === thickness && drawn.colour === colour) return;
        this._drawn = {x, y, width, height, thickness, colour};
        writeInto(world, ring, UiOffset, {x, y});
        writeInto(world, ring, UiSize, {width, height});
        const lines = this.entityManager.getComponent<UiLines>(ring, UiLines)!, {link} = paletteOf(world);
        lines.clear();
        if (isDrawn) drawRoundedFrame(lines, {columns: width, rows: height}, AROUND_PX - GAP_PX - RING_PX * HALF, CORNER_PX, link, thickness);
        else drawRoundedFrame(lines, {columns: width, rows: height}, INSET_ON_CELLS_PX, NO_RADIUS_PX, link, thickness);
    }
}
