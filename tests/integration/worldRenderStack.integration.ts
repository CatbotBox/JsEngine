import {DebugWorld, EntityCommandBufferSystem} from "../../src/engine";
import {registerBuiltinImageDecoders} from "../../src/engine/assets/image/builtinDecoders";
import {MemoryPlatform, MemoryTerminal} from "../../src/engine/testing/memoryPlatform";
import {Ansi, AnsiCellPresenter, nodePlatform} from "../../src/hosts/terminal";
import {Camera, RenderBounds, TextColor, TextSprite, WHITE_RGB} from "../../src/engine/rendering";
import {LocalPosition, LocalRotation, LocalScale, LocalToWorld} from "../../src/engine/translation";
import {CELLS_UI_PASSES, installCellsBackend} from "../../src/backends/cells";
import {CELLS_WORLD_TEXT_PASSES} from "../../src/backends/cells/2d/cellsWorldTextPasses";
import {CELLS_MESH_PASSES} from "../../src/backends/cells/3d/cellsMeshPasses";
import {MeshCellPassSettings} from "../../src/backends/cells/3d/meshCellPassSettings";
import {CellRenderSettings} from "../../src/backends/cells/cellRenderSettings";
import {RenderMesh} from "../../src/engine/rendering/3d/renderMesh";
import {Mesh} from "../../src/engine/rendering/3d/mesh";
import {FieldOfView} from "../../src/engine/rendering/3d/fieldOfView";
import {Quaternions} from "../../src/engine/math/quaternions";
import {Vec, Vec3} from "../../src/engine/math/types/vec";
import {AmbientLight, DirectionalLight, PointLight} from "../../src/engine/rendering/3d/lighting";
import {UiOffset, UiText} from "../../src/engine/ui";

registerBuiltinImageDecoders();

const SETTLE_TICKS = 4;
const ADDED_ENTITY_SETTLE_TICKS = 3;
const UI_MARKER = "UIMARKER";
const TOP_RIGHT = {anchorX: 1, anchorY: 0};
const TRUECOLOR_BG = "\x1b[48;2;";
const nodeHost = nodePlatform();
const threadedRasterWorkers = nodeHost.workers;
const platform = new MemoryPlatform({workers: threadedRasterWorkers});
const output = new MemoryTerminal({columns: 200, rows: 60});

function log(message: string) {
    process.stdout.write(message + "\n");
}

let failures = 0;
function expect(condition: boolean, label: string) {
    if (condition) log(`ok   ${label}`);
    else {
        failures++;
        log(`FAIL ${label}`);
    }
}

const world = new DebugWorld({platform});
const buffer = world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer();

buffer.createEntity("camera", [new Camera(), new LocalToWorld(), new LocalPosition(), new RenderBounds(), new LocalRotation(), new FieldOfView()]);

const meshEntity = buffer.createEntity("mesh", [new RenderMesh(Mesh.fromFile("./demo/3d/models/blender_monkey/blender_monkey.obj", nodeHost)), new LocalToWorld(), new LocalScale()]);
buffer.addTrackedComponent(meshEntity, new LocalPosition(0, 0, 8));
const rotation = buffer.addTrackedComponent(meshEntity, new LocalRotation());

const uiLabel = new UiText();
uiLabel.foreground = TextColor.GREEN;
uiLabel.text = UI_MARKER;
buffer.createEntity("ui-label", [uiLabel, Object.assign(new UiOffset(), TOP_RIGHT)]);

const spriteImage = new TextSprite();
spriteImage.foreground = TextColor.GREEN;
spriteImage.image = ["SPRITEMARK"];
spriteImage.transparentChar = undefined;
buffer.createEntity("sprite", [spriteImage, new LocalToWorld(), new LocalPosition(0, 0, 0)]);

const offscreenImage = new TextSprite();
offscreenImage.foreground = TextColor.RED;
offscreenImage.image = ["OFFSCREENMARK"];
offscreenImage.transparentChar = undefined;
buffer.createEntity("offscreen-sprite", [offscreenImage, new LocalToWorld(), new LocalPosition(5000, 5000, 0)]);

installCellsBackend(world, new AnsiCellPresenter(output), [...CELLS_MESH_PASSES, ...CELLS_WORLD_TEXT_PASSES, ...CELLS_UI_PASSES]);

const tick = () => world.step();
const tickTimes = (count: number) => {
    for (let i = 0; i < count; i++) tick();
};

tickTimes(SETTLE_TICKS);
expect(!output.text().includes(TRUECOLOR_BG), "3D pass is off while MeshCellPassSettings is absent");
expect(Ansi.strip(output.text()).includes(UI_MARKER), "UI still renders without 3D settings");

world.resources.insert(new MeshCellPassSettings());
world.resources.insert(new CellRenderSettings());
tickTimes(SETTLE_TICKS);

expect(output.text().includes(TRUECOLOR_BG), "3D pass wrote truecolor cells");
expect(output.text().includes("▀"), "default settings render half-block cells");
expect(Ansi.strip(output.text()).includes(UI_MARKER), "UI label composited over the frame");
expect(Ansi.strip(output.text()).includes("SPRITEMARK"), "2D sprite composited into the frame");
expect(!Ansi.strip(output.text()).includes("OFFSCREENMARK"), "off-screen 2D sprite culled");

const lenBefore = output.length;
tick();
tick();
expect(output.length === lenBefore, `static frames write zero bytes (wrote ${output.length - lenBefore})`);

rotation.xyzw = Quaternions.eulerToQuat(Vec3.alloc(0.4, 0.6, 0));
tick();
const deltaBytes = output.length - lenBefore;
expect(deltaBytes > 0, `scene change produced output (${deltaBytes} bytes)`);

rotation.xyzw = Quaternions.eulerToQuat(Vec3.alloc(0.8, 1.2, 0));
const lenRot = output.length;
tick();
log(`rotating frame delta: ${output.length - lenRot} bytes`);

tick();
const lenUnlit = output.length;
buffer.createEntity("sun", [
    new DirectionalLight(WHITE_RGB, 0.8),
    new LocalToWorld(),
    new LocalPosition(),
    new LocalRotation(...Vec.toArray(Quaternions.eulerToQuat(Vec3.alloc(0.6, -0.5, 0))) as [number, number, number, number]),
]);
buffer.createEntity("lamp", [new PointLight(12, 0xFF8040, 1), new LocalToWorld(), new LocalPosition(3, 2, 4)]);
buffer.createEntity("ambient", [new AmbientLight(WHITE_RGB, 0.15)]);
tickTimes(ADDED_ENTITY_SETTLE_TICKS);
const litDelta = output.length - lenUnlit;
expect(litDelta > 0, `adding lights changed the frame (${litDelta} bytes)`);
expect(output.text().includes(TRUECOLOR_BG), "lit 3D pass wrote truecolor cells");

const lenLit = output.length;
tick();
tick();
expect(output.length === lenLit, `static lit frames write zero bytes (wrote ${output.length - lenLit})`);

rotation.xyzw = Quaternions.eulerToQuat(Vec3.alloc(1.0, 1.4, 0.2));
const lenLitRot = output.length;
tick();
const litRotDelta = output.length - lenLitRot;
expect(litRotDelta > 0, `rotating a lit mesh produced output (${litRotDelta} bytes)`);

tick();
const lenBeforeCube = output.length;
const cubeMesh = Mesh.fromFile("./demo/3d/models/cube/cube.obj", nodeHost);
expect(cubeMesh.materials[0].diffuseTexture !== undefined, "cube.obj loaded its checker texture");
buffer.createEntity("textured-cube", [
    new RenderMesh(cubeMesh),
    new LocalToWorld(),
    new LocalPosition(3, 0, 8),
    new LocalRotation(...Vec.toArray(Quaternions.eulerToQuat(Vec3.alloc(0.5, 0.7, 0))) as [number, number, number, number]),
]);
tickTimes(ADDED_ENTITY_SETTLE_TICKS);
const cubeDelta = output.length - lenBeforeCube;
expect(cubeDelta > 0, `textured cube produced output (${cubeDelta} bytes)`);
const lenTextured = output.length;
tick();
tick();
expect(output.length === lenTextured, `static textured frames write zero bytes (wrote ${output.length - lenTextured})`);

world.stop();

if (failures > 0) {
    console.error(`${failures} smoke-test failures`);
    process.exit(1);
}
log("world smoke test OK");

