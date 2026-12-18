import type {Component, ComponentCtor, Entity, World} from "@jsengine/engine/core";
import {Input, Key, NO_MODIFIERS, PointerButton} from "@jsengine/engine/input";
import {HALF} from "@jsengine/engine/math";
import type {InputEvent} from "@jsengine/engine/input";
import {KEYBOARD_FOCUS, UiFocus, UiRect} from "@jsengine/engine/ui";

const SETTLE_STEPS = 4;

function settled(): Promise<void> {
    return new Promise(done => setTimeout(done, 0));
}

export class AppUiTestWorld {
    public constructor(public readonly world: World) {
    }

    public component<T extends Component>(entity: Entity, ctor: ComponentCtor<T>): T {
        const found = this.world.entityManager.getComponent<T>(entity, ctor);
        if (found === undefined) throw new Error(`entity ${entity} has no ${ctor.name}`);
        return found;
    }

    public async settle(): Promise<void> {
        for (let step = 0; step < SETTLE_STEPS; step++) {
            await settled();
            this.world.step();
        }
    }

    public async frame(...events: readonly InputEvent[]): Promise<void> {
        const input = this.world.resources.getOrCreate(Input);
        for (const event of events) input.enqueue(event);
        this.world.step();
        await this.settle();
    }

    public async focus(entity: Entity): Promise<void> {
        this.world.resources.getOrCreate(UiFocus).focus(entity, KEYBOARD_FOCUS);
        await this.frame();
    }

    public async click(entity: Entity): Promise<void> {
        const rect = this.component(entity, UiRect);
        const x = rect.x + rect.width * HALF, y = rect.y + rect.height * HALF;
        await this.frame({type: "pointerMove", x, y, ...NO_MODIFIERS}, {type: "pointerDown", button: PointerButton.Left, x, y, ...NO_MODIFIERS});
        await this.frame({type: "pointerUp", button: PointerButton.Left, x, y, ...NO_MODIFIERS});
    }

    public async doubleClick(entity: Entity): Promise<void> {
        const rect = this.component(entity, UiRect);
        const x = rect.x + rect.width * HALF, y = rect.y + 1;
        const down = {type: "pointerDown", button: PointerButton.Left, x, y, ...NO_MODIFIERS} as const, up = {type: "pointerUp", button: PointerButton.Left, x, y, ...NO_MODIFIERS} as const;
        await this.frame({type: "pointerMove", x, y, ...NO_MODIFIERS}, down, up, down, up);
    }

    public async press(key: Key): Promise<void> {
        await this.frame({type: "keyDown", key, repeat: false, ...NO_MODIFIERS}, {type: "keyUp", key, ...NO_MODIFIERS});
    }

    public async pickFrom(picker: Entity, query: string): Promise<void> {
        await this.click(picker);
        await this.settle();
        await this.frame({type: "text", text: query});
        await this.press(Key.Enter);
        await this.settle();
    }

    public async typeAndSubmit(entity: Entity, text: string): Promise<void> {
        await this.focus(entity);
        await this.frame({type: "text", text});
        await this.press(Key.Enter);
    }
}
