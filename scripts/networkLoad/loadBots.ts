import {WebSocketClientTransport} from "../../src/engine/network";
import type {NetworkClientTransport} from "../../src/engine/network";
import {MS_PER_SECOND, Random} from "../../src/engine/math";
import {Bot, BotAttention, BotRules} from "./bot";
import {loadGameOf} from "./loadGames";
import {onRequest, tellParent} from "./loadMessages";
import type {StartBots} from "./loadMessages";
import {isWatcherAt} from "./loadScenario";
import {SlowLine} from "./slowLine";

const TIMER_MS = 2;
const JOIN_CHECK_MS = 100;
const LONGEST_JOIN_MS = 60_000;
const MICROSECONDS_PER_MS = 1000;
const LARGEST_SEED = 2 ** 31;
const NO_BYTES = 0;
const STOPPED_EXIT_CODE = 0;

interface TimedBot {
    readonly bot: Bot;
    dueMs: number;
    receivedFromBytes: number;
    sentFromBytes: number;
}

function processorMs(): number {
    const {user, system} = process.cpuUsage();
    return (user + system) / MICROSECONDS_PER_MS;
}

class LoadBots {
    private readonly timed: TimedBot[] = [];
    private readonly sockets = new WebSocketClientTransport(WebSocket);
    private readonly random: Random;
    private worstLatenessMs = 0;
    private measuredFromMs = 0;
    private processorFromMs = 0;
    private nextJoinMs = performance.now();
    private readonly startedAtMs = performance.now();

    public constructor(private readonly request: StartBots, private readonly rules: BotRules) {
        this.random = new Random(request.seed);
        setInterval(() => this.run(), TIMER_MS);
        const waiting = setInterval(() => {
            if (!this.haveAllJoined() && performance.now() - this.startedAtMs < LONGEST_JOIN_MS + request.bots * request.joinIntervalMs) return;
            clearInterval(waiting);
            tellParent({kind: "joined", joinMs: this.timed.flatMap(({bot}) => bot.joinedAfterMs ?? []), failures: this.problems()});
        }, JOIN_CHECK_MS);
    }

    public measure(): void {
        this.worstLatenessMs = 0;
        this.measuredFromMs = performance.now();
        this.processorFromMs = processorMs();
        for (const timed of this.timed) {
            timed.receivedFromBytes = timed.bot.receivedBytes;
            timed.sentFromBytes = timed.bot.sentBytes;
            timed.bot.arrivals.length = 0;
            timed.bot.shown.length = 0;
            timed.bot.tiles.clearCounts();
            timed.bot.privateBytes = NO_BYTES;
        }
    }

    public report(): void {
        const seconds = (performance.now() - this.measuredFromMs) / MS_PER_SECOND, watchers = this.timed.filter(({bot}) => bot.watches);
        tellParent({
            kind: "botsReport",
            downBytesPerSecond: this.timed.map(({bot, receivedFromBytes}) => (bot.receivedBytes - receivedFromBytes) / seconds),
            upBytesPerSecond: this.timed.map(({bot, sentFromBytes}) => (bot.sentBytes - sentFromBytes) / seconds),
            arrivals: watchers.flatMap(({bot}) => bot.arrivals),
            shown: watchers.flatMap(({bot}) => bot.shown),
            seenGhosts: watchers.map(({bot}) => bot.seenGhosts),
            lostConnections: this.problems(),
            worstBotLatenessMs: this.worstLatenessMs,
            cpuMs: processorMs() - this.processorFromMs,
            viewsWithHoles: this.timed.reduce((sum, {bot}) => sum + bot.tiles.viewsWithHoles, 0),
            views: this.timed.reduce((sum, {bot}) => sum + bot.tiles.views, 0),
            walkedUnitsPerSecond: this.timed.map(({bot}) => bot.tiles.walkedUnits / seconds),
            privateBytesPerSecond: this.timed.map(({bot}) => bot.privateBytes / seconds),
            mapBytesPerSecond: this.timed.map(({bot}) => bot.tiles.bytes / seconds),
        });
    }

    private problems(): string[] {
        return this.timed.flatMap(({bot}) => bot.problem ?? []);
    }

    private haveAllJoined(): boolean {
        return this.timed.length === this.request.bots && this.timed.every(({bot}) => bot.joinedAfterMs !== undefined || bot.problem !== undefined);
    }

    private run(): void {
        const nowMs = performance.now();
        while (this.timed.length < this.request.bots && nowMs >= this.nextJoinMs) this.join(nowMs);
        for (const timed of this.timed) {
            if (nowMs < timed.dueMs) continue;
            this.worstLatenessMs = Math.max(this.worstLatenessMs, nowMs - timed.dueMs);
            timed.dueMs = Math.max(timed.dueMs + this.rules.tickMs, nowMs - this.rules.tickMs);
            timed.bot.tick();
        }
    }

    private transport(): NetworkClientTransport {
        const {line} = this.request.scenario;
        return line === undefined ? this.sockets : new SlowLine(this.sockets, line);
    }

    private join(nowMs: number): void {
        const {url, bots, watchers, joinIntervalMs} = this.request, attention = isWatcherAt(this.timed.length, bots, watchers) ? BotAttention.WatchesEverything : BotAttention.WatchesItself;
        const bot = new Bot(this.rules, attention, new Random(this.random.indexBelow(LARGEST_SEED)), this.transport(), url);
        this.timed.push({bot, dueMs: nowMs + this.random.next() * this.rules.tickMs, receivedFromBytes: NO_BYTES, sentFromBytes: NO_BYTES});
        this.nextJoinMs += joinIntervalMs;
    }
}

let loadBots: LoadBots | undefined;

async function startBots(request: StartBots): Promise<void> {
    const game = await loadGameOf(request.scenario.game);
    loadBots = new LoadBots(request, new BotRules(await game.rules(request.scenario), request.scenario));
}

onRequest(request => {
    if (request.kind === "startBots") void startBots(request);
    if (request.kind === "measure") loadBots!.measure();
    if (request.kind === "report") loadBots!.report();
});
process.on("SIGTERM", () => process.exit(STOPPED_EXIT_CODE));
