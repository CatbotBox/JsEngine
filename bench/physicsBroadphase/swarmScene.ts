import {ColliderSet} from "./colliderSet";
import {between, seededRandom} from "./random";
import type {Random} from "./random";
import {TICK_SECONDS, uniformQueryPoints} from "./scenes";
import type {QueryPoints, Scene, SceneSpec, SwarmQueries} from "./scenes";

const WAVE = 10, FIRST_WAVE = 1, WAVES_PLAYED = WAVE - FIRST_WAVE;
const ENEMY_COUNT_BASE = 20, ENEMY_COUNT_PER_WAVE_SQUARED = 25;
const WAVE_ENEMY_COUNT = ENEMY_COUNT_BASE + ENEMY_COUNT_PER_WAVE_SQUARED * WAVES_PLAYED * WAVES_PLAYED;
const SPEED_MULTIPLIER_BASE = 1, SPEED_MULTIPLIER_PER_WAVE = 0.07, SPEED_MULTIPLIER_MAX = 2;
const SPEED_MULTIPLIER = Math.min(SPEED_MULTIPLIER_MAX, SPEED_MULTIPLIER_BASE + SPEED_MULTIPLIER_PER_WAVE * WAVES_PLAYED);
const SPEED_JITTER_FRACTION = 0.25;
const BRUTE_SHARE_PER_WAVE = 0.04, BRUTE_SHARE_MAX = 0.3, SWARMER_SPAWN_SHARE = 1;
const BRUTE_SPAWN_SHARE = Math.min(BRUTE_SHARE_MAX, BRUTE_SHARE_PER_WAVE * WAVES_PLAYED);
const BRUTE_FRACTION = BRUTE_SPAWN_SHARE / (BRUTE_SPAWN_SHARE + SWARMER_SPAWN_SHARE);
const SWARMER_RADIUS_UNITS = 1.3, SWARMER_SPEED_UNITS_PER_SECOND = 12;
const BRUTE_RADIUS_UNITS = 2, BRUTE_SPEED_UNITS_PER_SECOND = 6.5;
const BULLET_COUNT = 40, BULLET_RADIUS_UNITS = 0.5, BULLET_SPEED_UNITS_PER_SECOND = 90;
const SHIP_RADIUS_UNITS = 2, BOMB_RADIUS_UNITS = 18;
const SHIP_COUNT = 1, SHIP_X = 0, SHIP_Y = 0, PLANE_Z = 0;
const ARENA_WIDTH_UNITS = 240, ARENA_HEIGHT_UNITS = 140;
const HALF = 0.5, HALF_WIDTH = ARENA_WIDTH_UNITS * HALF, HALF_HEIGHT = ARENA_HEIGHT_UNITS * HALF;
const CROWD_FRACTION = 0.6, CROWD_RADIUS_UNITS = 25;
const FULL_TURN_RAD = 2 * Math.PI;
const SWARM_SEED = 0x5a4e;
const NO_DEPTH = 0;

class SwarmScene implements Scene {
    public readonly set = new ColliderSet();
    public readonly swarmQueriesOrNull: SwarmQueries;
    public readonly queries: QueryPoints;
    private readonly random: Random = seededRandom(SWARM_SEED);
    private readonly x: Float64Array;
    private readonly y: Float64Array;
    private readonly speed: Float64Array;
    private readonly directionX = new Float64Array(BULLET_COUNT);
    private readonly directionY = new Float64Array(BULLET_COUNT);

    public constructor(private readonly enemyCount: number) {
        const random = this.random, total = enemyCount + BULLET_COUNT + SHIP_COUNT;
        this.x = new Float64Array(total);
        this.y = new Float64Array(total);
        this.speed = new Float64Array(total);
        for (let e = 0; e < enemyCount; e++) {
            const brute = random() < BRUTE_FRACTION;
            const jitter = between(random, 1 - SPEED_JITTER_FRACTION, 1 + SPEED_JITTER_FRACTION);
            this.speed[e] = (brute ? BRUTE_SPEED_UNITS_PER_SECOND : SWARMER_SPEED_UNITS_PER_SECOND) * SPEED_MULTIPLIER * jitter;
            if (random() < CROWD_FRACTION) this.placeInCrowd(e);
            else this.placeUniformly(e);
            this.set.addSphere(this.x[e], this.y[e], PLANE_Z, brute ? BRUTE_RADIUS_UNITS : SWARMER_RADIUS_UNITS);
        }
        for (let b = 0; b < BULLET_COUNT; b++) {
            const angle = b * FULL_TURN_RAD / BULLET_COUNT, reach = random() * HALF_HEIGHT, i = enemyCount + b;
            this.directionX[b] = Math.cos(angle);
            this.directionY[b] = Math.sin(angle);
            this.x[i] = SHIP_X + this.directionX[b] * reach;
            this.y[i] = SHIP_Y + this.directionY[b] * reach;
            this.speed[i] = BULLET_SPEED_UNITS_PER_SECOND;
            this.set.addSphere(this.x[i], this.y[i], PLANE_Z, BULLET_RADIUS_UNITS);
        }
        const ship = this.set.addSphere(SHIP_X, SHIP_Y, PLANE_Z, SHIP_RADIUS_UNITS);
        this.swarmQueriesOrNull = {
            firstBullet: enemyCount, bulletCount: BULLET_COUNT, ship,
            bulletRadiusUnits: BULLET_RADIUS_UNITS, shipRadiusUnits: SHIP_RADIUS_UNITS, bombRadiusUnits: BOMB_RADIUS_UNITS,
        };
        this.queries = uniformQueryPoints(random, HALF_WIDTH, HALF_HEIGHT, NO_DEPTH);
    }

    public step(): void {
        const set = this.set, x = this.x, y = this.y;
        set.clearRespawned();
        for (let e = 0; e < this.enemyCount; e++) {
            const dx = SHIP_X - x[e], dy = SHIP_Y - y[e], distance = Math.sqrt(dx * dx + dy * dy);
            if (distance <= SHIP_RADIUS_UNITS + set.radius[e]) {
                this.placeUniformly(e);
                set.markRespawned(e);
            } else {
                const travel = Math.min(this.speed[e] * TICK_SECONDS, distance) / distance;
                x[e] += dx * travel;
                y[e] += dy * travel;
            }
            set.moveTo(e, x[e], y[e], PLANE_Z);
        }
        for (let b = 0; b < BULLET_COUNT; b++) {
            const i = this.enemyCount + b, travel = this.speed[i] * TICK_SECONDS;
            x[i] += this.directionX[b] * travel;
            y[i] += this.directionY[b] * travel;
            if (Math.abs(x[i]) > HALF_WIDTH || Math.abs(y[i]) > HALF_HEIGHT) {
                x[i] = SHIP_X;
                y[i] = SHIP_Y;
                set.markRespawned(i);
            }
            set.moveTo(i, x[i], y[i], PLANE_Z);
        }
    }

    private placeInCrowd(e: number): void {
        const distance = CROWD_RADIUS_UNITS * Math.sqrt(this.random()), angle = this.random() * FULL_TURN_RAD;
        this.x[e] = SHIP_X + Math.cos(angle) * distance;
        this.y[e] = SHIP_Y + Math.sin(angle) * distance;
    }

    private placeUniformly(e: number): void {
        this.x[e] = between(this.random, -HALF_WIDTH, HALF_WIDTH);
        this.y[e] = between(this.random, -HALF_HEIGHT, HALF_HEIGHT);
    }
}

export function swarmWaveSpec(enemyMultiplier: number): SceneSpec {
    const enemies = WAVE_ENEMY_COUNT * enemyMultiplier;
    return {
        name: `swarm wave ${WAVE} ${enemyMultiplier}x`,
        fullItemCount: enemies + BULLET_COUNT + SHIP_COUNT,
        enemyGridArenaOrNull: {widthUnits: ARENA_WIDTH_UNITS, heightUnits: ARENA_HEIGHT_UNITS},
        create: scale => new SwarmScene(Math.round(enemies * scale)),
    };
}
