import * as THREE from 'three';
import { PixelRenderer } from './renderer.js';
import { CameraController } from './camera.js';
import { applyPixelPhase, applyWallFade, lightDir, group, updateDrop } from './room.js';




const scene = new THREE.Scene();

const canvas = document.querySelector('#canvas');

const cameraController = new CameraController(canvas);

const pixelRenderer = new PixelRenderer(canvas, scene, cameraController.camera);

scene.add(group);  // Room


// Light
const ambientLight = new THREE.AmbientLight(0xff0000, 1);
const directionalLight = new THREE.DirectionalLight(0xffffff, 4);

directionalLight.position.set(17, 24.08, 13);
// directionalLight.position.set(-15, 24.08, 5);
// directionalLight.position.set(-13.8, 24.08, 11.84);
directionalLight.target.position.set(5, 4.08, 5);  // What the light points at: the center of the room (same as `center` in camera.js)

directionalLight.castShadow = true;
directionalLight.shadow.normalBias = 0.02;  // Pushes the shadow lookup slightly along the surface normal, avoids shadow acne (stripes)
directionalLight.shadow.mapSize.set(2048, 2048);  // Resolution of the shadow picture. Higher = more accurate edges, more GPU memory (optional)

// The light "sees" through a square window to draw shadows; anything outside it gets no shadow
const shadowCam = directionalLight.shadow.camera;
shadowCam.left = -8;     // window size in world units, centered on the target
shadowCam.right = 8;
shadowCam.top = 8;
shadowCam.bottom = -8;
shadowCam.updateProjectionMatrix();  // Needed after changing the window, so Three.js recalculates the camera


scene.add(ambientLight);
scene.add(directionalLight);
scene.add(directionalLight.target);  // The target must be in the scene, or changes to its position are ignored




animate();


function animate() {
    const angle = cameraController.update(); 
    applyPixelPhase(angle);
    updateDrop(performance.now());
    
    // turn the light around the room center by the same amount as the camera
    const d = (angle - 45) * Math.PI / 180;
    const c = Math.cos(d), s = Math.sin(d);
    directionalLight.position.set(5 + 12 * c + 8 * s, 24.08, 5 - 12 * s + 8 * c);
    lightDir.copy(directionalLight.position).sub(directionalLight.target.position).normalize();
    
    
    applyWallFade(cameraController.camera);
    requestAnimationFrame(animate);
    pixelRenderer.render()
}