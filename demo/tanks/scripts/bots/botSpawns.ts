import type {EntityCommandBuffer, World} from "@jsengine/engine/core";
import {TanksConfig} from "../../generated/config";
import type {BotSpawnPoint} from "../../generated/config";
import {NO_PLAYER, Tank} from "../components";
import {spawnTank} from "../arenaSpawns";
import {ticksOf} from "../session";
import {TankBot} from "./tankBot";

function missingBotStyleReason(style: number): string {
    return `a bot lineup in TanksConfig names bot style ${style}, but TanksConfig.bot.styles has no such entry`;
}

export function botWakeTickOf(world: World): number {
    return world.time.tickCount + ticksOf(world, world.resources.get(TanksConfig).bot.wakeMs);
}

export function spawnBotTank(world: World, buffer: EntityCommandBuffer, point: BotSpawnPoint, ownerId: number, wakeTick: number): void {
    if (world.resources.get(TanksConfig).bot.styles[point.style] === undefined) throw new Error(missingBotStyleReason(point.style));
    const spawned = spawnTank(world, buffer, ownerId, NO_PLAYER, point);
    spawned.rootComponent(Tank).botStyle = point.style;
    const bot = new TankBot();
    bot.nextLookTick = wakeTick;
    bot.style = point.style;
    buffer.addComponent(spawned.root, bot);
}
