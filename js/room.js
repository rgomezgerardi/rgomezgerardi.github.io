import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { centerOffset } from './camera.js';

const BB_EXPORT_SCALE = 16; // Blockbench
const BB_UNIT = 1 / BB_EXPORT_SCALE; // 0.0625


// Group
export const group = new THREE.Group();
group.position.set(centerOffset, 0, centerOffset);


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
    mesh.position.fromArray(piece.position).multiplyScalar(BB_UNIT);
    mesh.rotation.y = piece.rotationY;
    mesh.name = piece.name;
    mesh.userData.basePosition = mesh.position.clone();
    mesh.userData.halfOffset = piece.halfOffset;
    group.add(mesh);
}


export function applyPixelPhase(degrees){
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
