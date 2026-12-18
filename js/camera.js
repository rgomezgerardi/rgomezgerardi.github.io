import * as THREE from 'three';

const ANIM_DURATION = 1000;
const DEG_PER_PX = 0.3;


// Camera Position
const CAMERA_DISTANCE = 500;
const near = 0.05;
const far = 1000;


const elevation = 30 * Math.PI / 180;
export const centerOffset = 5;
const center = new THREE.Vector3(centerOffset, centerOffset * Math.sqrt(2 / 3), centerOffset);
const horizontal = CAMERA_DISTANCE * Math.SQRT2;
const height = horizontal * Math.tan(elevation)



export class CameraController {
    constructor(canvas) {
        this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, near, far);

        this.targetAngle = 45;
        this.startAngle = 45;
        this.currentAngle = 45;
        this.animStart = 0;

        this.dragging = false;
        this.dragStartX = 0;
        this.dragStartAngle = 0;

        
        window.addEventListener('keydown', (event) => {
            if (event.repeat) return;
            if (this.dragging) return
            if (event.code !== 'KeyE' && event.code !== 'KeyQ') return;

            this.startAngle = this.currentAngle;
            this.animStart = performance.now();
            this.targetAngle += event.code === 'KeyE' ? 90 : -90;
        });


        canvas.addEventListener('pointerdown', (event) => {
            if (!event.isPrimary) return;
            if (event.button !== 0) return;

            canvas.setPointerCapture(event.pointerId);
            this.dragging = true;
            this.dragStartX = event.clientX;
            this.dragStartAngle = this.currentAngle;
        });


        canvas.addEventListener('pointermove', (event) => {
            if (!event.isPrimary || !this.dragging) return;

            this.currentAngle = this.dragStartAngle - (event.clientX - this.dragStartX) * DEG_PER_PX;
        })

        canvas.addEventListener('pointerup', (event) => this.endDrag(event));
        canvas.addEventListener('pointercancel', (event) => this.endDrag(event)); 
        
    }


    endDrag(event) {
        if (!event.isPrimary || !this.dragging) return;

        this.dragging = false;
        this.targetAngle = Math.round((this.currentAngle - 45) / 90) * 90 + 45;
        this.startAngle = this.currentAngle;
        this.animStart = performance.now();
    }

    
    update() {
        const t = (performance.now() - this.animStart) / ANIM_DURATION;

        if (!this.dragging) {
            if (t >= 1) {
                this.currentAngle = this.targetAngle;
            } else {
                this.currentAngle = this.startAngle + (this.targetAngle - this.startAngle) * easeOutBack(t);
            }
        }
    
        this.setCameraAngle(this.currentAngle);
        return this.currentAngle;
    }
    
    
    setCameraAngle(degrees){
        const rad = degrees * Math.PI / 180;
        const x = center.x + horizontal * Math.sin(rad);
        const z = center.z + horizontal * Math.cos(rad);
        const y = center.y + height;

        this.camera.position.set(x, y, z);
        this.camera.lookAt(center.x, center.y, center.z);
    }
}


function easeOutBack(t) {
    const c1 = 1;          // overshoot strength
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}
