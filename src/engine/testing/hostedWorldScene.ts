import {createSystems, System, World} from "../core";
import type {Entity} from "../core";
import {HostedWorldView} from "../hostedWorlds/hostedWorldView";
import type {HostedWorldViewOptions} from "../hostedWorlds/hostedWorldView";
import {HOSTED_WORLD_SYSTEMS} from "../hostedWorlds/hostedWorldSystems";
import {HOSTED_WORLD_VIEW_SYSTEMS} from "../hostedWorlds/hostedWorldViewSystems";
import {Input} from "../input/input";
import type {InputEvent} from "../input/inputEvent";
import {Camera} from "../rendering/camera";
import {TASK_SYSTEMS} from "../tasks/taskSystems";
import {UI_INPUT_SYSTEMS} from "../ui/input/uiInputSystems";
import {UiLayout} from "../ui/node/uiLayout";
import {UiSize} from "../ui/node/uiSize";
import {UiText} from "../ui/node/uiText";
import {MemoryPlatform} from "./memoryPlatform";
import type {ShownSize} from "./worldViewScene";

const FRAME_MS = 50;
const NO_DELAY_MS = 0;

export class HostedChild {
    public readonly platform = new MemoryPlatform();
    public readonly world = new World({platform: this.platform});
    public readonly events: InputEvent[] = [];
    public failure: Error | undefined;
    public text: Entity | undefined;

    public start(text: string): void {
        const child = this, entityManager = this.world.entityManager;
        class ReadInput extends System {
            onUpdate(): void {
                if (child.failure !== undefined) throw child.failure;
                child.events.push(...this.world.resources.getOrCreate(Input).events);
            }
        }
        createSystems(this.world, [ReadInput]);
        entityManager.createEntity("camera", [new Camera()]);
        this.text = entityManager.createEntity("text", [Object.assign(new UiText(), {text})]);
    }

    public show(text: string): void {
        this.world.entityManager.getComponent<UiText>(this.text!, UiText)!.text = text;
    }

    public takeEvents(): InputEvent[] {
        return this.events.splice(0);
    }
}

export class HostedWorldScene {
    public readonly child = new HostedChild();
    public readonly view: HostedWorldView;
    public readonly entity: Entity;
    private readonly _size: UiSize;

    public constructor(public readonly parent: World, size: ShownSize, options: Omit<HostedWorldViewOptions, "world">) {
        createSystems(parent, [...UI_INPUT_SYSTEMS, ...TASK_SYSTEMS, ...HOSTED_WORLD_SYSTEMS, ...HOSTED_WORLD_VIEW_SYSTEMS]);
        this.view = new HostedWorldView({...options, world: this.child.world});
        this._size = Object.assign(new UiSize(), {widthMode: "fixed", width: size.width, heightMode: "fixed", height: size.height});
        this.entity = parent.entityManager.createEntity("view", [new UiLayout(), this._size, this.view]);
    }

    public async frames(count: number, events: readonly InputEvent[] = []): Promise<void> {
        for (const event of events) this.parent.resources.getOrCreate(Input).enqueue(event);
        for (let frame = 0; frame < count; frame++) {
            this.child.platform.advance(FRAME_MS);
            this.parent.step(FRAME_MS);
            await new Promise<void>(done => setTimeout(done, NO_DELAY_MS));
        }
    }

    public resize(size: ShownSize): void {
        const current = this.parent.entityManager.getComponent<UiSize>(this.entity, UiSize)!;
        current.width = size.width;
        current.height = size.height;
    }
}
