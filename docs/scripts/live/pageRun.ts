import type {Component, Entity, World} from "@jsengine/engine/core";
import {HALF} from "@jsengine/engine/math";
import {DEFAULT_TEXT_BACKGROUND_RGB, resolveTextColorRgb} from "@jsengine/engine/rendering";
import {LocalPosition} from "@jsengine/engine/translation";
import {UiOffset} from "@jsengine/engine/ui";
import {paletteOf} from "../look/readerLook";
import {UNIT_ASPECT} from "../look/readerMetrics";
import {screenRectOf} from "../look/screenRect";
import {headingReadIn} from "../page/pagePosition";
import type {ShownPage} from "../shell/reader";
import {SCROLLBAR_COLUMNS} from "../shell/shellLayout";
import {writeSetting} from "./liveField";
import type {LiveValue} from "./liveValue";
import {liveWorldsOf} from "./liveWorlds";
import {ENABLED_ENTITIES} from "./sceneView";
import type {SceneView} from "./sceneView";
import type {WorldPlace} from "./worldPlace";

const VIEW = "RunView";
const SECTION = "RunSection";
const PIECE = "RunPiece";
const RENDER_SETTINGS = "PixelRenderSettings";
const MOST_UNIT_ROWS = 2;
const LEAST_UNITS_BESIDE = 5.2;
const STRIP_UNITS_DOWN = 4.5;
const STRIP_INSET_COLUMNS = 0.5;
const STRIP_GAP_COLUMNS = 1.5;
const FRAMES_BETWEEN_LOOKS = 6;
const NO_HEADING = "";

interface SectionInPage {
    readonly heading: string;
    readonly middle: number;
    readonly columns: number;
    readonly top: number;
    readonly rows: number;
    readonly gapRows: number;
}

type Fields = Record<string, unknown>;

export class PageRun {
    private readonly _sections: Entity[] = [];
    private _ownColour: number | undefined;
    private _framesToLook = 0;
    private _unitRows = MOST_UNIT_ROWS;

    public constructor(private readonly world: World, private readonly view: SceneView) {
    }

    public static isIn(view: SceneView): boolean {
        return view.hasComponent(VIEW);
    }

    public show(shown: ShownPage, place: WorldPlace, topRows: number): void {
        const isStrip = place.form === "strip", {size} = place, {layout: {page}, widest} = shown;
        const beside = Math.min(widest.left, page.width - SCROLLBAR_COLUMNS - widest.left - widest.columns) * UNIT_ASPECT;
        this._unitRows = isStrip ? size.rows / STRIP_UNITS_DOWN : Math.min(MOST_UNIT_ROWS, beside / LEAST_UNITS_BESIDE);
        this.colour(isStrip);
        const [view] = this.view.entitiesWith(VIEW, ENABLED_ENTITIES), columns = isStrip ? size.columns : page.width - SCROLLBAR_COLUMNS, rows = isStrip ? size.rows : page.height;
        if (view === undefined) return;
        this.write(view, VIEW, {widthUnits: this.across(isStrip ? columns : size.columns), heightUnits: this.down(size.rows), isStrip, trackUnits: this.across(columns), shownUnits: this.down(rows)});
        this.put(view, (isStrip ? columns : size.columns) * HALF, topRows + rows * HALF);
        if (this._framesToLook-- > 0) return;
        this._framesToLook = FRAMES_BETWEEN_LOOKS;
        this.setSections(isStrip ? [this.sectionInStrip(shown, place)] : this.sectionsOf(shown));
        this.writeNumbers(shown);
    }

    private colour(isStrip: boolean): void {
        const type = this.view.registry?.resourceByName(RENDER_SETTINGS)?.ctor, settings = type === undefined ? undefined : this.view.child.resources.tryGet(type) as unknown as {backgroundColor: number} | undefined;
        if (settings === undefined) return;
        const own = this._ownColour ??= settings.backgroundColor;
        settings.backgroundColor = isStrip ? own : resolveTextColorRgb(paletteOf(this.world).page, DEFAULT_TEXT_BACKGROUND_RGB);
    }

    private sectionsOf({article, widest, built: {blocks}}: ShownPage): readonly SectionInPage[] {
        const page = screenRectOf(this.world, article), starts = blocks.filter(({startsSection}) => startsSection);
        const tops = starts.map(({entity}) => screenRectOf(this.world, entity).y - page.y);
        return starts.map(({headingId, gapRows}, index) => ({
            heading: headingId ?? NO_HEADING, middle: widest.left + widest.columns * HALF, columns: widest.columns, top: tops[index],
            rows: (tops[index + 1] ?? page.height) - tops[index], gapRows,
        }));
    }

    private sectionInStrip(shown: ShownPage, {controls, reset, size}: WorldPlace): SectionInPage {
        const {blocks} = shown.built, read = headingReadIn(this.world, shown), at = blocks.findIndex(({headingId}) => headingId === read);
        const heading = blocks.findLast(({startsSection}, index) => startsSection && index <= Math.max(at, 0))?.headingId ?? NO_HEADING;
        const buttons = [controls!.pause.entity, reset, controls!.strip!.fold].map(button => this.world.entityManager.getComponent<UiOffset>(button, UiOffset)!.x);
        const right = Math.max(size.columns * HALF, Math.min(...buttons) - STRIP_GAP_COLUMNS), columns = right - STRIP_INSET_COLUMNS;
        return {heading, middle: STRIP_INSET_COLUMNS + columns * HALF, columns, top: 0, rows: size.rows, gapRows: 0};
    }

    private setSections(sections: readonly SectionInPage[]): void {
        const {entityManager} = this.view.child, type = this.view.registry!.byName(SECTION)!;
        if (this._sections.length === 0) for (const entity of [...this.view.entitiesWith(SECTION, ENABLED_ENTITIES)]) entityManager.destroyEntity(entity);
        for (const surplus of this._sections.splice(sections.length)) entityManager.destroyEntity(surplus);
        sections.forEach(({heading, middle, columns, top, rows, gapRows}, index) => {
            const entity = this._sections[index] ??= entityManager.createEntity("section", [new LocalPosition(), type.create() as Component]);
            this.write(entity, SECTION, {heading, heightUnits: this.down(rows), gapUnits: this.down(gapRows), textWidthUnits: this.across(columns)});
            this.put(entity, middle, top);
        });
    }

    private writeNumbers({built: {blocks}, page}: ShownPage): void {
        const live = liveWorldsOf(this.world).page;
        if (live === undefined || page === undefined || blocks.length === 0) return;
        live.plans.forEach(({image, heading}, index) => {
            if (image !== undefined) for (const value of live.worlds[index].values) this.writeNumber(value, heading);
        });
    }

    private writeNumber({name: {owner, path}, current}: LiveValue, heading: string): void {
        if (current === undefined) return;
        const {child, registry} = this.view, resource = registry?.resourceByName(owner)?.ctor, type = registry?.byName(owner)?.ctor;
        const settings = resource === undefined ? undefined : child.resources.tryGet(resource);
        if (settings !== undefined) writeSetting(settings, path, current);
        if (type === undefined) return;
        for (const entity of [...this.view.entitiesWith(PIECE, ENABLED_ENTITIES)]) {
            const {section, takesNumbers} = this.partOf(entity, PIECE), part = child.entityManager.getComponent(entity, type);
            if (takesNumbers === true && section === heading && part !== undefined) writeSetting(part, path, current);
        }
    }

    private across(columns: number): number {
        return Math.fround(columns * UNIT_ASPECT / this._unitRows);
    }

    private down(rows: number): number {
        return Math.fround(rows / this._unitRows);
    }

    private put(entity: Entity, columns: number, rows: number): void {
        const position = this.view.child.entityManager.getComponent<LocalPosition>(entity, LocalPosition)!, x = this.across(columns), y = -this.down(rows);
        if (position.x !== x) position.x = x;
        if (position.y !== y) position.y = y;
    }

    private write(entity: Entity, name: string, fields: Fields): void {
        const part = this.partOf(entity, name);
        for (const [key, value] of Object.entries(fields)) if (part[key] !== value) part[key] = value;
    }

    private partOf(entity: Entity, name: string): Fields {
        return this.view.child.entityManager.getComponent(entity, this.view.registry!.byName(name)!.ctor) as unknown as Fields;
    }
}
