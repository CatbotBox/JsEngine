import type {World} from "../../engine/core/world";
import {HostCommands} from "../../engine/hostCommands/hostCommands";
import type {HostCommandPlayer} from "../../engine/hostCommands/hostCommandBatch";
import type {PageConnection} from "./worldWorkerPlatform";

export function installPageHostCommands(world: World, page: PageConnection): void {
    const player: HostCommandPlayer = {play: batch => page.postHostCommands(batch)};
    const commands = world.resources.getOrCreate(HostCommands);
    commands.player = player;
    page.onHostReply(reply => {
        commands.receive(reply);
        world.wake();
    });
}
