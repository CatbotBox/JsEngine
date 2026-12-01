import {PresentationSystemGroup} from "../core/presentationSystemGroup";
import {RootSystemGroup} from "../core/rootSystemGroup";
import type {System, SystemCtor} from "../core/system";
import {HostCommands} from "./hostCommands";

export const HOST_COMMAND_PLAYBACK_GROUP_PRIORITY = 1001;

export class HostCommandPlaybackGroup extends PresentationSystemGroup {
    protected override systemGroup() {
        return RootSystemGroup;
    }

    override priority(): number {
        return HOST_COMMAND_PLAYBACK_GROUP_PRIORITY;
    }

    override onUpdate(): void {
        this.world.resources.getOrCreate(HostCommands).playBack();
    }
}

export const HOST_COMMAND_SYSTEMS: readonly SystemCtor<System>[] = [HostCommandPlaybackGroup];
