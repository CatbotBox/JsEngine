import type {DockLayout} from "@jsengine/engine/ui";
import type {DockSlot} from "../../model/dockSlots";
import type {EditorStorage} from "../../model/editorStorage";
import {FLOATING_PANELS_STORAGE_KEY, floatingDockPanels, floatingPanelRecords, floatingPanelsText, parseFloatingPanels, withFloatingPanels} from "../../model/floatingDockPanels";
import type {FloatingPanelRecord} from "../../model/floatingDockPanels";
import {isClientViewId, isDockPanelId} from "../../project/dockPanelIds";
import type {DockPanelId} from "../../project/dockPanelIds";

type AppDockLayout = DockLayout<DockPanelId>;

function outlivesPlay(record: FloatingPanelRecord<DockPanelId>): boolean {
    return !isClientViewId(record.panel);
}

export class FloatingPanelMemory {
    private _remembered: AppDockLayout | undefined = undefined;

    public constructor(private readonly _storage: EditorStorage) {
    }

    public restored(layout: AppDockLayout, slots: Map<DockPanelId, DockSlot>): AppDockLayout {
        const records = parseFloatingPanels(this._storage.read(FLOATING_PANELS_STORAGE_KEY), isDockPanelId).filter(outlivesPlay);
        for (const record of records) {
            if (record.slot !== undefined) slots.set(record.panel, record.slot);
        }
        return this._remembered = withFloatingPanels(layout, records);
    }

    public remember(layout: AppDockLayout, slots: Map<DockPanelId, DockSlot>): void {
        if (layout === this._remembered) return;
        this._remembered = layout;
        const floating = floatingDockPanels(layout);
        for (const panel of [...slots.keys()]) {
            if (!floating.has(panel)) slots.delete(panel);
        }
        this._storage.write(FLOATING_PANELS_STORAGE_KEY, floatingPanelsText(floatingPanelRecords(layout, slots).filter(outlivesPlay)));
    }
}
