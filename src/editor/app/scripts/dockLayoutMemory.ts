import {dockLayoutText} from "@jsengine/engine/ui";
import type {DockLayout} from "@jsengine/engine/ui";
import {dockSlotsText, parseDockSlots} from "../../model/dockSlots";
import type {DockSlot} from "../../model/dockSlots";
import {parseEditorDockLayout, withoutClientViews} from "../../model/editorDockLayout";
import type {EditorStorage} from "../../model/editorStorage";
import {floatingDockPanels} from "../../model/floatingDockPanels";
import {isDockPanelId} from "../../project/dockPanelIds";
import type {DockPanelId} from "../../project/dockPanelIds";
import {editorAppDockLayout} from "./appDockLayout";

export const DOCK_LAYOUT_STORAGE_KEY = "jsengine.editor.dockLayout";
export const FLOATING_PANEL_SLOTS_STORAGE_KEY = "jsengine.editor.floatingPanelSlots";

type AppDockLayout = DockLayout<DockPanelId>;

export class DockLayoutMemory {
    private _remembered: AppDockLayout | undefined = undefined;

    public constructor(private readonly _storage: EditorStorage) {
    }

    public restored(slots: Map<DockPanelId, DockSlot>): AppDockLayout {
        const layout = withoutClientViews(parseEditorDockLayout(this._storage.read(DOCK_LAYOUT_STORAGE_KEY)) ?? editorAppDockLayout());
        const floating = floatingDockPanels(layout);
        for (const [panel, slot] of parseDockSlots(this._storage.read(FLOATING_PANEL_SLOTS_STORAGE_KEY), isDockPanelId)) {
            if (floating.has(panel)) slots.set(panel, slot);
        }
        return this._remembered = layout;
    }

    public remember(layout: AppDockLayout, slots: Map<DockPanelId, DockSlot>): void {
        if (layout === this._remembered) return;
        this._remembered = layout;
        const floating = floatingDockPanels(layout);
        for (const panel of [...slots.keys()]) {
            if (!floating.has(panel)) slots.delete(panel);
        }
        this._storage.write(DOCK_LAYOUT_STORAGE_KEY, dockLayoutText(withoutClientViews(layout)));
        this._storage.write(FLOATING_PANEL_SLOTS_STORAGE_KEY, dockSlotsText(slots));
    }
}
