import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Component, Entity, World} from "@jsengine/engine/core";
import {errorText} from "@jsengine/engine/debugging";
import {UiColorFieldState, UiDropdownState, UiFocus, UiState, UiTextField} from "@jsengine/engine/ui";
import type {EditorFieldValue} from "../../editorProtocol";
import type {FieldDrawer, FieldDrawerContext, FieldDrawerEdit} from "../../project/editorExtensions";
import {editorAppLookOf} from "./editorAppLook";
import {fieldDrawerFactoryOf, fieldTypeNameOf} from "./fieldDrawers";
import {fillWidth, invalidEdit, NO_EDIT, valuesEdit, widgetOf} from "./inspectorDrawer";
import type {DrawerContext, DrawerEdit, DrawerEvent, InspectorDrawer} from "./inspectorDrawer";
import {rowLayout} from "./inspectorFoldoutParts";
import {foldoutPathOf, partName} from "./nestedFieldRows";

type ProblemReport = (error: unknown) => void;

const SHOWN = true;
const NOT_YET_SHOWN = false;

function popupOpen(world: World, widget: Entity): boolean {
    const state = widgetOf(world, widget, UiColorFieldState) ?? widgetOf(world, widget, UiDropdownState);
    return state !== undefined && (state.opening || state.popup !== NULL_ENTITY);
}

function inUse(world: World, widget: Entity): boolean {
    const typing = world.resources.tryGet(UiFocus)?.focused === widget && widgetOf(world, widget, UiTextField) !== undefined;
    return typing || widgetOf(world, widget, UiState)?.pressed === true || popupOpen(world, widget);
}

function problemReportOf(context: DrawerContext, typeName: string): ProblemReport {
    const reported = new Set<string>();
    return error => {
        const text = errorText(error);
        if (reported.has(text)) return;
        reported.add(text);
        context.services.reportError(new Error(`The field drawer for "${typeName}" failed on ${foldoutPathOf(context)}: ${text}`));
    };
}

class ExtensionControls {
    private readonly childrenByParent = new Map<Entity, Entity[]>();
    private readonly block: Entity;
    private built = false;

    public constructor(private readonly context: DrawerContext) {
        this.block = context.spawn("extension", [rowLayout(editorAppLookOf(context.world)), fillWidth()]);
    }

    public fieldContext(typeName: string): FieldDrawerContext {
        const {world, field, inspected} = this.context;
        return {
            world,
            componentName: inspected.typeName,
            field: {key: field.key, kind: field.kind, typeName},
            spawn: (name, components) => this.spawnUnder(this.block, name, components),
            spawnUnder: (parent, name, components) => this.spawnUnder(parent, name, components),
        };
    }

    public adopt(): void {
        this.built = true;
        for (const [parent, children] of this.childrenByParent) this.context.services.adopt(parent, children);
    }

    public discard(): void {
        this.built = true;
        for (const children of this.childrenByParent.values()) for (const child of children) this.context.services.discard(child);
    }

    private spawnUnder(parent: Entity, name: string, components: readonly Component[]): Entity {
        if (this.built) throw new Error(`"${name}" was spawned after the drawer was created; spawn every control while creating it and enable or disable them later`);
        const child = this.context.services.spawnUnder(parent, partName(foldoutPathOf(this.context), name), components);
        const children = this.childrenByParent.get(parent);
        if (children === undefined) this.childrenByParent.set(parent, [child]);
        else children.push(child);
        return child;
    }
}

class ExtensionDrawer implements InspectorDrawer {
    public readonly widgets: readonly Entity[];
    public readonly coalesces: boolean;

    public constructor(private readonly context: DrawerContext, private readonly drawer: FieldDrawer, private readonly report: ProblemReport) {
        this.widgets = drawer.controls;
        this.coalesces = drawer.dragIsOneUndoStep === true;
    }

    public show(values: readonly EditorFieldValue[]): boolean {
        if (!this.controlsExist()) return NOT_YET_SHOWN;
        this.attempt(() => this.drawer.show(values));
        return SHOWN;
    }

    public editing(): boolean {
        const {drawer} = this;
        const ownAnswer = drawer.editing === undefined ? undefined : this.attempt(() => drawer.editing!());
        return ownAnswer ?? this.widgets.some(widget => inUse(this.context.world, widget));
    }

    public edited(target: Entity, event: DrawerEvent, values: readonly EditorFieldValue[]): DrawerEdit | undefined {
        return this.attempt(() => {
            const edit = this.drawer.edited(target, event, values);
            return edit === undefined ? NO_EDIT : this.checkedEdit(edit, values.length);
        });
    }

    public update(): void {
        if (this.controlsExist()) this.attempt(() => this.drawer.update?.());
    }

    private checkedEdit(edit: FieldDrawerEdit, valueCount: number): DrawerEdit {
        if ("problem" in edit) return invalidEdit(edit.problem);
        if (edit.values.length !== valueCount) throw new Error(`edited() returned ${edit.values.length} values for ${valueCount} selected`);
        return valuesEdit(edit.values);
    }

    private controlsExist(): boolean {
        return this.widgets.every(widget => this.context.world.entityManager.exists(widget));
    }

    private attempt<T>(work: () => T): T | undefined {
        try {
            return work();
        } catch (error) {
            this.report(error);
            return undefined;
        }
    }
}

export function extensionDrawerOrNone(context: DrawerContext, values: readonly EditorFieldValue[]): InspectorDrawer | undefined {
    const factory = fieldDrawerFactoryOf(context.world, context.field), typeName = fieldTypeNameOf(context.field);
    if (factory === undefined || typeName === undefined) return undefined;
    const report = problemReportOf(context, typeName), controls = new ExtensionControls(context);
    try {
        const drawer = new ExtensionDrawer(context, factory(controls.fieldContext(typeName), values), report);
        controls.adopt();
        return drawer;
    } catch (error) {
        controls.discard();
        report(error);
        return undefined;
    }
}
