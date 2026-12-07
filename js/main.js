import * as THREE from 'three';
import { PixelRenderer } from './renderer.js';
import { CameraController } from './camera.js';
import { applyPixelPhase, group } from './room.js';



const scene = new THREE.Scene();

const canvas = document.querySelector('#canvas');

const cameraController = new CameraController(canvas);

const pixelRenderer = new PixelRenderer(canvas, scene, cameraController.camera);

scene.add(group);  // Room


// Light
const ambientLight = new THREE.AmbientLight(0xffffff, 1.5);
const directionalLight = new THREE.DirectionalLight(0xffffff, 2);
directionalLight.position.set(3, 5, 2);

scene.add(ambientLight);
scene.add(directionalLight);


animate();


function animate() {
    const angle = cameraController.update(); 
    applyPixelPhase(angle);
    requestAnimationFrame(animate);
    pixelRenderer.render()
}