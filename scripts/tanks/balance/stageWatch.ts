import {PLAYERS_TEAM} from "../../../demo/tanks/scripts/components";
import type {TankPerception} from "./perception";
import type {SeenBox, SeenTank} from "./seen";

const SPAWN_DEATH_MS = 4000;
const SPAWN_AREA_UNITS = 10;
const STUCK_WINDOW_FRAMES = 120;
const STUCK_DISTANCE_UNITS = 2;
const MOSTLY_SEEKING_FRACTION = 0.5;
const NO_KILLS = 0;
const BLOCKING_DEPTH_UNITS = 1;

interface BotWindow {
    x: number;
    y: number;
    frames: number;
    seekingFrames: number;
    alive: boolean;
}

function boxesOverlap(tank: Readonly<SeenTank>, box: Readonly<SeenBox>): boolean {
    return Math.abs(tank.x - box.x) < tank.halfX + box.halfX - BLOCKING_DEPTH_UNITS && Math.abs(tank.y - box.y) < tank.halfY + box.halfY - BLOCKING_DEPTH_UNITS;
}

export class StageWatch {
    public deaths = 0;
    public spawnDeaths = 0;
    public shotsFired = 0;
    public botStuckFrames = 0;
    public blockedSpawns = 0;
    public botKills = NO_KILLS;
    private ownAlive = false;
    private ownAliveSinceTick = 0;
    private ownSpawnX = 0;
    private ownSpawnY = 0;
    private readonly spawnDeathTicks: number;
    private readonly bots = new Map<number, BotWindow>();
    private ownShells = new Set<number>();
    private nextOwnShells = new Set<number>();

    public constructor(frameMs: number) {
        this.spawnDeathTicks = Math.round(SPAWN_DEATH_MS / frameMs);
    }

    public observe(perception: TankPerception): void {
        const own = perception.own, tick = perception.simulatedTick, frame = perception.current();
        if (own.alive && !this.ownAlive) {
            this.ownAliveSinceTick = tick;
            this.ownSpawnX = own.x;
            this.ownSpawnY = own.y;
            if (this.spawnedOnCrate(own, perception)) this.blockedSpawns++;
        } else if (!own.alive && this.ownAlive) {
            this.deaths++;
            if (tick - this.ownAliveSinceTick < this.spawnDeathTicks && Math.hypot(own.x - this.ownSpawnX, own.y - this.ownSpawnY) < SPAWN_AREA_UNITS) this.spawnDeaths++;
        }
        this.ownAlive = own.alive;
        for (const bot of frame.bots) this.watchBot(bot, perception);
        this.nextOwnShells.clear();
        for (const shell of frame.shells) {
            if (shell.team !== PLAYERS_TEAM) continue;
            this.nextOwnShells.add(shell.entity);
            if (!this.ownShells.has(shell.entity)) this.shotsFired++;
        }
        [this.ownShells, this.nextOwnShells] = [this.nextOwnShells, this.ownShells];
    }

    private watchBot(bot: Readonly<SeenTank>, perception: TankPerception): void {
        this.botKills = Math.max(this.botKills, bot.kills);
        let window = this.bots.get(bot.entity);
        if (window === undefined) {
            window = {x: bot.x, y: bot.y, frames: 0, seekingFrames: 0, alive: false};
            this.bots.set(bot.entity, window);
        }
        if (bot.alive && !window.alive && this.spawnedOnCrate(bot, perception)) this.blockedSpawns++;
        window.alive = bot.alive;
        window.frames++;
        if (bot.alive && (bot.driving || bot.sightBlocked)) window.seekingFrames++;
        if (window.frames < STUCK_WINDOW_FRAMES) return;
        if (window.seekingFrames > STUCK_WINDOW_FRAMES * MOSTLY_SEEKING_FRACTION && Math.hypot(bot.x - window.x, bot.y - window.y) < STUCK_DISTANCE_UNITS) this.botStuckFrames += window.frames;
        window.x = bot.x;
        window.y = bot.y;
        window.frames = window.seekingFrames = 0;
    }

    private spawnedOnCrate(tank: Readonly<SeenTank>, perception: TankPerception): boolean {
        return perception.crates.some(crate => boxesOverlap(tank, crate));
    }
}
