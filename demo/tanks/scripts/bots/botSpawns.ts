import type {EntityCommandBuffer, World} from "@jsengine/engine/core";
import {TanksConfig} from "../../generated/resources";
import type {BotSpawnPoint} from "../../generated/resources";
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

export function spawnBotTank(world: World, buffer: EntityCommandBuffer, point: BotSpawnPoint, ownerId: number, team: number, wakeTick: number, noiseKey: number): void {
    const config = world.resources.get(TanksConfig);
    const style = config.bot.styles[point.style];
    if (style === undefined) throw new Error(missingBotStyleReason(point.style));
    const spawned = spawnTank(world, buffer, {ownerId, playerNumber: NO_PLAYER, team, kind: style.kind}, point, config.tank.botSpawnProtectionMs);
    spawned.rootComponent(Tank).botStyle = point.style;
    const bot = new TankBot();
    bot.nextLookTick = wakeTick;
    bot.style = point.style;
    bot.noiseKey = noiseKey;
    buffer.addComponent(spawned.root, bot);
}
