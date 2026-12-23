import {EntityQuery} from "@jsengine/engine/core";
import type {Component, ComponentCtor, Entity, World} from "@jsengine/engine/core";
import {Input, Key, NO_MODIFIERS, PointerButton} from "@jsengine/engine/input";
import {HALF} from "@jsengine/engine/math";
import type {InputEvent} from "@jsengine/engine/input";
import {Camera, ScreenSize} from "@jsengine/engine/rendering";
import {Parent} from "@jsengine/engine/translation";
import {KEYBOARD_FOCUS, UiFocus, UiRect, UiText} from "@jsengine/engine/ui";
import {projectFileVersionOf} from "../../project/projectFileVersions";

const SETTLE_STEPS = 4;
const NO_BYTES = new Uint8Array(0);
const ENABLED_ENTITIES = {includeEntity: true as const};
const EVERY_ENTITY = {includeEntity: true as const, includeDisabled: true as boolean};

async function startedFileDigestsDone(): Promise<void> {
    await projectFileVersionOf(NO_BYTES);
}

async function settled(): Promise<void> {
    await startedFileDigestsDone();
    await new Promise(done => setTimeout(done, 0));
}

export function addScreen(world: World, width: number, height: number): void {
    const camera = world.entityManager.createEntity("camera", [new Camera()]);
    Object.assign(world.entityManager.getComponent<ScreenSize>(camera, ScreenSize)!, {x: width, y: height});
}

export class AppUiTestWorld {
    public constructor(public readonly world: World) {
    }

    public component<T extends Component>(entity: Entity, ctor: ComponentCtor<T>): T {
        const found = this.world.entityManager.getComponent<T>(entity, ctor);
        if (found === undefined) throw new Error(`entity ${entity} has no ${ctor.name}`);
        return found;
    }

    public entitiesNamed(name: string): Entity[] {
        const found: Entity[] = [];
        new EntityQuery(this.world, [UiRect]).stream({}, EVERY_ENTITY).forEach(({entity}) => {
            if (this.world.entityManager.nameOf(entity) === name) found.push(entity);
        });
        return found;
    }

    public entityNamed(name: string): Entity {
        const found = this.entitiesNamed(name).at(-1);
        if (found === undefined) throw new Error(`no UI entity is named ${name}`);
        return found;
    }

    public shownTexts(): string[] {
        const texts: string[] = [];
        new EntityQuery(this.world, [UiText]).stream({read: {text: UiText}}, ENABLED_ENTITIES).forEach(({entity, text}) => {
            if (this.insideEnabledParents(entity)) texts.push(text.text);
        });
        return texts;
    }

    private insideEnabledParents(entity: Entity): boolean {
        const entityManager = this.world.entityManager;
        for (let above = entityManager.getComponent<Parent>(entity, Parent); above !== undefined; above = entityManager.getComponent<Parent>(above.entity, Parent)) {
            if (!entityManager.isEnabled(above.entity)) return false;
        }
        return true;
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

    public async click(entity: Entity, button: PointerButton = PointerButton.Left): Promise<void> {
        const rect = this.component(entity, UiRect);
        const x = rect.x + rect.width * HALF, y = rect.y + rect.height * HALF;
        await this.frame({type: "pointerMove", x, y, ...NO_MODIFIERS}, {type: "pointerDown", button, x, y, ...NO_MODIFIERS});
        await this.frame({type: "pointerUp", button, x, y, ...NO_MODIFIERS});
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
