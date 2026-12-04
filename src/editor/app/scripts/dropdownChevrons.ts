import {System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import type {TextColor} from "@jsengine/engine/rendering";
import {Children, Parent, TranslationSystemGroup} from "@jsengine/engine/translation";
import {dropdownThemeOf, UiDropdown, UiInteractable} from "@jsengine/engine/ui";
import {UiLines} from "@jsengine/engine/ui/lines";
import {chevronParts, drawChevron} from "./chevron";
import {editorAppLookOf} from "./editorAppLook";
import {EditorAppDropdownChevron} from "./lookComponents";

const INCLUDE_DISABLED = true;
const DROPDOWNS = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED};
const CHEVRON_NAME_SUFFIX = ".chevron";
const UNNAMED_DROPDOWN = "dropdown";

interface ShownChevron {
    readonly chevron: Entity;
    color: TextColor;
}

export class EditorAppDropdownChevronSystem extends System {
    private readonly _dropdowns = this.createEntityQuery([UiDropdown]);
    private readonly _shownChevrons = this.createEntityQuery([EditorAppDropdownChevron]);
    private readonly _chevrons = new Map<Entity, ShownChevron>();
    private readonly _wanted = new Map<Entity, TextColor>();

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._dropdowns);
        this.requireAnyForUpdate(this._shownChevrons);
    }

    onUpdate(): void {
        const color = editorAppLookOf(this.world).chevronColorOrNone;
        if (color === undefined) return;
        const disabledColor = dropdownThemeOf(this.world).disabledColor, wanted = this._wanted;
        wanted.clear();
        this._dropdowns.stream({optional: {interactable: UiInteractable}}, DROPDOWNS).consume(({entity, interactable}) => {
            wanted.set(entity, interactable?.disabled === true ? disabledColor : color);
        });
        for (const [dropdown, shown] of [...this._chevrons]) if (!wanted.has(dropdown)) this.forget(dropdown, shown.chevron);
        for (const [dropdown, shownColor] of wanted) this.show(dropdown, shownColor);
    }

    private show(dropdown: Entity, color: TextColor): void {
        const entityManager = this.entityManager, shown = this._chevrons.get(dropdown);
        if (shown === undefined || !this.isChevronOf(shown.chevron, dropdown)) {
            this._chevrons.set(dropdown, {chevron: this.spawn(dropdown, color), color});
            return;
        }
        if (shown.color === color) return;
        shown.color = color;
        const lines = entityManager.getComponent<UiLines>(shown.chevron, UiLines);
        if (lines !== undefined) drawChevron(lines, color);
    }

    private isChevronOf(chevron: Entity, dropdown: Entity): boolean {
        const entityManager = this.entityManager;
        if (!entityManager.exists(chevron) || !entityManager.hasComponent(chevron, EditorAppDropdownChevron)) return false;
        const parent = entityManager.getComponent<Parent>(chevron, Parent);
        return parent === undefined || parent.entity === dropdown;
    }

    private forget(dropdown: Entity, chevron: Entity): void {
        this._chevrons.delete(dropdown);
        if (this.isChevronOf(chevron, dropdown)) this.entityManager.destroyEntity(chevron);
    }

    private spawn(dropdown: Entity, color: TextColor): Entity {
        const entityManager = this.entityManager;
        const chevron = entityManager.createEntity((entityManager.nameOf(dropdown) ?? UNNAMED_DROPDOWN) + CHEVRON_NAME_SUFFIX, [new Parent(dropdown), new EditorAppDropdownChevron(), ...chevronParts(color)]);
        const children = entityManager.getComponent<Children>(dropdown, Children);
        if (children === undefined) entityManager.addComponent(dropdown, new Children(chevron));
        else entityManager.setComponent(dropdown, new Children(...children.children, chevron));
        return chevron;
    }
}
