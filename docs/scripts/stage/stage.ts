import {NULL_ENTITY, Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {PrefabSpawner} from "@jsengine/engine/scene";
import {BACK, FORWARD} from "../navigation/readerHistory";
import type {TextPosition} from "../navigation/readerHistory";
import {StageAction} from "./components";
import {ENABLED_ENTITIES} from "./exampleRun";
import type {ExampleControl} from "./stageExample";
import type {StageSlot} from "./stageSlot";
import {WorldLook} from "./worldLook";
import type {LookedWorld} from "./worldLook";

export const NO_WORD = "";

export class Stage extends Resource {
    public slot: StageSlot | undefined;
    public hoveredWord = NO_WORD;
    public chosenWord = NO_WORD;
    public wantsToBeSeen = false;
    public textPosition: TextPosition | undefined;
    public wantsText = false;
    public readonly look = new WorldLook();

    public constructor(private readonly world: World) {
        super();
    }

    public get word(): string {
        return this.hoveredWord === NO_WORD ? this.chosenWord : this.hoveredWord;
    }

    public get exampleWorld(): LookedWorld | undefined {
        const run = this.slot?.example.running;
        return run === undefined ? undefined : {world: run.child, registry: run.registry!};
    }

    public get lookedWorld(): LookedWorld | undefined {
        return this.look.showsPage ? {world: this.world, registry: this.world.resources.get(PrefabSpawner).registry} : this.exampleWorld;
    }

    public get hasKeys(): boolean {
        return this.slot?.hasKeys === true;
    }

    public show(slot: StageSlot | undefined): void {
        if (slot === this.slot) return;
        this.slot = slot;
        this.hoveredWord = NO_WORD;
        this.chosenWord = NO_WORD;
        this.textPosition = undefined;
        if (!this.look.showsPage) this.look.forget();
    }

    public knows(word: string): boolean {
        return this.exampleWorld?.registry.byName(word) !== undefined;
    }

    public chooseWord(word: string): void {
        const {slot, exampleWorld} = this, run = slot?.example.running, type = run?.registry?.byName(word)?.ctor;
        this.chosenWord = this.chosenWord === word ? NO_WORD : word;
        if (this.chosenWord === NO_WORD || run === undefined || exampleWorld === undefined || type === undefined) return;
        const [entity] = run.entitiesWith(type, ENABLED_ENTITIES);
        if (entity !== undefined) this.look.chooseEntity(exampleWorld, entity, word);
        this.wantsToBeSeen = true;
    }

    public letGo(): boolean {
        const held = this.chosenWord !== NO_WORD || this.look.entity !== NULL_ENTITY;
        this.chosenWord = NO_WORD;
        this.look.forget();
        return held;
    }

    public press(action: StageAction, subject: string): void {
        const {slot, look, lookedWorld} = this;
        if (slot === undefined) return;
        const {example} = slot;
        switch (action) {
            case StageAction.PauseOrPlay: return void (example.isPaused = !example.isPaused);
            case StageAction.Step: return example.step();
            case StageAction.Slow: return void (example.isSlow = !example.isSlow);
            case StageAction.StartAgain: return this.startAgain(slot);
            case StageAction.ResetControl: return this.withControl(slot, subject, control => example.reset(control));
            case StageAction.SwitchControl: return this.withControl(slot, subject, control => example.change(control, example.valueOf(control) !== true));
            case StageAction.FoldList: return look.foldList();
            case StageAction.ShowExampleWorld: return look.showExample();
            case StageAction.ShowPageWorld: return look.showPage();
            case StageAction.BackToText: return void (this.wantsText = true);
        }
        if (lookedWorld === undefined) return;
        switch (action) {
            case StageAction.ChooseGroup: return look.chooseGroup(lookedWorld, subject);
            case StageAction.PreviousEntity: return look.stepEntity(lookedWorld, BACK);
            case StageAction.NextEntity: return look.stepEntity(lookedWorld, FORWARD);
            case StageAction.FoldComponent: return look.foldComponent(lookedWorld.registry.byName(subject));
        }
    }

    private startAgain(slot: StageSlot): void {
        if (!this.look.showsPage) this.look.forget();
        slot.startAgain();
    }

    private withControl({example}: StageSlot, key: string, act: (control: ExampleControl) => void): void {
        const control = example.controls.find(candidate => candidate.key === key);
        if (control !== undefined) act(control);
    }
}

export function stageOf(world: World): Stage {
    return world.resources.tryGet(Stage) ?? world.resources.insert(new Stage(world));
}
