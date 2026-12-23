import {System} from "../../core";
import type {Component, ComponentCtor} from "../../core";
import type {RedrawAwarePass} from "../../rendering/frameRedraw";
import {UiContentDrawers} from "./uiContentDrawers";
import type {UiContentDrawer} from "./uiContentDrawers";

export abstract class UiContentPassSystem extends System implements RedrawAwarePass {
    protected abstract readonly drawer: UiContentDrawer;
    private readonly _contents;

    protected constructor(contentType: ComponentCtor<Component>) {
        super();
        this._contents = this.createEntityQuery([contentType]);
    }

    public drawsSameAsLastFrame(): boolean {
        return true;
    }

    protected override onCreate(): void {
        this.requireAnyForUpdate(this._contents);
        this.world.resources.getOrCreate(UiContentDrawers).add(this.drawer);
    }

    protected override onDestroy(): void {
        this.world.resources.tryGet(UiContentDrawers)?.remove(this.drawer);
    }

    onUpdate(): void {
    }
}
