const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');

// UI Elements
const scoreElement = document.getElementById('score');
const levelElement = document.getElementById('level');
const messageOverlay = document.getElementById('message-overlay');
const messageTitle = document.getElementById('message-title');
const messageText = document.getElementById('message-text');
const restartBtn = document.getElementById('restart-btn');

// Game Constants
const GAME_WIDTH = 1920;
const GAME_HEIGHT = 1080;
const BUBBLE_RADIUS = 30;
const ROWS = 12;
const COLS = 16; // Even rows have COLS, odd rows have COLS-1
const ROW_HEIGHT = BUBBLE_RADIUS * Math.sqrt(3);
const COLORS = ['#FF3366', '#33CCFF', '#99FF33', '#FFCC00', '#9933FF', '#FF9933'];

// Game State
let grid = [];
let cannon = null;
let currentBubble = null;
let nextBubbleColor = '';
let flyingBubbles = [];
let poppingBubbles = [];
let fallingBubbles = [];
let score = 0;
let level = 1;
let gameState = 'playing'; // playing, gameover, win
let mouseX = GAME_WIDTH / 2;
let mouseY = GAME_HEIGHT / 2;
let particles = [];

// Setup Canvas
function resizeCanvas() {
    canvas.width = GAME_WIDTH;
    canvas.height = GAME_HEIGHT;
    // Calculate aspect ratio
    const windowRatio = window.innerWidth / window.innerHeight;
    const gameRatio = GAME_WIDTH / GAME_HEIGHT;

    if (windowRatio < gameRatio) {
        canvas.style.width = '100vw';
        canvas.style.height = `${100vw / gameRatio}px`;
    } else {
        canvas.style.width = `${100vh * gameRatio}px`;
        canvas.style.height = '100vh';
    }
}

window.addEventListener('resize', resizeCanvas);
resizeCanvas();

// Input Handling
canvas.addEventListener('mousemove', (e) => {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    mouseX = (e.clientX - rect.left) * scaleX;
    mouseY = (e.clientY - rect.top) * scaleY;
});

canvas.addEventListener('click', () => {
    if (gameState === 'playing' && currentBubble && flyingBubbles.length === 0) {
        shootBubble();
    }
});

restartBtn.addEventListener('click', initGame);

// Classes
class Bubble {
    constructor(x, y, color) {
        this.x = x;
        this.y = y;
        this.color = color;
        this.radius = BUBBLE_RADIUS;
        this.vx = 0;
        this.vy = 0;
        this.speed = 25;
        this.markedForDeletion = false;
        this.scale = 1;
        this.popping = false;
    }

    draw(ctx) {
        if (this.scale <= 0) return;

        ctx.save();
        ctx.translate(this.x, this.y);
        ctx.scale(this.scale, this.scale);

        // Base bubble
        ctx.beginPath();
        ctx.arc(0, 0, this.radius, 0, Math.PI * 2);
        ctx.fillStyle = this.color;
        ctx.fill();

        // Glossy effect
        ctx.beginPath();
        ctx.arc(-this.radius * 0.3, -this.radius * 0.3, this.radius * 0.4, 0, Math.PI * 2);
        const gradient = ctx.createRadialGradient(-this.radius * 0.3, -this.radius * 0.3, 0, -this.radius * 0.3, -this.radius * 0.3, this.radius * 0.4);
        gradient.addColorStop(0, 'rgba(255, 255, 255, 0.8)');
        gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = gradient;
        ctx.fill();

        // Border
        ctx.beginPath();
        ctx.arc(0, 0, this.radius, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.2)';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.restore();
    }

    update() {
        if (this.popping) {
            this.scale -= 0.1;
            if (this.scale <= 0) this.markedForDeletion = true;
            return;
        }

        this.x += this.vx;
        this.y += this.vy;

        // Wall bounce
        const gridOffsetX = (GAME_WIDTH - (COLS * BUBBLE_RADIUS * 2)) / 2;
        const leftWall = gridOffsetX + BUBBLE_RADIUS;
        const rightWall = GAME_WIDTH - gridOffsetX - BUBBLE_RADIUS;

        if (this.x <= leftWall || this.x >= rightWall) {
            this.vx *= -1;
            this.x = this.x <= leftWall ? leftWall : rightWall;
        }
    }
}

class Particle {
    constructor(x, y, color) {
        this.x = x;
        this.y = y;
        this.color = color;
        const angle = Math.random() * Math.PI * 2;
        const speed = Math.random() * 5 + 2;
        this.vx = Math.cos(angle) * speed;
        this.vy = Math.sin(angle) * speed;
        this.life = 1.0;
        this.decay = Math.random() * 0.05 + 0.02;
        this.size = Math.random() * 6 + 2;
    }

    update() {
        this.x += this.vx;
        this.y += this.vy;
        this.vy += 0.2; // gravity
        this.life -= this.decay;
    }

    draw(ctx) {
        ctx.save();
        ctx.globalAlpha = this.life;
        ctx.fillStyle = this.color;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }
}

// Game Functions
function getGridPosition(row, col) {
    const gridOffsetX = (GAME_WIDTH - (COLS * BUBBLE_RADIUS * 2)) / 2;
    let x = gridOffsetX + col * BUBBLE_RADIUS * 2 + BUBBLE_RADIUS;
    if (row % 2 !== 0) {
        x += BUBBLE_RADIUS;
    }
    const y = BUBBLE_RADIUS + row * ROW_HEIGHT + 50; // 50px top padding
    return { x, y };
}

function initGame() {
    grid = [];
    flyingBubbles = [];
    poppingBubbles = [];
    fallingBubbles = [];
    particles = [];
    score = 0;
    level = 1;
    gameState = 'playing';

    scoreElement.textContent = score;
    levelElement.textContent = level;
    messageOverlay.classList.add('hidden');

    // Initialize Grid
    const numRows = 5 + level;
    for (let r = 0; r < ROWS; r++) {
        grid[r] = [];
        const colsInRow = (r % 2 === 0) ? COLS : COLS - 1;
        for (let c = 0; c < colsInRow; c++) {
            if (r < numRows) {
                const pos = getGridPosition(r, c);
                const color = COLORS[Math.floor(Math.random() * COLORS.length)];
                grid[r][c] = new Bubble(pos.x, pos.y, color);
            } else {
                grid[r][c] = null;
            }
        }
    }

    cannon = { x: GAME_WIDTH / 2, y: GAME_HEIGHT - 60 };
    nextBubbleColor = COLORS[Math.floor(Math.random() * COLORS.length)];
    loadNextBubble();
}

function loadNextBubble() {
    currentBubble = new Bubble(cannon.x, cannon.y, nextBubbleColor);
    nextBubbleColor = COLORS[Math.floor(Math.random() * COLORS.length)];
}

function shootBubble() {
    const dx = mouseX - cannon.x;
    const dy = mouseY - cannon.y;
    const angle = Math.atan2(dy, dx);

    // Prevent shooting downwards
    if (angle > -0.1 && angle < Math.PI + 0.1) return;

    currentBubble.vx = Math.cos(angle) * currentBubble.speed;
    currentBubble.vy = Math.sin(angle) * currentBubble.speed;

    flyingBubbles.push(currentBubble);
    currentBubble = null;
}

function createParticles(x, y, color) {
    for (let i = 0; i < 10; i++) {
        particles.push(new Particle(x, y, color));
    }
}

function checkCollision(flying) {
    // Check top wall
    if (flying.y <= BUBBLE_RADIUS + 50) {
        snapToGrid(flying);
        return true;
    }

    // Check collision with grid bubbles
    for (let r = 0; r < ROWS; r++) {
        const colsInRow = (r % 2 === 0) ? COLS : COLS - 1;
        for (let c = 0; c < colsInRow; c++) {
            const b = grid[r][c];
            if (b) {
                const dx = flying.x - b.x;
                const dy = flying.y - b.y;
                const dist = Math.sqrt(dx * dx + dy * dy);
                if (dist < BUBBLE_RADIUS * 2 * 0.9) { // slightly forgiving
                    snapToGrid(flying);
                    return true;
                }
            }
        }
    }
    return false;
}

function getGridCoords(x, y) {
    const gridOffsetX = (GAME_WIDTH - (COLS * BUBBLE_RADIUS * 2)) / 2;
    let r = Math.round((y - 50 - BUBBLE_RADIUS) / ROW_HEIGHT);
    if (r < 0) r = 0;
    if (r >= ROWS) r = ROWS - 1;

    let c;
    if (r % 2 === 0) {
        c = Math.round((x - gridOffsetX - BUBBLE_RADIUS) / (BUBBLE_RADIUS * 2));
    } else {
        c = Math.round((x - gridOffsetX - BUBBLE_RADIUS * 2) / (BUBBLE_RADIUS * 2));
    }

    const maxCols = (r % 2 === 0) ? COLS - 1 : COLS - 2;
    if (c < 0) c = 0;
    if (c > maxCols) c = maxCols;

    return { r, c };
}

function snapToGrid(bubble) {
    // Find closest empty cell
    let closestDist = Infinity;
    let bestR = 0, bestC = 0;

    for (let r = 0; r < ROWS; r++) {
        const colsInRow = (r % 2 === 0) ? COLS : COLS - 1;
        for (let c = 0; c < colsInRow; c++) {
            if (!grid[r][c]) {
                const pos = getGridPosition(r, c);
                const dist = Math.hypot(bubble.x - pos.x, bubble.y - pos.y);
                if (dist < closestDist) {
                    closestDist = dist;
                    bestR = r;
                    bestC = c;
                }
            }
        }
    }

    const pos = getGridPosition(bestR, bestC);
    bubble.x = pos.x;
    bubble.y = pos.y;
    bubble.vx = 0;
    bubble.vy = 0;
    grid[bestR][bestC] = bubble;

    handleMatch(bestR, bestC);

    // Check Game Over
    if (bestR >= ROWS - 2) {
        gameOver(false);
    } else {
        loadNextBubble();
    }
}

function getNeighbors(r, c) {
    const neighbors = [];
    const dirsEven = [[-1, -1], [-1, 0], [0, -1], [0, 1], [1, -1], [1, 0]];
    const dirsOdd = [[-1, 0], [-1, 1], [0, -1], [0, 1], [1, 0], [1, 1]];

    const dirs = (r % 2 === 0) ? dirsEven : dirsOdd;

    for (const [dr, dc] of dirs) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr >= 0 && nr < ROWS) {
            const colsInRow = (nr % 2 === 0) ? COLS : COLS - 1;
            if (nc >= 0 && nc < colsInRow) {
                neighbors.push({r: nr, c: nc});
            }
        }
    }
    return neighbors;
}

function handleMatch(r, c) {
    const color = grid[r][c].color;
    const matchGroup = findMatches(r, c, color);

    if (matchGroup.length >= 3) {
        // Pop matching bubbles
        for (const pos of matchGroup) {
            const b = grid[pos.r][pos.c];
            b.popping = true;
            poppingBubbles.push(b);
            createParticles(b.x, b.y, b.color);
            grid[pos.r][pos.c] = null;
            score += 10;
        }
        scoreElement.textContent = score;

        // Drop disconnected bubbles
        dropDisconnected();

        // Check Win
        checkWin();
    }
}

function findMatches(startR, startC, targetColor) {
    const visited = new Set();
    const matches = [];
    const queue = [{r: startR, c: startC}];

    visited.add(`${startR},${startC}`);

    while(queue.length > 0) {
        const {r, c} = queue.shift();
        matches.push({r, c});

        const neighbors = getNeighbors(r, c);
        for (const n of neighbors) {
            if (grid[n.r][n.c] && grid[n.r][n.c].color === targetColor) {
                const key = `${n.r},${n.c}`;
                if (!visited.has(key)) {
                    visited.add(key);
                    queue.push(n);
                }
            }
        }
    }
    return matches;
}

function dropDisconnected() {
    const connected = new Set();
    const queue = [];

    // Add all top row bubbles to queue
    for (let c = 0; c < COLS; c++) {
        if (grid[0][c]) {
            queue.push({r: 0, c: c});
            connected.add(`0,${c}`);
        }
    }

    // BFS to find all connected
    while(queue.length > 0) {
        const {r, c} = queue.shift();
        const neighbors = getNeighbors(r, c);

        for (const n of neighbors) {
            if (grid[n.r][n.c]) {
                const key = `${n.r},${n.c}`;
                if (!connected.has(key)) {
                    connected.add(key);
                    queue.push(n);
                }
            }
        }
    }

    // Drop remaining
    for (let r = 0; r < ROWS; r++) {
        const colsInRow = (r % 2 === 0) ? COLS : COLS - 1;
        for (let c = 0; c < colsInRow; c++) {
            if (grid[r][c] && !connected.has(`${r},${c}`)) {
                const b = grid[r][c];
                b.vy = 5; // Start falling
                fallingBubbles.push(b);
                grid[r][c] = null;
                score += 20; // Bonus for dropped
            }
        }
    }
    scoreElement.textContent = score;
}

function checkWin() {
    let empty = true;
    for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
            if (grid[r][c]) {
                empty = false;
                break;
            }
        }
        if (!empty) break;
    }
    if (empty) {
        gameOver(true);
    }
}

function gameOver(win) {
    gameState = win ? 'win' : 'gameover';
    messageTitle.textContent = win ? 'Level Cleared!' : 'Game Over';
    messageTitle.style.color = win ? '#99FF33' : '#FF3366';
    messageText.textContent = `Final Score: ${score}`;
    messageOverlay.classList.remove('hidden');
}

// Render Loop
function draw() {
    ctx.clearRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    // Draw Aiming Line
    if (gameState === 'playing' && currentBubble && flyingBubbles.length === 0) {
        ctx.beginPath();
        ctx.moveTo(cannon.x, cannon.y);
        const dx = mouseX - cannon.x;
        const dy = mouseY - cannon.y;
        const angle = Math.atan2(dy, dx);

        // Draw dotted line
        ctx.setLineDash([10, 15]);
        const lineLen = 800;
        ctx.lineTo(cannon.x + Math.cos(angle) * lineLen, cannon.y + Math.sin(angle) * lineLen);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.setLineDash([]);
    }

    // Draw Grid Bubbles
    for (let r = 0; r < ROWS; r++) {
        const colsInRow = (r % 2 === 0) ? COLS : COLS - 1;
        for (let c = 0; c < colsInRow; c++) {
            if (grid[r][c]) {
                grid[r][c].draw(ctx);
            }
        }
    }

    // Draw Next Bubble Preview
    ctx.beginPath();
    ctx.arc(cannon.x - 80, cannon.y + 20, BUBBLE_RADIUS * 0.6, 0, Math.PI*2);
    ctx.fillStyle = nextBubbleColor;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Draw Current Bubble
    if (currentBubble && gameState === 'playing' && flyingBubbles.length === 0) {
        currentBubble.draw(ctx);
    }

    // Draw Flying Bubbles
    flyingBubbles.forEach(b => {
        b.update();
        b.draw(ctx);
        checkCollision(b);
    });
    flyingBubbles = flyingBubbles.filter(b => b.vx !== 0 || b.vy !== 0);

    // Draw Popping Bubbles
    poppingBubbles.forEach(b => {
        b.update();
        b.draw(ctx);
    });
    poppingBubbles = poppingBubbles.filter(b => !b.markedForDeletion);

    // Draw Falling Bubbles
    fallingBubbles.forEach(b => {
        b.vy += 0.5; // gravity
        b.update();
        b.draw(ctx);
    });
    fallingBubbles = fallingBubbles.filter(b => b.y < GAME_HEIGHT + 100);

    // Draw Particles
    particles.forEach(p => {
        p.update();
        p.draw(ctx);
    });
    particles = particles.filter(p => p.life > 0);

    // Draw Cannon Base
    ctx.save();
    ctx.translate(cannon.x, cannon.y);
    ctx.beginPath();
    ctx.arc(0, 0, 50, Math.PI, 0);
    ctx.fillStyle = '#2c3e50';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#00b7af';
    ctx.stroke();

    if (gameState === 'playing') {
        const dx = mouseX - cannon.x;
        const dy = mouseY - cannon.y;
        let angle = Math.atan2(dy, dx);
        if (angle > 0) angle = 0;
        ctx.rotate(angle + Math.PI/2);
        ctx.fillStyle = '#00b7af';
        ctx.fillRect(-15, -60, 30, 60);
    }
    ctx.restore();

    requestAnimationFrame(draw);
}

// Start
initGame();
draw();