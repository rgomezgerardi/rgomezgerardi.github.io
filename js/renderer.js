import * as THREE from 'three';
import { RenderPixelatedPass } from 'three/addons/postprocessing/RenderPixelatedPass.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';


const PIXEL_SIZE = 2;


export class PixelRenderer {
    constructor(canvas, scene, camera) {
        this.canvas = canvas;
        this.camera = camera;


        // Rendered
        this.renderer = new THREE.WebGLRenderer({canvas: canvas});

        // Composer
        this.composer = new EffectComposer(this.renderer);


        // Render Pixelated Pass
        const renderPixelatedPass = new RenderPixelatedPass(PIXEL_SIZE, scene, camera);
        renderPixelatedPass.depthEdgeStrength = 0;
        renderPixelatedPass.normalEdgeStrength = 0;
        this.composer.addPass(renderPixelatedPass);

        
        // Output Pass
        const outputPass = new OutputPass();
        this.composer.addPass(outputPass);


        // Responsive
        this.needsResize = false;
        this.lastWidth = 0;
        this.lastHeight = 0;
        this.lastDPR = 0;
        window.addEventListener('resize', () => this.needsResize = true);
        this.resize();


        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.BasicShadowMap;
    }

    resize() {
        const DPR = window.devicePixelRatio;

        // const RENDER_WIDTH = Math.floor(window.innerWidth * DPR / PIXEL_SIZE);
        // const RENDER_HEIGHT = Math.floor((window.innerHeight * DPR / PIXEL_SIZE));
        const RENDER_WIDTH = Math.floor(window.innerWidth * DPR / PIXEL_SIZE / 2) * 2;
        const RENDER_HEIGHT = Math.floor(window.innerHeight * DPR / PIXEL_SIZE / 2) * 2;

        if (RENDER_WIDTH <= 0 || RENDER_HEIGHT <= 0) {
            return;
        }
        
        if (RENDER_WIDTH === this.lastWidth && RENDER_HEIGHT === this.lastHeight && DPR === this.lastDPR) {
            return;
        }

        const VIEW_HEIGHT = RENDER_HEIGHT / (16 * Math.SQRT2);

        const PHYS_WIDTH = RENDER_WIDTH * PIXEL_SIZE;
        const PHYS_HEIGHT = RENDER_HEIGHT * PIXEL_SIZE;
        
        this.lastWidth = RENDER_WIDTH;
        this.lastHeight = RENDER_HEIGHT;
        this.lastDPR = DPR;


        // Rendered
        // renderer.setSize(RENDER_WIDTH, RENDER_HEIGHT, false);
        // renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.setSize(PHYS_WIDTH, PHYS_HEIGHT, false);

        this.canvas.style.width = PHYS_WIDTH / DPR + 'px';
        this.canvas.style.height = PHYS_HEIGHT / DPR + 'px';
        //console.log(canvas.clientWidth, canvas.clientHeight, canvas.width, canvas.height);


        // Composer
        this.composer.setSize(PHYS_WIDTH, PHYS_HEIGHT);


        // Camera
        const aspect = RENDER_WIDTH / RENDER_HEIGHT;
        this.camera.top = VIEW_HEIGHT / 2;
        this.camera.bottom = this.camera.top * -1;
        this.camera.right = VIEW_HEIGHT * aspect / 2;
        this.camera.left = this.camera.right * -1;
        this.camera.updateProjectionMatrix();
    }

    render() {
        if (this.needsResize){
            this.needsResize = false;
            this.resize();
        }
        
        this.composer.render();
    }
}