import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RenderPixelatedPass } from 'three/addons/postprocessing/RenderPixelatedPass.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';


// Constant
const PIXEL_SIZE = 2;
const BB_EXPORT_SCALE = 16; // Blockbench
const BB_UNIT = 1 / BB_EXPORT_SCALE; // 0.0625
const ANIM_DURATION = 300;
const DEG_PER_PX = 0.3;

// Rendered
const canvas = document.querySelector('#canvas');
const renderer = new THREE.WebGLRenderer({canvas: canvas});


// Composer
const composer = new EffectComposer(renderer);


// Scene
const scene = new THREE.Scene();


// Camera
const near = 0.05;
const far = 100;
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, near, far);

// Camera Position
const CAMERA_DISTANCE = 10;
// camera.position.set(
//     CAMERA_DISTANCE,
//     CAMERA_DISTANCE * Math.SQRT2 * Math.tan(Math.PI / 6),
//     CAMERA_DISTANCE
// );
// camera.lookAt(0, 0, 0);


let targetAngle = 45;
let startAngle = 45;
let currentAngle = targetAngle;
let animStart = 0;

let dragging = false;
let dragStartX = 0;
let dragStartAngle = 0;

window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    if (dragging) return
    if (event.code !== 'KeyE' && event.code !== 'KeyQ') return;

    startAngle = currentAngle;
    animStart = performance.now();
    targetAngle += event.code === 'KeyE' ? 90 : -90;   
});

const elevation = 30 * Math.PI / 180;
const centerOffset = 5
const center = new THREE.Vector3(centerOffset, centerOffset * Math.sqrt(2 / 3), centerOffset);
const horizontal = CAMERA_DISTANCE * Math.SQRT2;
const height = horizontal * Math.tan(elevation)


canvas.addEventListener('pointerdown', (event) => {
    if ( !event.isPrimary ) return;
    if ( event.button !== 0 ) return;

    canvas.setPointerCapture(event.pointerId);
    dragging = true;
    dragStartX = event.clientX;
    dragStartAngle = currentAngle;
});


canvas.addEventListener('pointermove', (event) => {
    if (!event.isPrimary || !dragging) return;
    
    currentAngle = dragStartAngle - (event.clientX - dragStartX) * DEG_PER_PX;
})

canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);

function endDrag(event) {
    if (!event.isPrimary || !dragging) return;
    
    dragging = false;
    targetAngle = Math.round((currentAngle - 45) / 90) * 90 + 45;
    startAngle = currentAngle;
    animStart = performance.now();
}







// Render Pixelated Pass
const renderPixelatedPass = new RenderPixelatedPass(PIXEL_SIZE, scene, camera);
renderPixelatedPass.depthEdgeStrength = 0
renderPixelatedPass.normalEdgeStrength = 0
composer.addPass(renderPixelatedPass);


// Output Pass
const outputPass = new OutputPass();
composer.addPass(outputPass);


// Light
const ambientLight = new THREE.AmbientLight(0xffffff, 1.5);
const directionalLight = new THREE.DirectionalLight(0xffffff, 2);
directionalLight.position.set(3, 5, 2);

scene.add(ambientLight);
scene.add(directionalLight);


// Group
const group = new THREE.Group();
group.position.set(centerOffset, 0, centerOffset);
scene.add(group);


// Models
const loader = new GLTFLoader();

const pieces = [
    { name: 'floor',      path: 'glb/floor.glb', position: [0, 0, 0],            rotationY: 0,           halfOffset: [0.5, 0.5] },
    { name: 'wall-right', path: 'glb/wall.glb',  position: [-0.5, 12.66, -66.5], rotationY: 0,           halfOffset: [0, 0] },
    { name: 'wall-left',  path: 'glb/wall.glb',  position: [-66.5, 12.66, 0.5],  rotationY: Math.PI / 2, halfOffset: [0, 0] },
];

async function loadModel(path) {
    const gltf = await loader.loadAsync(path);
    gltf.scene.traverse((obj) => {
        if (obj.isMesh) {
            obj.material.map.magFilter = THREE.NearestFilter;
            obj.material.map.minFilter = THREE.NearestFilter;
        }
    })

    return gltf.scene;
}

const paths = [... new Set(pieces.map(p => p.path))];
const loaded = await Promise.all(paths.map(loadModel));
const models = Object.fromEntries(paths.map((path, i) => [path, loaded[i]]))

for (const piece of pieces) {
    const mesh = models[piece.path].clone();
    mesh.position.set(piece.position[0] * BB_UNIT, piece.position[1] * BB_UNIT, piece.position[2] * BB_UNIT);
    mesh.rotation.y = piece.rotationY;
    mesh.name = piece.name;
    mesh.userData.basePosition = mesh.position.clone();
    mesh.userData.halfOffset = piece.halfOffset;
    group.add(mesh);
}


window.addEventListener('resize', resize);
resize();


// const clock = new THREE.Clock();

function animate() {
    // const delta = clock.getDelta();
    const t = (performance.now() - animStart) / ANIM_DURATION;

    if (!dragging) {
        if (t >= 1) {
            currentAngle = targetAngle;
        } else {
            currentAngle = startAngle + (targetAngle - startAngle) * easeOutBack(t);
        }
    }
    
    setCameraAngle(currentAngle);
    applyPixelPhase(currentAngle);
    
   // group.rotation.y += delta * 0.4;
    
    requestAnimationFrame(animate);
    composer.render()
    
}

animate();


function easeOutBack(t) {
    const c1 = 1.2;          // overshoot strength
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function applyPixelPhase(degrees){
    const f = (45 - degrees) * Math.PI / 180;
    const c = Math.cos(f), s = Math.sin(f);
    for (const mesh of group.children) {
        const h = mesh.userData.halfOffset;
        if (!h) continue;
        const base = mesh.userData.basePosition;
        mesh.position.set(
            base.x + (h[0] * (c - 1) - h[1] * s) * BB_UNIT,
            base.y,
            base.z + (h[0] * s + h[1] * (c - 1)) * BB_UNIT
        );
    }
}


function setCameraAngle(degrees){
    const rad = degrees * Math.PI / 180;
    const x = center.x + horizontal * Math.sin(rad);
    const z = center.z + horizontal * Math.cos(rad);
    const y = center.y + height;

    camera.position.set(x, y, z);
    camera.lookAt(center.x, center.y, center.z);
}

function resize(){
    const DPR = window.devicePixelRatio;

    // const RENDER_WIDTH = Math.floor(window.innerWidth * DPR / PIXEL_SIZE);
    // const RENDER_HEIGHT = Math.floor((window.innerHeight * DPR / PIXEL_SIZE));
    const RENDER_WIDTH = Math.floor(window.innerWidth * DPR / PIXEL_SIZE / 2) * 2;
    const RENDER_HEIGHT = Math.floor(window.innerHeight * DPR / PIXEL_SIZE / 2) * 2;

    if (RENDER_WIDTH <= 0 || RENDER_HEIGHT <= 0) {
        return;
    }

    const VIEW_HEIGHT = RENDER_HEIGHT / (16 * Math.SQRT2);

    const PHYS_WIDTH = RENDER_WIDTH * PIXEL_SIZE;
    const PHYS_HEIGHT = RENDER_HEIGHT * PIXEL_SIZE;


    // Rendered
    // renderer.setSize(RENDER_WIDTH, RENDER_HEIGHT, false);
    // renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setSize(PHYS_WIDTH, PHYS_HEIGHT, false);

    canvas.style.width = PHYS_WIDTH / DPR + 'px';
    canvas.style.height = PHYS_HEIGHT / DPR + 'px';
    //console.log(canvas.clientWidth, canvas.clientHeight, canvas.width, canvas.height);


    // Composer
    composer.setSize(PHYS_WIDTH, PHYS_HEIGHT);


   // Camera
    const aspect = RENDER_WIDTH / RENDER_HEIGHT;
    camera.top = VIEW_HEIGHT / 2;
    camera.bottom = camera.top * -1;
    camera.right = VIEW_HEIGHT * aspect / 2;
    camera.left = camera.right * -1;
    camera.updateProjectionMatrix();
}