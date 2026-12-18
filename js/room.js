import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { centerOffset } from './camera.js';

const BB_EXPORT_SCALE = 16; // Blockbench
const BB_UNIT = 1 / BB_EXPORT_SCALE; // 0.0625

const DROP_START_HEIGHT = 40;  // default start height (world units) and reference height for DROP_DURATION
const METERS_PER_UNIT = 0.08;  // only sets the animation speed (gravity scale), not the room's real size
// Time of the first fall from DROP_START_HEIGHT under real gravity (sqrt(2h/g)); other heights scale with sqrt(h)
const DROP_DURATION = Math.sqrt(2 * DROP_START_HEIGHT * METERS_PER_UNIT / 9.81) * 1000;
const DROP_STAGGER = 400;  // ms between groups (floor, walls, objects)
const DROP_ORDER = { floor: 0, wall: 1, object: 2 };
const DROP_PIECE_STAGGER = 100;  // ms between pieces inside a group
const DEFAULT_BOUNCE = 0.52;
const PIXEL_Y = BB_UNIT * Math.sqrt(2 / 3);  // one art pixel in world Y at the 30° camera: BB_UNIT * sqrt(2/3)
let dropStart = null;

// Direction from the table toward the light. main.js updates it every frame, and makeShadowMesh reads it to know where to project shadows
export const lightDir = new THREE.Vector3(0, 1, 0);
// Height of the table's surface, a bit below the floor so they don't overlap
const TABLE_Y = -BB_UNIT * 20;

// The camera's ease-out approaches the snap angle slowly, so without a margin the fade would creep toward 1 and leave a sliver of the wall for the whole tail of the ease.
// With a margin, the fade reaches exactly 0 or 1 about 8° before the snap angle and holds. Lower value = bigger margin (0.6 ≈ 8°, 0.7 ≈ 0.5°).
const FADE_SNAP_MARGIN = 0.6;       // lower = walls finish fading earlier before the snap angle
const FADE_BAND_WIDTH  = 0.2;       // dither band width, as a fraction of the wall length
const FADE_MATRIX      = 'bayer2';  // or 'bayer4' for a finer band
const FADE_EASE_MIX = 0.5;   // 0 = linear, 1 = full smoothstep

// p: 0..1 position along the wall's length (flipped by uSide so the wipe starts at the end nearer the camera)
// e: front edge of the wipe, overshoots by W so the band fully leaves at fade 1
// k: 0 behind the band (always discarded), 1 ahead of it (always kept), a ramp inside
const FADE_BAND = `
    vec3 w = (vWallPos - uWallMin) / uWallSize;
    float p = uSide > 0.0 ? 1.0 - w.x : w.x;
    const float W = ${FADE_BAND_WIDTH.toFixed(3)};
    float e = uFade * (1.0 + W);
    float k = clamp((p - (e - W)) / W, 0.0, 1.0);
    
    // \`vec3 w = (vWallPos - uWallMin) / uWallSize;
    // float d = w.x + w.y;
    // if (d < uFade * 2.0) discard;           
    
    // \`vec3 w = (vWallPos - uWallMin) / uWallSize;
    // float d = length(w.xy - 0.5) / 0.7071;
    // if (d < uFade * 1.05) discard;
    
    // \`vec3 w = (vWallPos - uWallMin) / uWallSize;
    // float p = uSide > 0.0 ? 1.0 - w.x : w.x;
    // if (p < uFade * 1.01) discard;
`;



const _dir = new THREE.Vector3();


// Group
export const group = new THREE.Group();
group.position.set(centerOffset, 0, centerOffset);


// Models
const loader = new GLTFLoader();


// normal: the wall's outward direction [x, z], used by applyWallFade
// walls are offset so their inner faces sit flush against the floor
// optional: normal (walls only), bounce (default DEFAULT_BOUNCE), dropHeight (default DROP_START_HEIGHT)
const pieces = [
    { name: 'floor',      path: 'glb/floor.glb', position: [0, 0, 0],            rotationY: 0,           halfOffset: [0.5, 0.5],                drop: 'floor', bounce: 0.3},  
    { name: 'wall-north', path: 'glb/wall.glb',  position: [-0.5, 12.66, -66.5], rotationY: 0,           halfOffset: [0, 0] , normal: [0, -1],  drop: 'wall'}, 
    { name: 'wall-west',  path: 'glb/wall.glb',  position: [-66.5, 12.66, 0.5],  rotationY: Math.PI / 2, halfOffset: [0, 0] , normal: [-1, 0],  drop: 'wall'},
    { name: 'wall-south', path: 'glb/wall.glb', position: [0.5, 12.66, 66.5],  rotationY: Math.PI,       halfOffset: [0, 0] , normal: [0, 1],   drop: 'wall'},
    { name: 'wall-east',  path: 'glb/wall.glb', position: [66.5, 12.66, -0.5], rotationY: -Math.PI / 2,  halfOffset: [0, 0] , normal: [1, 0],   drop: 'wall'}, 
    // { name: 'cube',  path: 'glb/cube.glb',  position: [0, 60, 0],  rotationY: 0, halfOffset: [0, 0] },
    { name: 'sphere', path: 'glb/sphere.glb', position: [0, 60, 0], rotationY: 0, halfOffset: [0, 0], drop: 'object', bounce: 0.7, dropHeight: 40}, 
];


// Injects the dithered lighting and the wall fade into a material's shader.
// Needs its own cloned material per mesh (each wall has its own fade value).
// Returns a depth material so the shadow pass applies the same fade.
function applyDither(material, geometry) {
    material.userData.fade = { value: 0 };
    material.userData.side = { value: 1 };
    
    geometry.computeBoundingBox();
    const bb = geometry.boundingBox;
    material.userData.wallMin  = { value: bb.min.clone() };
    material.userData.wallSize = { value: bb.max.clone().sub(bb.min) };
    
    material.onBeforeCompile = (shader) => {
        shader.uniforms.uFade = material.userData.fade;
        shader.uniforms.uSide = material.userData.side;
        shader.uniforms.uWallMin  = material.userData.wallMin;
        shader.uniforms.uWallSize = material.userData.wallSize;
        
        shader.fragmentShader = shader.fragmentShader.replace(
            'void main() {',
            `uniform float uFade;
            uniform float uSide;
            uniform vec3 uWallMin;
            uniform vec3 uWallSize;
            varying vec3 vWallPos;
            
            float bayer2(vec2 p) {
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
            
            float diag(vec2 p) {
                return (mod(p.x + p.y, 8.0) + 0.5) / 8.0;
            }

            void main() {`
        );

        // Save the texture color and light the surface as plain white, so the lighting math returns pure light. The texture gets mixed back in after quantizing.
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
             //outgoingLight = mix(vec3(1.0, 0, 0), baseColor, lit);  // red
             #include <opaque_fragment>`
        );

        shader.fragmentShader = shader.fragmentShader.replace(
            '#include <clipping_planes_fragment>',
            
            `${FADE_BAND}
            if (k < ${FADE_MATRIX}(gl_FragCoord.xy)) discard;
            
            #include <clipping_planes_fragment>`
        );

        shader.vertexShader = shader.vertexShader.replace(
            'void main() {',
            `varying vec3 vWallPos;
             void main() {`
        );
        
        shader.vertexShader = shader.vertexShader.replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
             vWallPos = position;`
        );
    };
    
    // The shadow pass draws with its own depth material, which doesn't run the discard above.
    // Without this, faded walls keep casting their shadows. Hard cut (no dither): the shadow map has its own pixel grid.
    const depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    depthMat.onBeforeCompile = (shader) => {
        shader.uniforms.uFade     = material.userData.fade;
        shader.uniforms.uSide     = material.userData.side;
        shader.uniforms.uWallMin  = material.userData.wallMin;
        shader.uniforms.uWallSize = material.userData.wallSize;

        shader.vertexShader = shader.vertexShader
            .replace('void main() {', 'varying vec3 vWallPos;\nvoid main() {')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWallPos = position;');

        shader.fragmentShader = shader.fragmentShader
            .replace('void main() {',
                `uniform float uFade; uniform float uSide;
                 uniform vec3 uWallMin; uniform vec3 uWallSize;
                 varying vec3 vWallPos;
                 void main() {`)
            .replace('#include <clipping_planes_fragment>',
                `${FADE_BAND}
                 if (k < 0.5) discard;
                 #include <clipping_planes_fragment>`);
    };
    return depthMat;
}


// d: how much this wall faces the camera (1 head-on, 0 sideways, -1 behind)
// FADE_SNAP_MARGIN: fade reaches 0 or 1 before the snap angle, so the camera ease-out leaves no slivers
// eased: smoothstep blend so the wipe starts and ends gently (matters mostly while dragging)
// side: which end of the wall is nearer the camera
export function applyWallFade(camera) {
    camera.getWorldDirection(_dir);
    const len = Math.hypot(_dir.x, _dir.z);
    const cx = -_dir.x / len, cz = -_dir.z / len;   // direction toward the camera

    for (const mesh of group.children) {
        const n = mesh.userData.normal;
        if (!n) continue;
        const d = n[0] * cx + n[1] * cz;
        
        // remap d so the fade saturates at ±FADE_SNAP_MARGIN instead of at the snap angle
        // const fade = Math.min(1, Math.max(0, 0.5 + d * Math.SQRT1_2));
        const fade = 0.5 + 0.5 * THREE.MathUtils.clamp(d / FADE_SNAP_MARGIN, -1, 1);
        
        const eased = fade + (fade * fade * (3 - 2 * fade) - fade) * FADE_EASE_MIX;
        
        // a fully faded wall discards every pixel anyway, so skip drawing it (also drops it from the shadow pass)
        mesh.visible = eased < 0.999;
        
        const side = Math.sign(-n[1] * cx + n[0] * cz);
        mesh.traverse(o => {
            if (o.isMesh && o.material.userData.fade) {
                o.material.userData.fade.value = eased;
                o.material.userData.side.value = side;
                
            }
        });
    }
}


async function loadModel(path) {
    const gltf = await loader.loadAsync(path);
    gltf.scene.traverse((obj) => {
        if (obj.isMesh) {
            obj.material.map.magFilter = THREE.NearestFilter;
            obj.material.map.minFilter = THREE.NearestFilter;

            obj.castShadow = true;
            obj.receiveShadow = true;
        }
    })

    return gltf.scene;
}


const paths = [... new Set(pieces.map(p => p.path))];
const loaded = await Promise.all(paths.map(loadModel));
const models = Object.fromEntries(paths.map((path, i) => [path, loaded[i]]))
const dropCount = {};


for (const piece of pieces) {
    const mesh = models[piece.path].clone();
    mesh.userData.normal = piece.normal;
    

    // Collect the meshes first and then add to them. Adding while traversing would visit the new shadow meshes too, and loop forever
    const parts = [];
    mesh.traverse((obj) => { if (obj.isMesh) parts.push(obj); });
    for (const obj of parts) {
        obj.material = obj.material.clone();  // each piece needs its own material (own fade value)
        obj.customDepthMaterial = applyDither(obj.material, obj.geometry);  // dither + fade, and the depth material for the floor/wall shadows
        obj.add(makeShadowMesh(obj.geometry, obj.material));  // flat copy that draws this piece's shadow on the table
    }

    mesh.position.fromArray(piece.position).multiplyScalar(BB_UNIT);
    mesh.rotation.y = piece.rotationY;
    mesh.name = piece.name;
    mesh.userData.basePosition = mesh.position.clone();
    mesh.userData.halfOffset = piece.halfOffset;
    mesh.userData.normal = piece.normal;
    mesh.userData.dropGroup = piece.drop;
    mesh.userData.bounce = piece.bounce ?? DEFAULT_BOUNCE;
    mesh.userData.dropHeight = piece.dropHeight ?? DROP_START_HEIGHT;
    
    mesh.userData.dropOffset = mesh.userData.dropHeight;  // Current height above the final position; updateDrop rewrites it every frame
    
    const index = dropCount[piece.drop] ?? 0;
    dropCount[piece.drop] = index + 1;
    mesh.userData.dropIndex = index;
    
    group.add(mesh);
}


// Table: a huge flat plane under the room. It doesn't receive the shadow picture,
// the shadows on it come from the flattened copies in makeShadowMesh
const geometry = new THREE.PlaneGeometry(1000, 1000);  // big enough to fill tall screens
const material = new THREE.MeshStandardMaterial({});   // lit material, a realistic table is planned later (#11)
const table = new THREE.Mesh(geometry, material);

// material.color = new THREE.Color(0xff0000);  // red test color
material.color = new THREE.Color(0x000000);
table.rotation.x = -Math.PI / 2;  // PlaneGeometry stands upright, this lays it flat facing up
table.position.y = TABLE_Y;
table.receiveShadow = false;
group.add(table);



// Builds the shadow of a piece on the table: the same geometry with a material whose vertex shader
// flattens it onto the table along the light direction, and whose fragment shader dithers it
// with the same fade as the wall (on the screen's pixel grid)
function makeShadowMesh(geometry, srcMat) {
    const mat = new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.DoubleSide });  // flat color, no lighting. DoubleSide: flattened triangles can end up facing either way

    mat.onBeforeCompile = (shader) => {
        shader.uniforms.uLightDir = { value: lightDir };
        shader.uniforms.uY        = { value: TABLE_Y + 0.01 };  // just above the table so they don't z-fight
        // shared with the wall's material, so the shadow fades together with the wall
        shader.uniforms.uFade     = srcMat.userData.fade;
        shader.uniforms.uSide     = srcMat.userData.side;
        shader.uniforms.uWallMin  = srcMat.userData.wallMin;
        shader.uniforms.uWallSize = srcMat.userData.wallSize;

        shader.vertexShader = shader.vertexShader
            .replace('void main() {',
                `uniform vec3 uLightDir; uniform float uY;
                 varying vec3 vWallPos;
                 void main() {`)
            .replace('#include <project_vertex>',
                `vec4 wp = modelMatrix * vec4(transformed, 1.0);  // vertex position in the world
                 // slide the vertex along the light ray until it reaches the table's height
                 wp.xyz -= uLightDir * ((wp.y - uY) / uLightDir.y);
                 vWallPos = position;  // the fade needs the position inside the wall
                 vec4 mvPosition = viewMatrix * wp;
                 gl_Position = projectionMatrix * mvPosition;`);

        shader.fragmentShader = shader.fragmentShader
            .replace('void main() {',
                `uniform float uFade; uniform float uSide;
                 uniform vec3 uWallMin; uniform vec3 uWallSize;
                 varying vec3 vWallPos;
                 float bayer2(vec2 p) {
                     vec2 q = mod(floor(p), 2.0);
                     return (2.0 * q.x + 3.0 * q.y - 4.0 * q.x * q.y + 0.5) / 4.0;
                 }
                 void main() {`)
            .replace('#include <clipping_planes_fragment>',
                `${FADE_BAND}
                 if (k < bayer2(gl_FragCoord.xy)) discard;  // same dither as the wall fade`);
    };
    const shadow = new THREE.Mesh(geometry, mat);
    shadow.frustumCulled = false;  // the flattened shape is not where the original bounding box is, so don't let Three.js hide it
    return shadow;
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
            base.y + mesh.userData.dropOffset,   // dropOffset must be added here, because this function overwrites position every frame
            base.z + (h[0] * s + h[1] * (c - 1)) * BB_UNIT
        );
    }
}

// s = time since this piece's delay, in units of its first fall (s = 1 is the first impact)
export function updateDrop(now) {
    if (!dropStart){
        dropStart = now;
    }

    const elapsed = now - dropStart;
    for (const mesh of group.children) {
        if (!mesh.userData.basePosition) continue;
        const delay = DROP_ORDER[mesh.userData.dropGroup] * DROP_STAGGER + mesh.userData.dropIndex * DROP_PIECE_STAGGER;
        const duration = DROP_DURATION * Math.sqrt(mesh.userData.dropHeight / DROP_START_HEIGHT);
        const s = Math.max(0, (elapsed - delay) / duration);
        const k = bounceFall(s, mesh.userData.bounce);
        
        const raw = mesh.userData.dropHeight * k;
        mesh.userData.dropOffset = Math.round(raw / PIXEL_Y) * PIXEL_Y;
    }
}


// Fraction of the start height left at time s. e = restitution (share of the speed kept per impact)
// Each bounce is a parabola e times shorter than the previous one
function bounceFall(s, e) {
    e = Math.min(e, 0.95);
    if (s < 1) return 1 - s * s;       // first fall takes exactly 1 unit of time
    s -= 1;
    let d = 2 * e;                     // duration of the first bounce
    while (s > d) {
        s -= d;
        d *= e;
        if (d < 1e-4) return 0;        // the bounces are done
    }
    return s * (d - s);
}