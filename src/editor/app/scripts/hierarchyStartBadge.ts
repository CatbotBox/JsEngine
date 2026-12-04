import {System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {parentEntityOf} from "@jsengine/engine/scene";
import {lineWidthUnits, treeRowAt, uiTextMetricsOf, UiBox, UiLayout, UiLayoutSystem, UiListRow, UiText, UiTreeRowSystem} from "@jsengine/engine/ui";
import {EditorAppHierarchyStartBadge} from "./components";
import {editorAppLookOf} from "./editorAppLook";
import type {EditorAppLook} from "./editorAppLook";
import {WINDOW_SPACING} from "./editorCssSpacing";
import {EditorAppHierarchyPanel} from "./hierarchyPanelState";

export const START_BADGE_TEXT = "start";

const INCLUDE_DISABLED = true;
const NO_TRAILING_COLUMNS = 0;
const PADDED_SIDES = 2;
const BADGES = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED};

interface StartBadge {
    readonly badge: Entity;
    readonly row: Entity;
}

export function startBadgeColumns(metricsWidthOf: (text: string) => number): number {
    return metricsWidthOf(START_BADGE_TEXT) + PADDED_SIDES * WINDOW_SPACING.sceneBadgePaddingX + WINDOW_SPACING.sceneBadgeGap;
}

export class EditorAppHierarchyStartBadgeSystem extends System {
    private readonly _badges = this.createEntityQuery([EditorAppHierarchyStartBadge]);
    private readonly _found: StartBadge[] = [];

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiTreeRowSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiLayoutSystem];
    }

    onUpdate(): void {
        const look = editorAppLookOf(this.world), found = this._found;
        found.length = 0;
        this._badges.stream({read: {marker: EditorAppHierarchyStartBadge}}, BADGES).forEach(({entity}) => {
            const row = parentEntityOf(this.world, entity);
            if (row !== undefined) found.push({badge: entity, row});
        });
        const trailingColumns = startBadgeColumns(text => lineWidthUnits(text, uiTextMetricsOf(this.world)));
        for (const {badge, row} of found) this.show(badge, row, look, trailingColumns);
    }

    private show(badge: Entity, row: Entity, look: EditorAppLook, trailingColumns: number): void {
        const entityManager = this.entityManager;
        const shown = look.kind === "window" && this.showsStartScene(row);
        if (entityManager.isEnabled(badge) !== shown) entityManager.setEnabledState(badge, shown);
        const label = entityManager.getComponent<UiText>(row, UiText);
        const trailing = shown ? trailingColumns : NO_TRAILING_COLUMNS;
        if (label !== undefined && label.trailingColumns !== trailing) label.trailingColumns = trailing;
        if (shown) this.style(badge, look);
    }

    private showsStartScene(row: Entity): boolean {
        const listRow = this.entityManager.getComponent<UiListRow>(row, UiListRow);
        const shown = listRow === undefined ? undefined : treeRowAt(this.world, listRow.list, listRow.index);
        if (shown === undefined) return false;
        return this.world.resources.getOrCreate(EditorAppHierarchyPanel).tree.groupOf(shown.key)?.start === true;
    }

    private style(badge: Entity, look: EditorAppLook): void {
        const entityManager = this.entityManager;
        const text = entityManager.getComponent<UiText>(badge, UiText), box = entityManager.getComponent<UiBox>(badge, UiBox), layout = entityManager.getComponent<UiLayout>(badge, UiLayout);
        if (text !== undefined && (text.text !== START_BADGE_TEXT || text.foreground !== look.note)) {
            text.text = START_BADGE_TEXT;
            text.foreground = look.note;
        }
        if (box !== undefined && box.cornerRadius !== WINDOW_SPACING.sceneBadgeRadius) box.cornerRadius = WINDOW_SPACING.sceneBadgeRadius;
        if (layout !== undefined && layout.paddingLeft !== WINDOW_SPACING.sceneBadgePaddingX) {
            layout.paddingLeft = WINDOW_SPACING.sceneBadgePaddingX;
            layout.paddingRight = WINDOW_SPACING.sceneBadgePaddingX;
        }
    }
}
