import {System} from "../core/system";
import type {SystemCtor} from "../core/system";
import {BeforeTranslationSystemGroup} from "../core/beforeTranslationSystemGroup";
import {GcSystem} from "../core/gcSystem";
import {HostCommands} from "../hostCommands/hostCommands";
import {Input} from "../input/input";
import {InputSystem} from "../input/inputSystem";
import {HostWindow} from "./hostWindow";

export class HostWindowSystem extends System {
    private _stateAsked = false;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [InputSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [BeforeTranslationSystemGroup, GcSystem];
    }

    protected override onCreate(): void {
        const resources = this.world.resources;
        resources.getOrCreate(HostWindow).useHostCommands(resources.getOrCreate(HostCommands));
    }

    public onUpdate(): void {
        const resources = this.world.resources;
        const hostWindow = resources.getOrCreate(HostWindow);
        const commands = resources.getOrCreate(HostCommands);
        hostWindow.useHostCommands(commands);
        hostWindow.beginFrame(resources.getOrCreate(Input).events);
        if (this._stateAsked || commands.player === undefined) return;
        this._stateAsked = true;
        hostWindow.askForState();
    }
}
