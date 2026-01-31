import * as THREE from 'https://cdn.skypack.dev/three@0.136.0';

let scene, camera, renderer;
let carInterior, steeringWheel, gearStick;
let trees = [], cows = [], cars = [];
let speed = 0, steerAngle = 0, isDead = false;
let distance = 0;

// Game State
let currentGear = 0; // 0=N, 1-5, -1=R
const GEAR_RATIOS = { '-1': -0.05, 0: 0, 1: 0.0375, 2: 0.0625, 3: 0.1, 4: 0.1125, 5: 0.1875 };
const MAX_SPEED = 0.22;

// Critical Events
let eventActive = null; 
let brakeFailed = false;
let eventStartTime = 0;
let reactionTime = null;

function init() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0xaaccff);
    scene.fog = new THREE.Fog(0xaaccff, 20, 500);

    // Standard Camera for Simple View
    camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 1000);
    camera.position.set(0.1, 1.5, 0.4); 
    camera.rotation.set(-0.15, 0, 0); 

    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.setPixelRatio(window.devicePixelRatio);
    document.body.appendChild(renderer.domElement);

    setupLighting();
    createWorld();
    createCarInterior(); // The SIMPLE INTERIOR
    
    animate();
    
    // Schedulers
    setTimeout(triggerRandomEvent, 10000 + Math.random() * 15000);
    setInterval(spawnTraffic, 2000);
    
    showInstructor("WELCOME! PRESS 'X' TO SHIFT INTO GEAR 1");
}

function setupLighting() {
    const ambient = new THREE.AmbientLight(0xffffff, 0.6);
    scene.add(ambient);

    const sun = new THREE.DirectionalLight(0xffffff, 1.2);
    sun.position.set(50, 100, 20);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 2048;
    sun.shadow.mapSize.height = 2048;
    scene.add(sun);
}

function createWorld() {
    // Road
    const roadGeo = new THREE.PlaneGeometry(20, 2000); 
    const roadMat = new THREE.MeshStandardMaterial({ color: 0x333333, roughness: 0.9 });
    const road = new THREE.Mesh(roadGeo, roadMat);
    road.rotation.x = -Math.PI / 2;
    road.receiveShadow = true;
    scene.add(road);

    // Lines
    const lineGeo = new THREE.PlaneGeometry(0.3, 5);
    const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    for(let i = 0; i < 300; i++) {
        const line = new THREE.Mesh(lineGeo, lineMat);
        line.rotation.x = -Math.PI / 2;
        line.position.set(0, 0.02, -i * 12);
        scene.add(line);
    }
    
    // Grass
    const grassGeo = new THREE.PlaneGeometry(400, 2000);
    const grassMat = new THREE.MeshStandardMaterial({ color: 0x33aa33 });
    const grass = new THREE.Mesh(grassGeo, grassMat);
    grass.rotation.x = -Math.PI / 2;
    grass.position.y = -0.05;
    scene.add(grass);

    // Trees
    for(let i = 0; i < 200; i++) {
        const x = (Math.random() > 0.5 ? 1 : -1) * (15 + Math.random() * 40);
        createTree(x, -i * 15 - Math.random() * 10);
    }
}

function createTree(x, z) {
    const group = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.8, 2, 8), new THREE.MeshStandardMaterial({ color: 0x5a4a3a }));
    trunk.position.y = 1;
    group.add(trunk);
    const leaves = new THREE.Mesh(new THREE.ConeGeometry(3, 6, 8), new THREE.MeshStandardMaterial({ color: 0x22aa44 }));
    leaves.position.y = 5;
    group.add(leaves);
    group.position.set(x, 0, z);
    group.castShadow = true;
    scene.add(group);
    trees.push(group);
}

function createCarInterior() {
    carInterior = new THREE.Group();

    // 1. Simple Box Dashboard
    const dash = new THREE.Mesh(
        new THREE.BoxGeometry(4, 0.5, 1), 
        new THREE.MeshStandardMaterial({ color: 0x222222 })
    );
    // Adjusted height to ensure it is visible with FOV 60
    dash.position.set(0, -0.5, -1);
    carInterior.add(dash);

    // 2. Simple Steering Wheel
    const wheelGroup = new THREE.Group();
    wheelGroup.add(new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.04, 16, 60), new THREE.MeshStandardMaterial({ color: 0x111111 })));
    wheelGroup.add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.02), new THREE.MeshStandardMaterial({ color: 0x444444 })));
    
    steeringWheel = wheelGroup;
    steeringWheel.position.set(0.4, -0.25, -0.7); // Slightly higher for visibility
    steeringWheel.rotation.x = -0.2;
    carInterior.add(steeringWheel);

    // 3. Simple Gear Stick
    const stickGroup = new THREE.Group();
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.3), new THREE.MeshStandardMaterial({ color: 0x888888 }));
    stick.position.y = 0.15;
    stickGroup.add(stick);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.05), new THREE.MeshStandardMaterial({ color: 0x111111 }));
    knob.position.y = 0.3;
    stickGroup.add(knob);
    
    gearStick = stickGroup;
    gearStick.position.set(-0.35, -0.5, -0.4); 
    carInterior.add(gearStick);

    // Adds to camera so it stays fixed in view
    camera.add(carInterior);
    scene.add(camera);
}

function createTrafficCar(x, z, color, isOncoming) {
    const group = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1, 4), new THREE.MeshStandardMaterial({ color: color }));
    body.position.y = 0.5;
    group.add(body);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.6, 2), new THREE.MeshStandardMaterial({ color: 0x111111 }));
    roof.position.y = 1.3;
    group.add(roof);

    group.position.set(x, 0, z);
    group.userData = { speed: isOncoming ? 0.22 : 0.12, isOncoming: isOncoming };
    scene.add(group);
    cars.push(group);
}

function spawnTraffic() {
    if(Math.random() > 0.6) return;
    const lane = Math.random() > 0.5 ? -4 : 4;
    const isOncoming = (lane === 4);
    const zStart = isOncoming ? -500 : -300;
    const color = isOncoming ? 0xffaa00 : 0xcc0000;
    createTrafficCar(lane, zStart, color, isOncoming);
}

function spawnCow() {
    // Basic Falling Cow
    const cowG = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1, 2.5), new THREE.MeshStandardMaterial({ color: 0xffffff }));
    body.position.y = 0.5;
    cowG.add(body);
    
    const lane = Math.random() > 0.5 ? -4 : 4;
    cowG.position.set(lane, 20, -100);
    cowG.userData = { isFalling: true, vy: -0.5 };
    scene.add(cowG);
    cows.push(cowG);
}

// Controls
const keys = {};
window.onkeydown = (e) => {
    if(isDead) return;
    keys[e.code] = true;
    
    // Measure Reaction
    if (eventActive && !reactionTime) {
        if (eventActive === 'tyre_burst' && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) {
            reactionTime = (Date.now() - eventStartTime) / 1000;
        }
        if (eventActive === 'brake_fail' && (e.code === 'KeyZ')) { // Downshift
             reactionTime = (Date.now() - eventStartTime) / 1000;
        }
        if (eventActive === 'cow' && (e.code === 'ArrowDown')) { // Brake
             reactionTime = (Date.now() - eventStartTime) / 1000;
        }
    }

    if (e.code === 'KeyZ') shiftGear(-1);
    if (e.code === 'KeyX') shiftGear(1);
};
window.onkeyup = (e) => keys[e.code] = false;

function shiftGear(dir) {
    if (dir === 1 && currentGear < 5) currentGear++;
    if (dir === -1 && currentGear > -1) currentGear--;
    
    // Simple Rotation Animation
    gearStick.rotation.x = (currentGear === 0 ? -0.1 : (currentGear % 2 !== 0 ? -0.3 : 0.1));
    
    // UI
    const gearText = currentGear === 0 ? 'N' : (currentGear === -1 ? 'R' : currentGear);
    document.getElementById('gear-display').innerText = gearText;
    document.getElementById('status').innerText = `STATUS: GEAR ${gearText}`;
}

function showInstructor(text) {
    const el = document.getElementById('instructor');
    el.innerText = text;
    el.style.display = 'block';
    setTimeout(() => el.style.display = 'none', 4000);
}

function triggerRandomEvent() {
    if (isDead) return;
    const r = Math.random();
    eventStartTime = Date.now();
    reactionTime = null; // Reset
    
    if (r < 0.4) {
        eventActive = 'tyre_burst';
        showInstructor("⚠️ TYRE BURST! STEER LEFT/RIGHT TO STABILIZE!");
    } else if (r < 0.7) {
        eventActive = 'brake_fail';
        brakeFailed = true;
        showInstructor("⚠️ BRAKE FAILURE! SHIFT DOWN TO SLOW DOWN!");
    } else {
        eventActive = 'cow';
        spawnCow();
        showInstructor("⚠️ OBSTACLE FALLING! WATCH OUT!");
    }
    setTimeout(triggerRandomEvent, 25000);
}

function generateAIFeedback(success) {
    let report = "AI ANALYSIS:\n";
    
    // Reaction Time
    if (reactionTime) {
        report += `• Reaction Time: ${reactionTime.toFixed(2)}s\n`;
        if (reactionTime < 0.8) report += "  Rating: EXCELLENT (Reflexes of a Pro)\n";
        else if (reactionTime < 1.5) report += "  Rating: GOOD (Safe Driver)\n";
        else report += "  Rating: SLOW (Need to pay more attention)\n";
    } else {
        report += "• Reaction Time: N/A (No effective action taken)\n";
    }

    // Contextual Advice
    if (!success) {
        if (eventActive === 'tyre_burst') report += "• Crit: Failed to stabilize the vehicle. Keep steering inputs smooth.";
        if (eventActive === 'brake_fail') report += "• Crit: Did not downshift effectively. Use Engine Braking.";
        if (eventActive === 'cow') report += "• Crit: Hit an obstacle. Scan the road ahead.";
    } else {
        report += "• Outcome: PERFECT. You maintained control under pressure.";
    }
    
    return report;
}

// Helper to save run data
function saveRunData(result) {
    let records = JSON.parse(localStorage.getItem('drivingRecords')) || [];
    
    // Create new record
    const newRecord = {
        date: 'Run ' + (records.length + 1),
        distance: Math.round(distance),
        speed: Math.round(speed * 800), // Max speed approx 150
        incidents: result === 'win' ? 0 : 1,
        reactionTime: reactionTime ? parseFloat(reactionTime.toFixed(2)) : null,
        result: result
    };
    
    // Add to history
    records.push(newRecord);
    localStorage.setItem('drivingRecords', JSON.stringify(records));
}

function triggerGameOver() {
    isDead = true;
    const feedback = generateAIFeedback(false);
    
    saveRunData('loss');
    
    // Save to LocalStorage for the Analysis Page
    localStorage.setItem('gameResult', 'loss');
    localStorage.setItem('gameAnalysis', feedback);
    
    // Redirect
    setTimeout(() => {
        window.location.href = 'analysis.html';
    }, 1000); 
}

function triggerSuccess() {
    isDead = true;
    const feedback = generateAIFeedback(true);
    
    saveRunData('win');
    
    localStorage.setItem('gameResult', 'win');
    localStorage.setItem('gameAnalysis', feedback);
    
    setTimeout(() => {
        window.location.href = 'analysis.html';
    }, 1000);
}

setInterval(() => {
    if (eventActive && speed < 0.001 && !isDead) { 
        if (eventActive === 'brake_fail' || eventActive === 'tyre_burst') {
             triggerSuccess();
        }
    }
}, 1000);

function checkCollisions() {
    const playerX = camera.position.x;
    const playerZ = 0; 
    cars.forEach(c => {
        if (Math.abs(c.position.z - playerZ) < 3.5 && Math.abs(c.position.x - playerX) < 1.8) {
            triggerGameOver();
        }
    });

    cows.forEach(c => {
         if (Math.abs(c.position.z - playerZ) < 3 && Math.abs(c.position.x - playerX) < 1.8) {
             triggerGameOver();
         }
    });
    
    if (Math.abs(playerX) > 8) triggerGameOver();
}

function animate() {
    if (isDead) return;
    requestAnimationFrame(animate);

    checkCollisions();

    // Physics
    const targetSpeed = (currentGear > 0) ? GEAR_RATIOS[currentGear] : (currentGear === -1 ? -0.05 : 0);
    
    if (keys['ArrowUp'] && currentGear > 0) {
        if (speed < targetSpeed) speed += 0.00015;
    } else if (currentGear === 0) {
        speed *= 0.99;
    } else {
        if (speed > targetSpeed) speed *= 0.98;
    }
    
    if (keys['ArrowDown']) {
        if (!brakeFailed) speed *= 0.95; 
        else speed *= 0.998; 
    }

    if (keys['ArrowLeft']) steerAngle -= 0.02;
    if (keys['ArrowRight']) steerAngle += 0.02;
    steerAngle *= 0.9;
    
    if (eventActive === 'tyre_burst') {
        steerAngle += 0.015; 
        if (speed > 0.001) camera.rotation.z = (Math.random() - 0.5) * 0.02; 
        else camera.rotation.z = 0;
    } else {
        camera.rotation.z = 0;
    }

    // Steering Animation
    steeringWheel.rotation.z = -steerAngle * 10;
    
    camera.position.x += steerAngle * speed * 30;
    camera.position.x = Math.max(-9, Math.min(9, camera.position.x));
    
    const moveSpeed = speed * 100;
    distance += moveSpeed;

    trees.forEach(t => {
        t.position.z += moveSpeed;
        if(t.position.z > 200) t.position.z -= 600;
    });

    cars.forEach((c, idx) => {
        if (c.userData.isOncoming) c.position.z += (moveSpeed + c.userData.speed * 50); 
        else c.position.z += (moveSpeed - c.userData.speed * 50);
        if (c.position.z > 200 || c.position.z < -600) {
            scene.remove(c);
            cars.splice(idx, 1);
        }
    });

    // Simple Falling Cow Animation
    cows.forEach((c, idx) => {
        c.position.z += moveSpeed;
        if (c.userData.isFalling && c.position.y > 0) {
            c.position.y += c.userData.vy;
            c.userData.vy -= 0.02;
            if (c.position.y <= 0) {
                c.position.y = 0;
                c.userData.isFalling = false;
            }
        }
        if (c.position.z > 200) {
            scene.remove(c);
            cows.splice(idx, 1);
        }
    });

    // UI
    document.getElementById('speed').innerText = Math.abs(Math.round(speed * 800)) + " KM/H";
    document.getElementById('score').innerText = `Distance: ${Math.round(distance)}m`;
    
    renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});

init();