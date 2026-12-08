# Engine notes

Things the engine does that Tanks had to work around. No engine code was changed.

## An owner-predicted kinematic body that pushes rigid bodies is integrated twice

The tank is an `OwnerPredicted` ghost with a Kinematic `PhysicsBody`, an `AABBCollider` and a `Velocity`. The
`Velocity` is only there so the contact solver pushes Dynamic crates ("kinematic bodies push with their velocities");
the tank's position comes from the predicted drive system.

Two engine systems also move it by that `Velocity`:

- **Server and offline**: `PositionIntegrationSystem` integrates every Kinematic body with a `Velocity` unless it
  carries `MovedOutsidePhysics`, so the server's `LocalPosition` ends each tick one step ahead of the owner's
  prediction.
- **Owning client**: `PredictedMotionSystem` moves every `PredictedGhost` with a `Velocity` inside
  `PredictedSimulationGroup`, on top of the game's own move.

Repro: in `scripts/arenaSpawns.ts` drop `new MovedOutsidePhysics()` from `spawnTank`, or in
`scripts/tankDriveSystem.ts` change `updateAfter` to `updateBefore`, then run
`bun tests/integration/tanks/tanks.integration.ts`. Either change fails "driving and pushing the crate cost the
first player no misprediction" with 20 mispredictions for one second of driving (one per snapshot); with both in
place the count stays at 0, also over real WebSockets.

Workaround (game code):

- `spawnTank` adds `MovedOutsidePhysics` to every tank on the server and offline, as `GhostReceiveSystem` and
  `spawnGhost` already do on clients. The solver still treats the tank as kinematic and pushes with its `Velocity`;
  nothing integrates it.
- The tank's position lives in replicated `Tank.xUnits`/`yUnits`. `TankDriveSystem` runs after
  `PredictedMotionSystem`, moves those, writes `LocalPosition` from them (overwriting the predicted motion step) and
  sets `Velocity` to this tick's displacement for the solver.

Cause: the engine has no way to mark a body's `Velocity` as "for contacts only". A predicted body that should push
others needs `MovedOutsidePhysics` on every side and must not rely on `LocalPosition` surviving
`PredictedMotionSystem`.
