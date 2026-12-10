export interface SeenTank {
    entity: number;
    x: number;
    y: number;
    heading: number;
    alive: boolean;
    protectedUntilTick: number;
    nextFireTick: number;
    halfX: number;
    halfY: number;
    driving: boolean;
    sightBlocked: boolean;
    kills: number;
}

export interface SeenShell {
    entity: number;
    x: number;
    y: number;
    stepX: number;
    stepY: number;
    wallHits: number;
    team: number;
}

export interface SeenBox {
    x: number;
    y: number;
    halfX: number;
    halfY: number;
}

export interface Velocity2 {
    vx: number;
    vy: number;
}

export interface SeenFrame {
    simulatedTick: number;
    readonly bots: SeenTank[];
    readonly shells: SeenShell[];
}
