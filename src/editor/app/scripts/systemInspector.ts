import {commandBufferOf, Resource} from "@jsengine/engine/core";
import type {Component, Entity} from "@jsengine/engine/core";
import type {TextColor} from "@jsengine/engine/rendering";
import {lineWidthUnits, UiInteractable, UiLayout, uiTextMetricsOf} from "@jsengine/engine/ui";
import type {UiTextMetrics, UiTextOverflow} from "@jsengine/engine/ui";
import type {EditorSystemDetails, EditorUnorderedSystem} from "../../editorProtocol";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {
    CHILDREN_SECTION_TITLE, NO_LINKED_SYSTEMS_TEXT, NO_QUERIES_TEXT, ORDER_BLIND_SPOTS_TEXT, QUERIES_SECTION_TITLE, queriesNoteOf, SYSTEM_DETAILS_LOADING_TEXT, systemInspectorKey, systemInspectorSummary,
    systemQueryLines, systemQueryTitle, unorderedSystemLines, UNSTATED_ORDER_SECTION_TITLE,
} from "../../model/systemInspectorSummary";
import type {SharedUseLine, SystemSummaryRow} from "../../model/systemInspectorSummary";
import {columnLayout, fillWidth, fixedWidth, rowLayout, textOf, wrappedTextParts} from "./dialogTree";
import {editorAppLookOf} from "./editorAppLook";
import type {EditorAppLook} from "./editorAppLook";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppSystem} from "./editorAppSystem";
import {inspectorSubjectOf} from "./inspectorSubject";
import {entitiesIncludingDisabled, showIf} from "./shownEntities";
import {EditorAppInspectorEntityParts, EditorAppSystemInspector, EditorAppSystemLink} from "./systemsComponents";
import {addChipLines, chipLines, chipWidth, contentWidthOf, showPadding, topDividerParts, wrapByWidth} from "./systemsLayout";
import {systemsLookOf} from "./systemsLook";
import type {EditorAppSystemsLook} from "./systemsLook";
import {destroyUiTrees} from "./uiTrees";
import {UiTreeBuilder} from "./uiTreeBuilder";

interface InspectorBuild {
    readonly tree: UiTreeBuilder;
    readonly look: EditorAppSystemsLook;
    readonly appLook: EditorAppLook;
    readonly metrics: UiTextMetrics;
    readonly width: number;
}

const NOTHING_BUILT = "";
const NO_ENTITIES: readonly Entity[] = [];
const ELLIPSIS: UiTextOverflow = "ellipsis";
const NO_GAP = 0;

export class EditorAppSystemInspectorPanel extends Resource {
    public builtKey = NOTHING_BUILT;
    public parts: readonly Entity[] = NO_ENTITIES;
}

export function systemLinkParts(name: string, text: string, look: EditorAppSystemsLook): Component[] {
    return [textOf(text, look.linkColor), new UiInteractable(), Object.assign(new EditorAppSystemLink(), {system: name})];
}

export class EditorAppSystemInspectorSystem extends EditorAppSystem {
    private readonly _inspectors = this.createEntityQuery([EditorAppSystemInspector]);
    private readonly _entityParts = this.createEntityQuery([EditorAppInspectorEntityParts]);

    protected onCreate(): void {
        this.requireQueryOrResourceForUpdate(this._inspectors, EditorAppProject);
    }

    onUpdate(): void {
        const resources = this.world.resources;
        const panel = resources.getOrCreate(EditorAppSystemInspectorPanel);
        const project = resources.getOrCreate(EditorAppProject), workspace = project.workspace;
        const selected = workspace?.selectedSystem, subject = inspectorSubjectOf(project);
        const inspectors = entitiesIncludingDisabled(this._inspectors);
        for (const parts of entitiesIncludingDisabled(this._entityParts)) showIf(this.world, parts, subject === "entity");
        for (const inspector of inspectors) showIf(this.world, inspector, subject === "system");
        const inspector = inspectors[0];
        if (inspector === undefined) return;
        const look = systemsLookOf(this.world);
        showPadding(this.world, inspector, look.inspectorPaddingX, look.inspectorPaddingY);
        const width = contentWidthOf(this.world, inspector, look.inspectorPaddingX);
        const key = workspace === undefined || selected === undefined ? NOTHING_BUILT : JSON.stringify([systemInspectorKey(selected, workspace.systems.details, workspace.systems.tree), width]);
        if (key === panel.builtKey) return;
        panel.builtKey = key;
        destroyUiTrees(this.world, commandBufferOf(this.world), panel.parts);
        panel.parts = NO_ENTITIES;
        if (workspace === undefined || selected === undefined) return;
        const tree = new UiTreeBuilder(this.world, "systemInspector");
        const build: InspectorBuild = {tree, look, appLook: editorAppLookOf(this.world), metrics: uiTextMetricsOf(this.world), width};
        panel.parts = this.build(build, inspector, selected, workspace);
        tree.finishReplacingChildrenOf(inspector);
    }

    private build(build: InspectorBuild, inspector: Entity, selected: string, workspace: EditorWorkspace): Entity[] {
        const {tree, look, appLook} = build;
        const details = workspace.systems.details;
        const header = tree.add(inspector, "header", [rowLayout(look.linkGap), fillWidth()]);
        tree.add(header, "name", [Object.assign(textOf(selected, appLook.text), {overflow: ELLIPSIS})]);
        if (details === undefined) return [header, tree.add(inspector, "loading", [textOf(SYSTEM_DETAILS_LOADING_TEXT, appLook.note)])];
        const summary = systemInspectorSummary(details, workspace.systems.tree);
        const kindLink = summary.kindLinkOrNone;
        tree.add(header, "kind", kindLink === undefined ? [textOf(summary.kindText, appLook.note)] : systemLinkParts(kindLink, summary.kindText, look));
        const built = [header, ...summary.rows.map((row, index) => this.summaryRow(build, inspector, row, index))];
        if (details.unordered.length > 0) built.push(this.unstatedOrderSection(build, inspector, details.unordered));
        if (summary.childrenOrNone !== undefined) built.push(this.childrenSection(build, inspector, summary.childrenOrNone));
        if (summary.showsQueries) built.push(this.queriesSection(build, inspector, details));
        return built;
    }

    private labeledRow(build: InspectorBuild, parent: Entity, name: string, label: string): Entity {
        const {tree, look, appLook} = build;
        const row = tree.add(parent, name, [Object.assign(rowLayout(look.inspectorColumnGap, "start", "start"), {paddingTop: look.inspectorRowGap}), fillWidth()]);
        tree.add(row, `${name}Label`, [textOf(label, appLook.note), fixedWidth(look.inspectorLabelWidth)]);
        return row;
    }

    private summaryRow(build: InspectorBuild, inspector: Entity, row: SystemSummaryRow, index: number): Entity {
        const {tree, look, appLook} = build;
        const name = `row${index}`;
        const shown = this.labeledRow(build, inspector, name, row.label);
        if (row.kind === "state") tree.add(shown, `${name}Value`, [textOf(row.text, row.running ? look.runningColor : appLook.text)]);
        else if (row.kind === "text") tree.add(shown, `${name}Value`, [textOf(row.text, appLook.text)]);
        else this.links(build, shown, `${name}Links`, row.names, this.valueWidth(build));
        return shown;
    }

    private valueWidth(build: InspectorBuild): number {
        return build.width - build.look.inspectorLabelWidth - build.look.inspectorColumnGap;
    }

    private links(build: InspectorBuild, parent: Entity, name: string, names: readonly string[], width: number): void {
        const {tree, look, appLook, metrics} = build;
        const column = tree.add(parent, name, [columnLayout(NO_GAP)]);
        if (names.length === 0) {
            tree.add(column, `${name}None`, [textOf(NO_LINKED_SYSTEMS_TEXT, appLook.note)]);
            return;
        }
        wrapByWidth(names, linked => lineWidthUnits(linked, metrics), look.linkGap, width).forEach((line, lineIndex) => {
            const row = tree.add(column, `${name}${lineIndex}`, [rowLayout(look.linkGap)]);
            line.forEach((linked, linkIndex) => tree.add(row, `${name}${lineIndex}Link${linkIndex}`, systemLinkParts(linked, linked, look)));
        });
    }

    private section(build: InspectorBuild, inspector: Entity, name: string, title: string, titleColor: TextColor = build.appLook.note): {readonly outer: Entity, readonly body: Entity} {
        const {tree, look} = build;
        const outer = tree.add(inspector, name, [Object.assign(columnLayout(NO_GAP), {paddingTop: look.inspectorSectionMarginTop}), fillWidth()]);
        const body = tree.add(outer, `${name}Body`, [Object.assign(columnLayout(NO_GAP), {paddingTop: look.inspectorSectionPaddingTop}), fillWidth(), ...topDividerParts(look.inspectorSectionDividerOrNone)]);
        tree.add(body, `${name}Title`, [textOf(look.sectionTitleText(title), titleColor)]);
        return {outer, body};
    }

    private unstatedOrderSection(build: InspectorBuild, inspector: Entity, unordered: readonly EditorUnorderedSystem[]): Entity {
        const {tree, look, appLook} = build;
        const {outer, body} = this.section(build, inspector, "unordered", UNSTATED_ORDER_SECTION_TITLE, appLook.warning);
        unordered.map(unorderedSystemLines).forEach((other, index) => {
            const name = `unordered${index}`;
            const header = tree.add(body, name, [Object.assign(rowLayout(look.linkGap), {paddingTop: look.inspectorQueryGap}), fillWidth()]);
            tree.add(header, `${name}Link`, [...systemLinkParts(other.name, other.name, look)]);
            tree.add(header, `${name}Order`, [textOf(other.orderText, appLook.note)]);
            other.uses.forEach((use, useIndex) => this.sharedUse(build, body, `${name}Use${useIndex}`, use));
        });
        tree.add(body, "orderBlindSpots", [...wrappedTextParts(ORDER_BLIND_SPOTS_TEXT, build.width, appLook.note), Object.assign(new UiLayout(), {paddingTop: look.inspectorQueryGap})]);
        return outer;
    }

    private sharedUse(build: InspectorBuild, parent: Entity, name: string, use: SharedUseLine): void {
        const {tree, look, appLook, metrics} = build;
        const besideLabel = build.width - lineWidthUnits(use.label, metrics) - look.inspectorColumnGap;
        const fitsBeside = use.chips.every(chip => chipWidth(chip, look, metrics) <= besideLabel);
        const layout = fitsBeside ? rowLayout(look.inspectorColumnGap, "start", "start") : columnLayout(look.entryLineGap);
        const outer = tree.add(parent, name, [Object.assign(layout, {paddingTop: look.inspectorRowGap}), fillWidth()]);
        tree.add(outer, `${name}Label`, [textOf(use.label, appLook.note)]);
        const chips = tree.add(outer, `${name}Chips`, [columnLayout(look.entryLineGap)]);
        addChipLines(tree, chips, `${name}Chip`, chipLines(use.chips, fitsBeside ? besideLabel : build.width, look, metrics), look, appLook);
    }

    private childrenSection(build: InspectorBuild, inspector: Entity, children: readonly string[]): Entity {
        const section = this.section(build, inspector, "children", CHILDREN_SECTION_TITLE);
        this.links(build, section.body, "childLinks", children, build.width);
        return section.outer;
    }

    private queriesSection(build: InspectorBuild, inspector: Entity, details: EditorSystemDetails): Entity {
        const {tree, look, appLook, metrics} = build;
        const {outer, body: section} = this.section(build, inspector, "queries", QUERIES_SECTION_TITLE);
        if (details.queries.length === 0) {
            tree.add(section, "noQueries", [textOf(NO_QUERIES_TEXT, appLook.note)]);
            return outer;
        }
        details.queries.forEach((query, queryIndex) => {
            const name = `query${queryIndex}`;
            tree.add(section, `${name}Title`, [textOf(look.sectionTitleText(systemQueryTitle(queryIndex)), appLook.note), Object.assign(new UiLayout(), {paddingTop: look.inspectorQueryGap})]);
            systemQueryLines(query).forEach((line, lineIndex) => {
                const row = this.labeledRow(build, section, `${name}Line${lineIndex}`, line.label);
                const chips = tree.add(row, `${name}Line${lineIndex}Chips`, [columnLayout(look.entryLineGap)]);
                addChipLines(tree, chips, `${name}Line${lineIndex}Chip`, chipLines(line.chips, this.valueWidth(build), look, metrics), look, appLook);
            });
        });
        const note = queriesNoteOf(details);
        if (note !== undefined) tree.add(section, "accessNote", [textOf(note, appLook.note)]);
        return outer;
    }
}
