import {commandBufferOf, Resource, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup, TextColor} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {listThemeOf, UiBox, UiInteractable, UiText, uiTextMetricsOf} from "@jsengine/engine/ui";
import type {UiTextOverflow} from "@jsengine/engine/ui";
import type {EditorEntitySystem} from "../../editorProtocol";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {ACCESS_NOT_RECORDED_TEXT, entitySystemsPlaceholderText, entitySystemsShownOf, groupPathText} from "../../model/entitySystemsPanel";
import type {EntitySystemsShown} from "../../model/entitySystemsPanel";
import {isRunningSystem, systemStateText} from "../../model/systemTree";
import {columnLayout, fillWidth, rowLayout, textOf} from "./dialogTree";
import {editorAppLookOf} from "./editorAppLook";
import type {EditorAppLook} from "./editorAppLook";
import {EditorAppProject} from "./editorAppProject";
import {entitiesIncludingDisabled, showIf} from "./shownEntities";
import {shownInUi} from "./shownInUi";
import {EditorAppEntitySystems, EditorAppEntitySystemsHeading, EditorAppEntitySystemsPlaceholder, EditorAppSystemLink} from "./systemsComponents";
import {addChipLines, chipLines, contentWidthOf, dividerParts, showPadding} from "./systemsLayout";
import {systemsLookOf} from "./systemsLook";
import type {EditorAppSystemsLook} from "./systemsLook";
import {destroyUiTrees} from "./uiTrees";
import {UiTreeBuilder} from "./uiTreeBuilder";

const NO_ENTITIES: readonly Entity[] = [];
const NO_SYSTEMS: readonly EditorEntitySystem[] = [];
const NOTHING_BUILT = "";
const NO_TEXT = "";
const ELLIPSIS: UiTextOverflow = "ellipsis";

export class EditorAppEntitySystemsPanel extends Resource {
    public workspace: EditorWorkspace | undefined = undefined;
    public visible = false;
    public builtKey = NOTHING_BUILT;
    public entries: readonly Entity[] = NO_ENTITIES;
    public readonly entrySystems = new Map<Entity, string>();
}

function nameParts(system: EditorEntitySystem, appLook: EditorAppLook): UiText {
    return Object.assign(textOf(system.name, isRunningSystem(system) ? appLook.text : appLook.note), {overflow: ELLIPSIS});
}

function shownSystemsOf(shown: EntitySystemsShown): readonly EditorEntitySystem[] {
    return shown.kind === "shown" ? shown.systems : NO_SYSTEMS;
}

export class EditorAppEntitySystemsSystem extends System {
    private readonly _lists = this.createEntityQuery([EditorAppEntitySystems]);
    private readonly _placeholders = this.createEntityQuery([EditorAppEntitySystemsPlaceholder, UiText]);
    private readonly _headings = this.createEntityQuery([EditorAppEntitySystemsHeading, UiText]);

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._lists);
        this.requireAnyForUpdate(this._placeholders);
    }

    onUpdate(): void {
        const resources = this.world.resources;
        const panel = resources.getOrCreate(EditorAppEntitySystemsPanel);
        const workspace = resources.getOrCreate(EditorAppProject).workspace;
        if (workspace !== panel.workspace) {
            panel.workspace = workspace;
            panel.visible = false;
        }
        const lists = entitiesIncludingDisabled(this._lists), placeholders = entitiesIncludingDisabled(this._placeholders), headings = entitiesIncludingDisabled(this._headings);
        const visible = [...lists, ...placeholders, ...headings].some(entity => shownInUi(this.world, entity));
        if (visible !== panel.visible) {
            panel.visible = visible;
            workspace?.showEntitySystemsPanel(visible);
        }
        const shown: EntitySystemsShown = workspace === undefined ? {kind: "selectOne"} : entitySystemsShownOf(workspace);
        const look = systemsLookOf(this.world);
        this.showTexts(placeholders, entitySystemsPlaceholderText(shown), look.placeholderPaddingX, look.placeholderPaddingY);
        this.showTexts(headings, shown.kind === "shown" ? shown.heading : undefined, look.headingPaddingX, look.headingPaddingY);
        const systems = shownSystemsOf(shown);
        for (const list of lists) {
            showIf(this.world, list, systems.length > 0);
            this.showEntries(panel, list, systems, look);
        }
        this.showSelected(panel, workspace?.selectedSystem);
    }

    private showTexts(entities: readonly Entity[], textOrNone: string | undefined, paddingX: number, paddingY: number): void {
        const wanted = textOrNone ?? NO_TEXT;
        for (const entity of entities) {
            showIf(this.world, entity, textOrNone !== undefined);
            showPadding(this.world, entity, paddingX, paddingY);
            const text = this.entityManager.getComponent<UiText>(entity, UiText);
            if (text !== undefined && text.text !== wanted) text.text = wanted;
        }
    }

    private showEntries(panel: EditorAppEntitySystemsPanel, list: Entity, systems: readonly EditorEntitySystem[], look: EditorAppSystemsLook): void {
        const metrics = uiTextMetricsOf(this.world);
        const width = contentWidthOf(this.world, list, look.entryPaddingX);
        const wrapped = systems.map(system => chipLines(system.components.map(({typeName, access}) => ({typeName, access})), width, look, metrics));
        const key = JSON.stringify([systems, wrapped.map(lines => lines.map(line => line.length))]);
        if (key === panel.builtKey) return;
        panel.builtKey = key;
        destroyUiTrees(this.world, commandBufferOf(this.world), panel.entries);
        panel.entrySystems.clear();
        const appLook = editorAppLookOf(this.world);
        const tree = new UiTreeBuilder(this.world, "entitySystems");
        panel.entries = systems.map((system, index) => {
            const entry = tree.add(list, `entry${index}`, [
                new UiBox(), Object.assign(columnLayout(look.entryLineGap), {paddingLeft: look.entryPaddingX, paddingRight: look.entryPaddingX, paddingTop: look.entryPaddingY, paddingBottom: look.entryPaddingY}),
                new UiInteractable(), fillWidth(), Object.assign(new EditorAppSystemLink(), {system: system.name}), ...dividerParts(look.entryDividerOrNone),
            ]);
            panel.entrySystems.set(entry, system.name);
            const heading = tree.add(entry, `entry${index}Heading`, [rowLayout(look.linkGap), fillWidth()]);
            tree.add(heading, `entry${index}Name`, [nameParts(system, appLook), fillWidth()]);
            tree.add(heading, `entry${index}State`, [textOf(systemStateText(system), isRunningSystem(system) ? look.runningColor : appLook.note)]);
            const path = groupPathText(system);
            if (path !== NO_TEXT) tree.add(entry, `entry${index}Group`, [Object.assign(textOf(path, appLook.note), {overflow: ELLIPSIS}), fillWidth()]);
            addChipLines(tree, entry, `entry${index}Chips`, wrapped[index], look, appLook);
            if (!system.accessRecorded) tree.add(entry, `entry${index}Note`, [textOf(ACCESS_NOT_RECORDED_TEXT, appLook.note)]);
            return entry;
        });
        tree.finishReplacingChildrenOf(list);
    }

    private showSelected(panel: EditorAppEntitySystemsPanel, selected: string | undefined): void {
        const theme = listThemeOf(this.world), entityManager = this.entityManager;
        for (const [entry, system] of panel.entrySystems) {
            const box = entityManager.exists(entry) ? entityManager.getComponent<UiBox>(entry, UiBox) : undefined;
            if (box === undefined) continue;
            const background = system === selected ? theme.selectedRowBackground : TextColor.DEFAULT;
            const hovered = system === selected ? background : theme.hoveredRowBackground;
            if (box.background === background && box.hoveredBackground === hovered) continue;
            box.background = background;
            box.hoveredBackground = hovered;
        }
    }
}
