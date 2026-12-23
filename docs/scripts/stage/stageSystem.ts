import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, System, SystemCtor} from "@jsengine/engine/core";
import {HostedProjects} from "@jsengine/engine/hostedWorlds";
import {UiEvents, UiFocus} from "@jsengine/engine/ui";
import {drawsShapes, readerMetricsOf} from "../look/readerMetrics";
import {textWidthOf} from "../look/textWidth";
import type {PlacedExample} from "../page/pageBuilder";
import {lastBlockAbove, positionIn, rowsOfBlock, rowsOfEntry, scrollOf} from "../page/pagePosition";
import {readerOf} from "../shell/reader";
import type {Reader, ShownPage} from "../shell/reader";
import {ReaderSystem} from "../shell/readerSystem";
import {ReaderShellSystem} from "../shell/shellSystem";
import {controlLabel} from "./exampleControl";
import {pictureFinderOf} from "./pictures";
import {NO_WORD, stageOf} from "./stage";
import type {Stage} from "./stage";
import {stageMeasuresOf, stageRoomOf} from "./stageMeasures";
import {StageSlot} from "./stageSlot";

const PASSED_PART_OF_VIEW = 0.4;
const SEEN_ENOUGH = 0.7;
const FIRST_SLOT = 0;

export class ReaderStageSystem extends ReaderSystem {
    private _slots: StageSlot[] = [];
    private _address: string | undefined;
    private _frameWithKeys: Entity | undefined;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ReaderShellSystem];
    }

    onUpdate(): void {
        const reader = readerOf(this.world), stage = stageOf(this.world), {shown} = reader;
        if (shown === undefined) return;
        if (shown.page?.address !== this._address) this.clear(shown.page?.address);
        const {examples} = shown.built, active = this.activeSlot(shown, examples), isBesideText = shown.layout.stage !== undefined;
        this._slots = examples.map((example, index) => this.filled(this._slots[index], shown, example));
        this._slots.forEach((slot, index) => slot.show(!isBesideText || index === active));
        const slot = this._slots[active];
        stage.show(slot);
        this.passKeys(slot, stage);
        const canRun = this.world.resources.tryGet(HostedProjects) !== undefined;
        for (const other of this._slots) if (canRun && other !== slot) other.rest();
        if (canRun) slot?.update(reader.panel === "none" && slot.visiblePart > 0);
        if (slot !== undefined) this.scroll(reader, stage, slot, examples[active]);
    }

    private clear(address: string | undefined): void {
        stageOf(this.world).show(undefined);
        for (const slot of this._slots) slot.end();
        this._slots = [];
        this._address = address;
    }

    private activeSlot(shown: ShownPage, examples: readonly PlacedExample[]): number {
        const scrolled = scrollOf(this.world, shown.scroller)?.scrollY ?? 0;
        const passed = lastBlockAbove(this.world, shown, scrolled + shown.layout.page.height * PASSED_PART_OF_VIEW);
        return Math.max(FIRST_SLOT, examples.findLastIndex(example => example.block <= passed));
    }

    private filled(known: StageSlot | undefined, {layout}: ShownPage, example: PlacedExample): StageSlot {
        const {world} = this, metrics = readerMetricsOf(world), place = example.place ?? this.shell.stage;
        const slot = known ?? new StageSlot(world, place, example);
        const room = stageRoomOf(layout, metrics, drawsShapes(world));
        const measures = stageMeasuresOf(room, metrics, textWidthOf(world), {picture: pictureFinderOf(world)(example.picturePath), controlLabels: slot.example.controls.map(({component, field}) => controlLabel(component, field))});
        slot.fit(place, measures, {columns: room.columns, rows: layout.page.height - metrics.topRows});
        return slot;
    }

    private passKeys(slot: StageSlot | undefined, stage: Stage): void {
        const {world} = this, focus = world.resources.getOrCreate(UiFocus), clicks = world.resources.getOrCreate(UiEvents).of("click");
        if (slot === undefined) return;
        const enter = clicks.find(({target}) => target === slot.frame);
        if (enter !== undefined) {
            this._frameWithKeys = enter.origin === slot.frame && focus.focused === slot.frame ? slot.frame : undefined;
            slot.giveKeys();
        }
        if (slot.hasKeys) {
            stage.chosenWord = NO_WORD;
        } else if (this._frameWithKeys !== undefined) {
            if (this._frameWithKeys === slot.frame && focus.focused === NULL_ENTITY) focus.focus(slot.frame);
            this._frameWithKeys = undefined;
        }
    }

    private scroll(reader: Reader, stage: Stage, slot: StageSlot, example: PlacedExample): void {
        const {shown} = reader;
        if (stage.wantsText && shown !== undefined) {
            reader.wantedRows = rowsOfEntry(this.world, shown, {place: shown.entry.place, position: stage.textPosition});
            stage.textPosition = undefined;
        } else if (stage.wantsToBeSeen && example.place !== undefined && shown !== undefined && slot.visiblePart < SEEN_ENOUGH) {
            stage.textPosition ??= positionIn(this.world, shown);
            reader.wantedRows = rowsOfBlock(this.world, shown, example.block);
        }
        stage.wantsText = false;
        stage.wantsToBeSeen = false;
    }
}
