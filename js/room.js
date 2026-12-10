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
    { name: 'wall-north', path: 'glb/wall.glb',  position: [-0.5, 12.66, -66.5], rotationY: 0,           halfOffset: [0, 0] },
    { name: 'wall-west',  path: 'glb/wall.glb',  position: [-66.5, 12.66, 0.5],  rotationY: Math.PI / 2, halfOffset: [0, 0] },
    // { name: 'cube',  path: 'glb/cube.glb',  position: [0, 60, 0],  rotationY: 0, halfOffset: [0, 0] },
    // { name: 'sphere',  path: 'glb/sphere.glb',  position: [0, 60, 0],  rotationY: 0, halfOffset: [0, 0] },
];

async function loadModel(path) {
    const gltf = await loader.loadAsync(path);
    gltf.scene.traverse((obj) => {
        if (obj.isMesh) {
            obj.material.map.magFilter = THREE.NearestFilter;
            obj.material.map.minFilter = THREE.NearestFilter;

            obj.castShadow = true;
            obj.receiveShadow = true;
            
            obj.material.onBeforeCompile = (shader) => {
                shader.fragmentShader = shader.fragmentShader.replace(
                    'void main() {',
                    
                    `float bayer2(vec2 p) {
                    vec2 q = mod(floor(p), 2.0);
                    return (2.0 * q.x + 3.0 * q.y - 4.0 * q.x * q.y + 0.5) / 4.0;
                    }
                    
                    float bayer4(vec2 p) {
                    ivec2 q = ivec2(mod(floor(p), 4.0));
                    const float m[16] = float[16](
                        0.,  8.,  2., 10.,
                        12., 4., 14.,  6.,
                        3., 11.,  1.,  9.,
                        15., 7., 13.,  5.
                    );
                        return (m[q.x + 4 * q.y] + 0.5) / 16.0;
                    }
                    
                    void main() {`
                );
                
                
                shader.fragmentShader = shader.fragmentShader.replace(
                    '#include <lights_physical_fragment>',
                    `vec3 baseColor = diffuseColor.rgb;
                     diffuseColor.rgb = vec3(1.0);
                     #include <lights_physical_fragment>`
                );
                
                shader.fragmentShader = shader.fragmentShader.replace(
                    '#include <opaque_fragment>',
                    `float light = dot(outgoingLight, vec3(0.299, 0.587, 0.114));
                     //float lit = 1.0;  // Disable Shadows
                     float lit = step(bayer2(gl_FragCoord.xy), light); 
                     outgoingLight = mix(vec3(1.0, 1.0, 1.0), baseColor, lit); 
                     #include <opaque_fragment>`
                );
            }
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
