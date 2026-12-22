import {EntityQuery} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {formatHudLines, UiText} from "@jsengine/engine/ui";
import type {HudValues} from "@jsengine/engine/ui";
import {SwarmConfig} from "../../../../generated/config";
import type {ControlsMenuConfig} from "../../../../generated/config";
import {controlCodeOf} from "../../../input/controls/boundActions";
import type {SwarmControls} from "../../../input/controls/boundActions";
import {AssignmentResult} from "../../../input/controls/controlChanges";
import type {ControlAssignment} from "../../../input/controls/controlChanges";
import {ControlDevice, controlLabelOf} from "../../../input/controls/controlCodes";
import type {ControlCode} from "../../../input/controls/controlCodes";
import {controlLabelsOf} from "../../../input/controls/reboundHints";
import {swarmControlsOf} from "../../../input/controls/swarmControls";
import type {CaptureTarget} from "./controlCapture";
import {SwarmControlCell, SwarmControlRow} from "./controlsComponents";

const LINE_SEPARATOR = "\n";
const NO_TEXT = "";
const CELL_ROWS = {read: {cell: SwarmControlCell}, write: {text: UiText}};

export class ControlsTexts {
    private readonly _cells: EntityQuery<[typeof SwarmControlCell, typeof UiText]>;
    private readonly _rows: EntityQuery<[typeof SwarmControlRow]>;

    public constructor(private readonly _world: World) {
        this._cells = new EntityQuery(_world, [SwarmControlCell, UiText]);
        this._rows = new EntityQuery(_world, [SwarmControlRow]);
    }

    public targetOf(cell: Readonly<SwarmControlCell>): CaptureTarget {
        const row = this._world.entityManager.getComponent<SwarmControlRow>(cell.row, SwarmControlRow);
        if (row === undefined) throw new Error("A SwarmControlCell in the controls menu names no SwarmControlRow as its row");
        return {action: row.action, device: cell.device};
    }

    public refreshCells(): void {
        const controls = swarmControlsOf(this._world), menu = this.menu();
        this._cells.stream(CELL_ROWS).consume(({cell, text}) => {
            const shown = this.cellText(controls, menu, this.targetOf(cell));
            if (text.text !== shown) text.text = shown;
        });
    }

    public showNotice(notice: Entity, text: string): void {
        const label = this._world.entityManager.getComponent<UiText>(notice, UiText);
        if (label !== undefined && label.text !== text) label.text = text;
    }

    public idleText(): string {
        return this.menu().idleLines.join(LINE_SEPARATOR);
    }

    public resetText(): string {
        return this.menu().resetLines.join(LINE_SEPARATOR);
    }

    public promptText(target: CaptureTarget, reserved: ControlCode | undefined): string {
        const menu = this.menu(), values = {action: this.labelOf(target.action), code: reserved === undefined ? NO_TEXT : controlLabelOf(target.device, reserved)};
        if (reserved !== undefined) return this.text(menu.reservedPromptLines, values);
        return this.text(target.device === ControlDevice.Key ? menu.keyPromptLines : menu.padPromptLines, values);
    }

    public assignmentText(target: CaptureTarget, code: ControlCode, assignment: ControlAssignment): string {
        const menu = this.menu(), values = {action: this.labelOf(target.action), code: controlLabelOf(target.device, code)};
        if (assignment.displaced === undefined) return this.text(menu.changedLines, values);
        const displacedCode = controlCodeOf(swarmControlsOf(this._world), target.device, assignment.displaced);
        return this.text(assignment.result === AssignmentResult.NoneSpare ? menu.noneSpareLines : menu.displacedLines, {
            ...values, displaced: this.labelOf(assignment.displaced), displacedCode: displacedCode === undefined ? menu.unboundText : controlLabelOf(target.device, displacedCode),
        });
    }

    private cellText(controls: SwarmControls, menu: ControlsMenuConfig, target: CaptureTarget): string {
        if (controlCodeOf(controls, target.device, target.action) !== undefined) return controlLabelsOf(controls, target.device, target.action);
        return target.device === ControlDevice.Pad ? menu.stickText : menu.unboundText;
    }

    private labelOf(action: string): string {
        const labels: string[] = [];
        this._rows.stream({read: {row: SwarmControlRow}}).consume(({row}) => {
            if (row.action === action) labels.push(this._world.entityManager.getComponent<UiText>(row.label, UiText)?.text ?? action);
        });
        return labels[0] ?? action;
    }

    private text(lines: readonly string[], values: HudValues): string {
        return formatHudLines(lines, values).join(LINE_SEPARATOR);
    }

    private menu(): ControlsMenuConfig {
        return this._world.resources.get(SwarmConfig).menu.controls;
    }
}
