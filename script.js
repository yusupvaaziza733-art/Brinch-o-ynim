// --- 1. Oddiy ovoz generatori (Web Audio API, tashqi faylsiz) ---
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
function playTone(freq, duration, type = 'sine', volume = 0.08) {
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
    gain.gain.setValueAtTime(volume, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + duration);
}

// --- 2. Sahna, Kamera, Renderer ---
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x040510, 0.018);

const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 200);
camera.position.set(0, 7.5, 13);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
document.body.appendChild(renderer.domElement);

// Yorug'lik
scene.add(new THREE.AmbientLight(0x88aaff, 0.7));
const dirLight = new THREE.DirectionalLight(0x00f3ff, 1.2);
dirLight.position.set(10, 20, 10);
scene.add(dirLight);

// Arena panjarasi va yulduzlar
const grid = new THREE.GridHelper(60, 30, 0x00f3ff, 0x1b2248);
grid.position.y = -1;
scene.add(grid);

const starGeo = new THREE.BufferGeometry();
const starCount = 700;
const starPos = new Float32Array(starCount * 3);
for (let i = 0; i < starCount * 3; i++) {
    starPos[i] = (Math.random() - 0.5) * 140;
}
starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0x99ccff, size: 0.45 }));
scene.add(stars);

// --- 3. O'yinchi (3D Kema) ---
const player = new THREE.Group();
const bodyMesh = new THREE.Mesh(
    new THREE.ConeGeometry(0.9, 2.4, 4),
    new THREE.MeshStandardMaterial({ color: 0x00f3ff, emissive: 0x005577, metalness: 0.6, roughness: 0.25 })
);
bodyMesh.rotation.x = -Math.PI / 2;
player.add(bodyMesh);

const wingMesh = new THREE.Mesh(
    new THREE.BoxGeometry(2.4, 0.2, 0.8),
    new THREE.MeshStandardMaterial({ color: 0x3b82f6, emissive: 0x112255 })
);
wingMesh.position.z = 0.4;
player.add(wingMesh);
scene.add(player);

// --- 4. Holat o'zgaruvchilari ---
const bullets = [];
const enemies = [];
const particles = [];
const keys = {};
const mouseNDC = new THREE.Vector2(0, 0);
const raycaster = new THREE.Raycaster();
const aimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const aimPoint = new THREE.Vector3(0, 0, -10);

let score = 0;
let kills = 0;
let hp = 100;
let bestScore = Number(localStorage.getItem('neon_shooter_best') || 0);
let isGameOver = false;
let isMouseDown = false;
let lastShotTime = 0;
let spawnTimer = 0;

const scoreEl = document.getElementById('score');
const bestEl = document.getElementById('best');
const hpTextEl = document.getElementById('hp-text');
const hpBarEl = document.getElementById('hp-bar');
const overlayEl = document.getElementById('overlay');
bestEl.textContent = bestScore;

// --- 5. Boshqaruv hodisalari ---
window.addEventListener('keydown', (e) => { keys[e.code] = true; });
window.addEventListener('keyup', (e) => { keys[e.code] = false; });

window.addEventListener('mousemove', (e) => {
    mouseNDC.x = (e.clientX / window.innerWidth) * 2 - 1;
    mouseNDC.y = -(e.clientY / window.innerHeight) * 2 + 1;
});

window.addEventListener('mousedown', (e) => {
    if (e.button === 0 && !isGameOver) isMouseDown = true;
});
window.addEventListener('mouseup', () => { isMouseDown = false; });

// --- 6. Otish, Dushman va Portlash ---
function shoot() {
    const now = performance.now();
    if (now - lastShotTime < 160) return;
    lastShotTime = now;

    const dir = new THREE.Vector3().subVectors(aimPoint, player.position);
    dir.y = 0;
    if (dir.lengthSq() < 0.001) dir.set(0, 0, -1);
    dir.normalize();

    const bullet = new THREE.Mesh(
        new THREE.SphereGeometry(0.24, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0x00ffea })
    );
    bullet.position.copy(player.position).addScaledVector(dir, 1.4);
    bullet.userData = { vel: dir.multiplyScalar(1.35), life: 90 };
    scene.add(bullet);
    bullets.push(bullet);
    playTone(760, 0.07, 'square', 0.04);
}

function spawnEnemy() {
    const radius = 0.85 + Math.random() * 0.45;
    const enemy = new THREE.Mesh(
        new THREE.OctahedronGeometry(radius, 0),
        new THREE.MeshStandardMaterial({ color: 0xff0055, emissive: 0x550022, roughness: 0.35 })
    );

    const angle = Math.random() * Math.PI * 2;
    const dist = 28;
    enemy.position.set(Math.cos(angle) * dist, 0, Math.sin(angle) * dist - 4);
    const speed = 0.11 + Math.min(0.18, kills * 0.004);
    enemy.userData = { speed, hp: 1 };
    scene.add(enemy);
    enemies.push(enemy);
}

function spawnExplosion(pos, color = 0xff0055, count = 14) {
    for (let i = 0; i < count; i++) {
        const p = new THREE.Mesh(
            new THREE.BoxGeometry(0.25, 0.25, 0.25),
            new THREE.MeshBasicMaterial({ color })
        );
        p.position.copy(pos);
        p.userData = {
            vel: new THREE.Vector3(
                (Math.random() - 0.5) * 0.65,
                Math.random() * 0.45,
                (Math.random() - 0.5) * 0.65
            ),
            life: 28 + Math.random() * 14
        };
        scene.add(p);
        particles.push(p);
    }
}

function updateHUD() {
    scoreEl.textContent = score;
    hpTextEl.textContent = Math.max(0, hp);
    hpBarEl.style.width = `${Math.max(0, hp)}%`;
    if (score > bestScore) {
        bestScore = score;
        bestEl.textContent = bestScore;
        localStorage.setItem('neon_shooter_best', bestScore);
    }
}

function gameOver() {
    isGameOver = true;
    isMouseDown = false;
    document.getElementById('final-score').textContent = score;
    document.getElementById('kills').textContent = kills;
    overlayEl.style.display = 'flex';
    playTone(150, 0.4, 'sawtooth', 0.1);
}

document.getElementById('restart-btn').addEventListener('click', () => {
    bullets.forEach(b => scene.remove(b));
    enemies.forEach(e => scene.remove(e));
    particles.forEach(p => scene.remove(p));
    bullets.length = 0;
    enemies.length = 0;
    particles.length = 0;

    player.position.set(0, 0, 0);
    score = 0;
    kills = 0;
    hp = 100;
    spawnTimer = 0;
    isGameOver = false;
    overlayEl.style.display = 'none';
    updateHUD();
});

// --- 7. Asosiy sikl ---
function animate() {
    requestAnimationFrame(animate);

    stars.rotation.y += 0.0006;

    if (!isGameOver) {
        const moveSpeed = 0.24;
        if (keys['KeyW'] || keys['ArrowUp']) player.position.z -= moveSpeed;
        if (keys['KeyS'] || keys['ArrowDown']) player.position.z += moveSpeed;
        if (keys['KeyA'] || keys['ArrowLeft']) player.position.x -= moveSpeed;
        if (keys['KeyD'] || keys['ArrowRight']) player.position.x += moveSpeed;

        player.position.x = THREE.MathUtils.clamp(player.position.x, -15, 15);
        player.position.z = THREE.MathUtils.clamp(player.position.z, -12, 9);

        raycaster.setFromCamera(mouseNDC, camera);
        if (raycaster.ray.intersectPlane(aimPlane, aimPoint)) {
            const angle = Math.atan2(player.position.x - aimPoint.x, player.position.z - aimPoint.z);
            player.rotation.y = angle;
        }

        if (isMouseDown || keys['Space']) shoot();

        spawnTimer++;
        const spawnRate = Math.max(22, 68 - kills * 1.2);
        if (spawnTimer >= spawnRate) {
            spawnEnemy();
            spawnTimer = 0;
        }
    }

    for (let i = bullets.length - 1; i >= 0; i--) {
        const b = bullets[i];
        b.position.add(b.userData.vel);
        b.userData.life--;
        if (b.userData.life <= 0) {
            scene.remove(b);
            bullets.splice(i, 1);
        }
    }

    for (let i = enemies.length - 1; i >= 0; i--) {
        const e = enemies[i];
        const toPlayer = new THREE.Vector3().subVectors(player.position, e.position);
        toPlayer.y = 0;
        toPlayer.normalize();
        e.position.addScaledVector(toPlayer, e.userData.speed);
        e.rotation.x += 0.04;
        e.rotation.y += 0.05;

        let destroyed = false;
        for (let j = bullets.length - 1; j >= 0; j--) {
            const b = bullets[j];
            if (b.position.distanceTo(e.position) < 1.35) {
                scene.remove(b);
                bullets.splice(j, 1);
                spawnExplosion(e.position, 0xff0055, 16);
                scene.remove(e);
                enemies.splice(i, 1);
                score += 25;
                kills++;
                updateHUD();
                playTone(220, 0.14, 'triangle', 0.08);
                destroyed = true;
                break;
            }
        }
        if (destroyed) continue;

        if (!isGameOver && e.position.distanceTo(player.position) < 1.65) {
            spawnExplosion(e.position, 0xffaa00, 18);
            scene.remove(e);
            enemies.splice(i, 1);
            hp -= 20;
            updateHUD();
            playTone(110, 0.25, 'sawtooth', 0.09);
            if (hp <= 0) gameOver();
        }
    }

    for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.position.add(p.userData.vel);
        p.userData.vel.multiplyScalar(0.95);
        p.userData.life--;
        p.scale.setScalar(Math.max(0.01, p.userData.life / 35));
        if (p.userData.life <= 0) {
            scene.remove(p);
            particles.splice(i, 1);
        }
    }

    camera.position.x += (player.position.x * 0.35 - camera.position.x) * 0.06;
    camera.lookAt(player.position.x * 0.2, 0, player.position.z * 0.2 - 3);

    renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});

animate();