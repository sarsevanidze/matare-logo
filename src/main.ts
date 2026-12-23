import { Container3D, DirectionalLight, Material3D, Mesh3D, SphereGeometry, View3D } from '@pixi/3d';
import { Application } from 'pixi.js';
import '@fontsource/manrope/500.css';
import '@fontsource/noto-sans-georgian/georgian-600.css';
import { extrude } from './extrude';
import logo from './logo.svg?raw';
import { parseSvg, type Point } from './svg';
import { createWordmark } from './wordmark';

const SCALE = 0.1; // logo.svg units -> scene units
/** vertical layout of the lockup, in scene units */
const PLANE_Y = 9;
const WORD_Y = -18;
const SLOGAN_Y = -27;

const app = new Application();
await app.init({ backgroundAlpha: 0, resizeTo: window, antialias: true, autoDensity: true, resolution: Math.min(window.devicePixelRatio, 2) });
document.body.appendChild(app.canvas);

const view = new View3D({ autoResize: true, environment: { skyColor: 0xffffff, groundColor: 0x9a8a6a }, shadowQuality: 'high' });
app.stage.addChild(view);

// --- plane ------------------------------------------------------------------
const { width, height, shapes } = parseSvg(logo, SCALE);

/** a point given in the PDF's coordinates, in scene units around the logo's centre */
const at = (x: number, y: number): Point => [(x - 225) * SCALE - width / 2, height / 2 - (y - 199) * SCALE];
const tail = at(300, 505);
const nose = at(632, 210);
/** direction of flight, taken from the artwork itself */
const HEADING = Math.atan2(nose[1] - tail[1], nose[0] - tail[0]);
const forward: Point = [Math.cos(HEADING), Math.sin(HEADING)];

// craft (position, heading) > roller (turns about the flight axis) > artwork (upright again)
const craft = new Container3D();
const roller = new Container3D();
const artwork = new Container3D();
craft.rotation.z = HEADING;
artwork.rotation.z = -HEADING;
roller.addChild(artwork);
craft.addChild(roller);
view.root.addChild(craft);

const paint = new Material3D({ baseColor: '#fbc414', metallic: 0.1, roughness: 0.24, emissive: { color: '#3d2a00' } });
for (const shape of shapes) artwork.addChild(new Mesh3D({ geometry: extrude(shape, -1.6, 1.6, 0.45), material: paint }));

// --- wordmark ---------------------------------------------------------------
/** each page sets its own name, slogans and mood on <body> */
const page = document.body.dataset;
const NAME = page.name ?? 'MATARE.GE';
const bumpy = page.mood === 'turbulence';
const word = await createWordmark(NAME, 12);
const white = new Material3D({ baseColor: '#ffffff', metallic: 0.05, roughness: 0.35, emissive: { color: '#3a3f49' } });
const letters = word.letters.map((letter, i) => {
  const node = new Container3D();
  // the domain ending takes the plane's colour
  for (const shape of letter.shapes) node.addChild(new Mesh3D({ geometry: extrude(shape, -1.2, 1.2, 0.18), material: i >= NAME.indexOf('.') ? paint : white }));
  node.position.set(letter.x, WORD_Y, 0);
  view.root.addChild(node);
  return node;
});

// --- contrails --------------------------------------------------------------
const puff = new SphereGeometry({ radius: 1 });
const vapour = new Material3D({ baseColor: '#ffffff', roughness: 1, emissive: { color: '#6f86a8' } });
const wingtips = [at(303, 274), at(482, 457)];
const trail = Array.from({ length: 600 }, () => {
  const mesh = new Mesh3D({ geometry: puff, material: vapour, castShadow: false, receiveShadow: false });
  mesh.visible = false;
  view.root.addChild(mesh);
  return { mesh, age: 1 };
});
let next = 0;
let wait = 0;

/** where a point of the artwork ends up after the roll and the craft's movement */
function onCraft([x, y]: Point): [number, number, number] {
  const along = x * forward[0] + y * forward[1];
  const across = -x * forward[1] + y * forward[0];
  const side = across * Math.cos(roller.rotation.x);
  return [
    craft.position.x + along * forward[0] - side * forward[1],
    craft.position.y + along * forward[1] + side * forward[0],
    craft.position.z + across * Math.sin(roller.rotation.x) - 3, // behind the letters
  ];
}

// --- lights and camera ------------------------------------------------------
const sun = new DirectionalLight({ intensity: 1.7, castShadow: true });
sun.position.set(-30, 60, 90);
view.root.addChild(sun);
sun.lookAt(craft.position);

view.camera.fov = 32;
view.camera.near = 1;
view.camera.far = 2000;
const slogan = document.querySelector<HTMLElement>('h1')!;
const SLOGANS = document.querySelector<HTMLElement>('h1')!.dataset.slogans!.split('|');
const SLOGAN_TIME = 3.5; // seconds each one stays
const SLOGAN_FADE = 0.45;
let distance = 100;
function frame(): void {
  const aspect = app.screen.width / app.screen.height;
  const tan = Math.tan((view.camera.fov * Math.PI) / 360);
  distance = Math.max((word.width * 1.3) / (2 * tan * aspect), 76 / (2 * tan));
  view.camera.position.set(0, 0, distance);
  // the slogan is HTML, placed where the scene's SLOGAN_Y lands on screen
  const unit = app.screen.height / (2 * distance * tan);
  slogan.style.top = `${app.screen.height / 2 - SLOGAN_Y * unit}px`;
  slogan.style.fontSize = `${Math.max(16, 3.4 * unit)}px`;
}
frame();
app.renderer.on('resize', frame);

// --- flight -----------------------------------------------------------------
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const pointer = { x: 0, y: 0 };
const lean = { x: 0, y: 0 };
const ARRIVAL = 1.8;
const ROLL = 1.6;
let time = 0;
let rollStart = -10;
const smooth = (t: number) => t * t * (3 - 2 * t);

app.ticker.add((ticker) => {
  const dt = Math.min(ticker.deltaMS, 50) / 1000;
  time += dt;
  lean.x += (pointer.x - lean.x) * Math.min(1, dt * 3);
  lean.y += (pointer.y - lean.y) * Math.min(1, dt * 3);

  // fly in from behind, then hold station and bob on the air
  const arrive = reduceMotion ? 1 : 1 - (1 - Math.min(time / ARRIVAL, 1)) ** 3;
  const roll = Math.min(Math.max((time - rollStart) / ROLL, 0), 1);
  const surge = Math.sin(roll * Math.PI) * 6;
  const back = (1 - arrive) * -distance * 0.9 + surge;
  const bob = reduceMotion ? 0 : Math.sin(time * 1.6) * 0.8;
  craft.position.set(forward[0] * back + lean.x * 3, PLANE_Y + forward[1] * back + bob - lean.y * 3, surge * 1.4);

  roller.rotation.x = smooth(roll) * Math.PI * 2 + (reduceMotion ? 0 : Math.sin(time * 1.1) * 0.12) + lean.y * 0.5;
  roller.rotation.y = lean.x * 0.35;

  // the letters flip over one by one, like a departure board
  letters.forEach((letter, i) => {
    const t = reduceMotion ? 1 : Math.min(Math.max((time - 0.7 - i * 0.09) / 0.7, 0), 1);
    letter.visible = t > 0;
    letter.rotation.x = (1 - smooth(t)) * Math.PI * 1.5;
    letter.rotation.y = lean.x * 0.25;
  });
  // the slogans take turns, fading out just before the next one
  const turn = Math.max(time - 1.9, 0);
  const text = SLOGANS[Math.floor(turn / SLOGAN_TIME) % SLOGANS.length];
  if (slogan.textContent !== text) slogan.textContent = text;
  slogan.classList.toggle('shown', time > 1.9 && turn % SLOGAN_TIME < SLOGAN_TIME - SLOGAN_FADE);

  if (bumpy && !reduceMotion) {
    // flying upside down through rough air
    roller.rotation.x += Math.PI + Math.sin(time * 9) * 0.18;
    craft.position.x += Math.sin(time * 31) * 0.5;
    craft.position.y += Math.sin(time * 23) * 0.9;
    letters.forEach((letter, i) => (letter.position.y = WORD_Y + Math.sin(time * 17 + i * 2.3) * 0.45));
  }

  wait -= dt;
  if (wait <= 0 && !reduceMotion) {
    wait = 0;
    for (const tip of wingtips) {
      const particle = trail[next++ % trail.length];
      particle.age = 0;
      particle.mesh.position.set(...onCraft(tip));
    }
  }
  for (const particle of trail) {
    particle.age += dt / 0.95;
    particle.mesh.visible = particle.age < 1;
    if (!particle.mesh.visible) continue;
    particle.mesh.position.x -= forward[0] * 24 * dt;
    particle.mesh.position.y -= forward[1] * 24 * dt;
    const size = 0.45 * (1 - particle.age) * Math.min(1, particle.age * 8);
    particle.mesh.scale.set(size, size, size);
  }
});

window.addEventListener('pointermove', (e) => {
  pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
  pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
});
window.addEventListener('pointerdown', () => {
  if (!reduceMotion && time - rollStart > ROLL) rollStart = time;
});
