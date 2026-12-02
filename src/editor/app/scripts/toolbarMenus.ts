import {EntityCommandBufferSystem, NULL_ENTITY, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {closeUiMenu, EMITS_CANCEL, openUiContextMenu, UiEvents, UiInteractable, UiPopup, UiRect, UiText, UiTooltip} from "@jsengine/engine/ui";
import type {MenuEntry} from "../../model/commandMenuEntries";
import {gameViewAspectMenu, snapMenu} from "../../model/editorMenus";
import {FREE_ASPECT} from "../../model/gameViewAspect";
import {ASPECT_TITLE, dropdownText, SNAP_STEPS_TEXT, SNAP_STEPS_TITLE, TARGET_TITLE} from "../../model/toolbarTexts";
import {CommandUiMenu} from "./commandMenuItems";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppToolbarMenu} from "./menuComponents";

export const NO_TARGET_CHOICE_REASON = "The editor app runs the game on its own backend; choosing a target is not available in the editor app yet";

interface ToolbarMenuKind {
    readonly title: string;

    text(project: EditorAppProject): string;

    problem(project: EditorAppProject): string | undefined;

    entries(project: EditorAppProject): MenuEntry[];
}

interface OpenToolbarMenu {
    readonly button: Entity;
    readonly root: Entity;
    readonly menu: CommandUiMenu;
    shown: boolean;
}

const NO_TARGET_TEXT = "No target";
const NO_ITEMS = 0;
const NO_PROBLEM = undefined;
const NO_ENTRIES: MenuEntry[] = [];
const INCLUDE_DISABLED = true;
const MENU_BUTTONS = {read: {menu: EditorAppToolbarMenu}, write: {text: UiText, interactable: UiInteractable}};
const EVERY_BUTTON = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED};
const TOOLBAR_MENU_KINDS: ReadonlyMap<string, ToolbarMenuKind> = new Map<string, ToolbarMenuKind>([
    ["snapSteps", {title: SNAP_STEPS_TITLE, text: () => SNAP_STEPS_TEXT, problem: () => NO_PROBLEM, entries: project => snapMenu(project.commands)}],
    ["gameTarget", {title: TARGET_TITLE, text: project => project.session?.frames.backend ?? NO_TARGET_TEXT, problem: () => NO_TARGET_CHOICE_REASON, entries: () => NO_ENTRIES}],
    ["gameViewAspect", {
        title: ASPECT_TITLE,
        text: () => FREE_ASPECT.label,
        problem: project => project.commands.view.gameViewAspect.stateOf(FREE_ASPECT.id).reason,
        entries: project => gameViewAspectMenu(project.commands),
    }],
]);

function menuKindOf(menu: string): ToolbarMenuKind {
    const kind = TOOLBAR_MENU_KINDS.get(menu);
    if (kind === undefined) throw new Error(`EditorAppToolbarMenu names "${menu}", which is not one of ${[...TOOLBAR_MENU_KINDS.keys()].join(", ")}`);
    return kind;
}

export function toolbarMenuTooltip(kind: ToolbarMenuKind, problem: string | undefined): string {
    return problem === undefined ? kind.title : `${kind.title}: ${problem}`;
}

export class EditorAppToolbarMenuSystem extends System {
    private readonly _buttons = this.createEntityQuery([EditorAppToolbarMenu, UiText, UiInteractable]);
    private _open: OpenToolbarMenu | undefined;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._buttons);
        this.world.ensureSystemExists(EntityCommandBufferSystem);
    }

    onUpdate(): void {
        const project = this.world.resources.getOrCreate(EditorAppProject);
        const events = this.world.resources.tryGet(UiEvents);
        this.followOpenMenu(events);
        this._buttons.stream(MENU_BUTTONS, EVERY_BUTTON).consume(({entity, menu, text, interactable}) => {
            const kind = menuKindOf(menu.menu);
            if (events?.clicked(entity) === true) this.toggle(entity, kind, project);
            const problem = kind.problem(project);
            const tooltip = this.entityManager.getComponent<UiTooltip>(entity, UiTooltip);
            const tooltipText = toolbarMenuTooltip(kind, problem);
            if (tooltip !== undefined && tooltip.text !== tooltipText) tooltip.text = tooltipText;
            const label = dropdownText(kind.text(project)), disabled = problem !== undefined;
            if (text.text === label && interactable.disabled === disabled) return Unchanged;
            text.text = label;
            interactable.disabled = disabled;
            return undefined;
        });
    }

    private followOpenMenu(events: UiEvents | undefined): void {
        const open = this._open;
        if (open === undefined) return;
        for (const choice of events?.of("choose") ?? []) {
            if (choice.target === open.button) open.menu.run(choice.id);
        }
        const popup = this.entityManager.exists(open.root) ? this.entityManager.getComponent<UiPopup>(open.root, UiPopup) : undefined;
        if (popup !== undefined && popup.anchor === NULL_ENTITY) popup.anchor = open.button;
        if (popup !== undefined && !popup.closing) open.shown = true;
        else if (open.shown) this._open = undefined;
    }

    private toggle(button: Entity, kind: ToolbarMenuKind, project: EditorAppProject): void {
        const open = this._open;
        if (open !== undefined) {
            if (this.entityManager.exists(open.root)) closeUiMenu(this.world, open.root, EMITS_CANCEL);
            this._open = undefined;
            if (open.button === button) return;
        }
        const rect = this.entityManager.getComponent<UiRect>(button, UiRect);
        const menu = new CommandUiMenu(kind.entries(project));
        if (rect === undefined || menu.items.length === NO_ITEMS) return;
        const root = openUiContextMenu(this.world, button, menu.items, rect.x, rect.y + rect.height);
        this._open = root === NULL_ENTITY ? undefined : {button, root, menu, shown: false};
    }
}
