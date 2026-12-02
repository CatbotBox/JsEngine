import type {World} from "@jsengine/engine/core";
import {TextColor} from "@jsengine/engine/rendering";
import {menuItem} from "@jsengine/engine/ui";
import type {UiMenuBarMenu} from "@jsengine/engine/ui";
import {UiToast} from "@jsengine/engine/ui/notice";
import type {UiToastLook} from "@jsengine/engine/ui/notice";

export const NOTIFY_ITEM_PREFIX = "notify.";

const LONG_TOAST_MS = 8000;

interface GalleryToast {
    readonly id: string;
    readonly label: string;
    readonly text: string;
    readonly look: UiToastLook;
}

const GALLERY_TOASTS: readonly GalleryToast[] = [
    {id: `${NOTIFY_ITEM_PREFIX}info`, label: "Info Toast", text: "Saved gallery.scene.json", look: {}},
    {id: `${NOTIFY_ITEM_PREFIX}warn`, label: "Warning Toast", text: "Undo is not available while the game runs; stop it first", look: {foreground: TextColor.BRIGHT_YELLOW, borderColor: TextColor.YELLOW}},
    {id: `${NOTIFY_ITEM_PREFIX}error`, label: "Error Toast", text: "World stopped: the gallery threw on purpose, so this toast stays a little longer", look: {foreground: TextColor.BRIGHT_RED, borderColor: TextColor.RED, durationMs: LONG_TOAST_MS}},
];

export function galleryNotifyMenu(): UiMenuBarMenu {
    return {label: "Notify", items: GALLERY_TOASTS.map(toast => menuItem(toast.id, toast.label))};
}

export function showGalleryToast(world: World, id: string): boolean {
    const toast = GALLERY_TOASTS.find(candidate => candidate.id === id);
    if (toast === undefined) return false;
    UiToast.show(world, toast.text, toast.look);
    return true;
}
