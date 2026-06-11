// Snake 50 - Board Game Engine

// Game Constants
const TOTAL_TILES = 50;
const HAZARD_TILES = [8, 16, 24, 32, 40, 48];
const BOUNCE_BACK = true; // Enables bouncing back if overshooting 50

// Player State
const players = {
    1: {
        name: "Oyuncu 1",
        pos: 1,
        rolls: 0,
        swallows: 0,
        color: "var(--p1-color)",
        tokenEl: document.getElementById('p1-token-svg'),
        posEl: document.getElementById('p1-pos'),
        rollsEl: document.getElementById('p1-rolls'),
        swallowsEl: document.getElementById('p1-swallows'),
        cardEl: document.getElementById('p1-card')
    },
    2: {
        name: "Oyuncu 2",
        pos: 1,
        rolls: 0,
        swallows: 0,
        color: "var(--p2-color)",
        tokenEl: document.getElementById('p2-token-svg'),
        posEl: document.getElementById('p2-pos'),
        rollsEl: document.getElementById('p2-rolls'),
        swallowsEl: document.getElementById('p2-swallows'),
        cardEl: document.getElementById('p2-card')
    }
};

let activePlayer = 1;
let isGameLocked = false;
let isAudioMuted = false;
let tileCoordinates = []; // Will store {x, y} for 1 to 50

// Web Audio API Synthesizer
let audioCtx = null;

function getAudioContext() {
    if (!audioCtx) {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioCtx.state === 'suspended') {
        audioCtx.resume();
    }
    return audioCtx;
}

const soundEffects = {
    playRoll() {
        if (isAudioMuted) return;
        try {
            const ctx = getAudioContext();
            const now = ctx.currentTime;
            
            // Generate low frequency rumble noise for dice rolling
            const bufferSize = ctx.sampleRate * 0.4;
            const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
            const data = buffer.getChannelData(0);
            for (let i = 0; i < bufferSize; i++) {
                data[i] = Math.random() * 2 - 1;
            }
            
            const noise = ctx.createBufferSource();
            noise.buffer = buffer;
            
            const filter = ctx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.setValueAtTime(300, now);
            filter.frequency.exponentialRampToValueAtTime(80, now + 0.4);
            
            const gain = ctx.createGain();
            gain.gain.setValueAtTime(0.2, now);
            gain.gain.linearRampToValueAtTime(0.01, now + 0.4);
            
            noise.connect(filter);
            filter.connect(gain);
            gain.connect(ctx.destination);
            
            noise.start(now);
        } catch (e) {
            console.error("Audio error", e);
        }
    },
    
    playMove() {
        if (isAudioMuted) return;
        try {
            const ctx = getAudioContext();
            const now = ctx.currentTime;
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            
            osc.type = 'sine';
            osc.frequency.setValueAtTime(280, now);
            osc.frequency.exponentialRampToValueAtTime(600, now + 0.12);
            
            gain.gain.setValueAtTime(0.15, now);
            gain.gain.exponentialRampToValueAtTime(0.01, now + 0.12);
            
            osc.connect(gain);
            gain.connect(ctx.destination);
            
            osc.start(now);
            osc.stop(now + 0.13);
        } catch (e) {
            console.error("Audio error", e);
        }
    },
    
    playSwallow() {
        if (isAudioMuted) return;
        try {
            const ctx = getAudioContext();
            const now = ctx.currentTime;
            
            // Dramatic descending slide sound
            const osc = ctx.createOscillator();
            const osc2 = ctx.createOscillator();
            const gain = ctx.createGain();
            
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(400, now);
            osc.frequency.exponentialRampToValueAtTime(90, now + 0.8);
            
            osc2.type = 'triangle';
            osc2.frequency.setValueAtTime(405, now);
            osc2.frequency.exponentialRampToValueAtTime(92, now + 0.8);
            
            const filter = ctx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.setValueAtTime(600, now);
            filter.frequency.exponentialRampToValueAtTime(150, now + 0.8);
            
            gain.gain.setValueAtTime(0.2, now);
            gain.gain.linearRampToValueAtTime(0.01, now + 0.8);
            
            osc.connect(filter);
            osc2.connect(filter);
            filter.connect(gain);
            gain.connect(ctx.destination);
            
            osc.start(now);
            osc2.start(now);
            osc.stop(now + 0.85);
            osc2.stop(now + 0.85);
        } catch (e) {
            console.error("Audio error", e);
        }
    },
    
    playWin() {
        if (isAudioMuted) return;
        try {
            const ctx = getAudioContext();
            const now = ctx.currentTime;
            
            // Play a happy major scale arpeggio
            const notes = [261.63, 329.63, 392.00, 523.25, 659.25, 783.99, 1046.50]; // C4, E4, G4, C5, E5, G5, C6
            notes.forEach((freq, idx) => {
                const noteTime = now + (idx * 0.15);
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                
                osc.type = 'triangle';
                osc.frequency.setValueAtTime(freq, noteTime);
                
                gain.gain.setValueAtTime(0.12, noteTime);
                gain.gain.exponentialRampToValueAtTime(0.01, noteTime + 0.4);
                
                osc.connect(gain);
                gain.connect(ctx.destination);
                
                osc.start(noteTime);
                osc.stop(noteTime + 0.45);
            });
        } catch (e) {
            console.error("Audio error", e);
        }
    }
};

// SVG Path and Board Geometry Setup
function initializeBoard() {
    const pathEl = document.getElementById('snake-path');
    const pathData = pathEl.getAttribute('d');
    
    // Copy the path data to the body render layers
    document.getElementById('snake-body').setAttribute('d', pathData);
    document.getElementById('snake-body-border').setAttribute('d', pathData);
    document.getElementById('snake-body-shadow').setAttribute('d', pathData);
    
    const pathLength = pathEl.getTotalLength();
    
    // Sample points along the snake path to get coordinates for each section
    tileCoordinates = [];
    for (let i = 0; i < TOTAL_TILES; i++) {
        // Distribute tiles evenly from 0% of path to 100%
        const distance = (i / (TOTAL_TILES - 1)) * pathLength;
        const pt = pathEl.getPointAtLength(distance);
        tileCoordinates.push({ x: pt.x, y: pt.y });
    }
    
    renderTiles();
    renderHazardIndicators();
    updateTokenPositions();
}

function renderTiles() {
    const tilesGroup = document.getElementById('tiles-group');
    tilesGroup.innerHTML = '';
    
    tileCoordinates.forEach((coord, index) => {
        const tileNum = index + 1;
        const isHazard = HAZARD_TILES.includes(tileNum);
        
        let tileClass = 'tile-group';
        if (tileNum === 1) tileClass += ' tile-start';
        else if (tileNum === TOTAL_TILES) tileClass += ' tile-end';
        else if (isHazard) tileClass += ' tile-hazard';
        
        // Circular Tile Node
        const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
        group.setAttribute('class', tileClass);
        group.setAttribute('id', `tile-g-${tileNum}`);
        
        const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
        circle.setAttribute('class', 'tile-circle');
        circle.setAttribute('cx', coord.x);
        circle.setAttribute('cy', coord.y);
        circle.setAttribute('r', tileNum === 1 || tileNum === TOTAL_TILES ? '26' : '20');
        
        // Numbers inside the tiles
        const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
        text.setAttribute('class', 'tile-text');
        text.setAttribute('x', coord.x);
        text.setAttribute('y', coord.y);
        
        if (tileNum === 1) {
            text.textContent = 'BAŞLA';
        } else if (tileNum === TOTAL_TILES) {
            text.textContent = 'BİTİŞ';
        } else {
            text.textContent = tileNum;
        }
        
        // Append elements
        group.appendChild(circle);
        group.appendChild(text);
        
        // Add click listener on tile for fun info log
        group.addEventListener('click', () => {
            if (isHazard) {
                logMessage(`ℹ️ Bölüm ${tileNum} bir yılan tuzağıdır! Buraya basarsan en başa (Bölüm 1) dönersin.`, 'system-msg');
            } else {
                logMessage(`ℹ️ Bölüm ${tileNum}. Güvenli alan.`, 'system-msg');
            }
        });
        
        tilesGroup.appendChild(group);
    });
}

// Draw indicators connecting hazard tiles back to tile 1 (the start)
function renderHazardIndicators() {
    const linesGroup = document.getElementById('hazard-lines');
    linesGroup.innerHTML = '';
    
    const startPt = tileCoordinates[0]; // Tile 1 coordinates
    
    HAZARD_TILES.forEach(tileNum => {
        const hazardPt = tileCoordinates[tileNum - 1];
        
        // Create an organic curved bezier line from hazard back to start
        // Control point curves slightly upwards
        const midX = (hazardPt.x + startPt.x) / 2;
        const midY = (hazardPt.y + startPt.y) / 2 - 120; // curve offset
        
        const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
        path.setAttribute('class', 'hazard-line');
        path.setAttribute('d', `M ${hazardPt.x},${hazardPt.y} Q ${midX},${midY} ${startPt.x},${startPt.y}`);
        
        // Arrow head near the tail
        const arrow = document.createElementNS("http://www.w3.org/2000/svg", "path");
        arrow.setAttribute('class', 'hazard-arrow');
        
        // Calculate tangent near start point for arrow rotation
        const ptNearStart = getBezierPoint(0.9, hazardPt, {x: midX, y: midY}, startPt);
        const angle = Math.atan2(startPt.y - ptNearStart.y, startPt.x - ptNearStart.x) * 180 / Math.PI;
        
        arrow.setAttribute('d', `M 0,0 L -10,-5 L -7,0 L -10,5 Z`);
        arrow.setAttribute('transform', `translate(${startPt.x}, ${startPt.y}) rotate(${angle}) scale(1.5)`);
        
        linesGroup.appendChild(path);
        linesGroup.appendChild(arrow);
    });
}

// Math helper for Bezier points
function getBezierPoint(t, p0, p1, p2) {
    const x = (1 - t) * (1 - t) * p0.x + 2 * (1 - t) * t * p1.x + t * t * p2.x;
    const y = (1 - t) * (1 - t) * p0.y + 2 * (1 - t) * t * p1.y + t * t * p2.y;
    return { x, y };
}

// Update Token positions using scale-independent SVG coordinate values
function updateTokenPositions() {
    Object.keys(players).forEach(pId => {
        const player = players[pId];
        const coord = tileCoordinates[player.pos - 1];
        
        if (coord) {
            // Apply coordinates, offsetting slightly if players are on the same tile so they don't overlap completely
            let offsetX = 0;
            let offsetY = 0;
            
            if (players[1].pos === players[2].pos) {
                // Offset P1 to the left, P2 to the right
                offsetX = pId == 1 ? -9 : 9;
                offsetY = pId == 1 ? -7 : 7;
            }
            
            const circleEl = document.getElementById(`p${pId}-token-circle`);
            const textEl = document.getElementById(`p${pId}-token-text`);
            
            circleEl.setAttribute('cx', coord.x + offsetX);
            circleEl.setAttribute('cy', coord.y + offsetY);
            textEl.setAttribute('x', coord.x + offsetX);
            textEl.setAttribute('y', coord.y + offsetY);
            
            player.posEl.textContent = player.pos;
        }
    });
    
    updateTileHighlights();
}

// Highlight the tiles currently occupied by players
function updateTileHighlights() {
    // Clear previous occupied states
    for (let i = 1; i <= TOTAL_TILES; i++) {
        const tileG = document.getElementById(`tile-g-${i}`);
        if (tileG) {
            tileG.classList.remove('p1-occupied', 'p2-occupied', 'both-occupied');
        }
    }
    
    const p1 = players[1].pos;
    const p2 = players[2].pos;
    
    if (p1 === p2) {
        const tileG = document.getElementById(`tile-g-${p1}`);
        if (tileG) tileG.classList.add('both-occupied');
    } else {
        const tileG1 = document.getElementById(`tile-g-${p1}`);
        const tileG2 = document.getElementById(`tile-g-${p2}`);
        if (tileG1) tileG1.classList.add('p1-occupied');
        if (tileG2) tileG2.classList.add('p2-occupied');
    }
}

// Log Messages to UI
function logMessage(text, className = '') {
    const logsContainer = document.getElementById('logs-container');
    const logEntry = document.createElement('div');
    logEntry.className = `log-entry ${className}`;
    logEntry.textContent = text;
    
    logsContainer.appendChild(logEntry);
    logsContainer.scrollTop = logsContainer.scrollHeight;
}

// Turn Controller
function switchTurn() {
    activePlayer = activePlayer === 1 ? 2 : 1;
    
    const p1Card = document.getElementById('p1-card');
    const p2Card = document.getElementById('p2-card');
    const activeName = document.getElementById('active-player-name');
    const activeColor = document.getElementById('active-player-color');
    
    if (activePlayer === 1) {
        p1Card.classList.add('active');
        p2Card.classList.remove('active');
        activeName.textContent = players[1].name.toUpperCase();
        activeColor.className = "turn-avatar p1-active";
    } else {
        p2Card.classList.add('active');
        p1Card.classList.remove('active');
        activeName.textContent = players[2].name.toUpperCase();
        activeColor.className = "turn-avatar p2-active";
    }
    
    document.getElementById('roll-button').disabled = false;
    document.getElementById('roll-result-text').textContent = `${players[activePlayer].name} için zar atma sırası.`;
}

// Dice 3D Rotations mapping
const diceRotations = {
    1: 'rotateX(0deg) rotateY(0deg)',
    2: 'rotateX(0deg) rotateY(-90deg)',
    3: 'rotateX(-90deg) rotateY(0deg)',
    4: 'rotateX(90deg) rotateY(0deg)',
    5: 'rotateX(0deg) rotateY(90deg)',
    6: 'rotateX(180deg) rotateY(0deg)'
};

// Roll Dice logic
function rollDice() {
    if (isGameLocked) return;
    
    // Lock actions during roll & movement
    isGameLocked = true;
    document.getElementById('roll-button').disabled = true;
    
    const cube = document.getElementById('dice-cube');
    const rollResultText = document.getElementById('roll-result-text');
    
    // Trigger audio
    soundEffects.playRoll();
    
    // Random target dice number (1-6)
    const rolledValue = Math.floor(Math.random() * 6) + 1;
    
    // Start spin animation by adding CSS transition styling
    cube.style.animation = 'rolling 1s cubic-bezier(0.1, 0.8, 0.3, 1)';
    
    setTimeout(() => {
        // Stop animation, apply exact face rotation
        cube.style.animation = 'none';
        cube.style.transform = `translateZ(calc(-1 * var(--cube-half, 40px))) ${diceRotations[rolledValue]}`;
        
        // Log roll results
        const player = players[activePlayer];
        player.rolls++;
        player.rollsEl.textContent = player.rolls;
        
        rollResultText.innerHTML = `🎲 <strong style="color: ${player.color}">${player.name}</strong> <strong>${rolledValue}</strong> attı!`;
        logMessage(`🎲 ${player.name} ${rolledValue} attı.`, activePlayer === 1 ? 'p1-msg' : 'p2-msg');
        
        // Start player movement steps
        movePlayer(activePlayer, rolledValue);
        
    }, 1000);
}

// Step-by-Step Player Movement
function movePlayer(playerId, steps) {
    const player = players[playerId];
    let stepCount = 0;
    
    // Keep tracks of path indices
    let currentPos = player.pos;
    
    // Determine path steps. Breaks early if player reaches the finish (Tile 50)
    const pathSteps = [];
    let tempPos = currentPos;
    
    for (let s = 1; s <= steps; s++) {
        if (tempPos < TOTAL_TILES) {
            tempPos++;
            pathSteps.push(tempPos);
            if (tempPos === TOTAL_TILES) {
                break; // Reached finish, stop adding steps
            }
        }
    }
    
    // Add visual token bounce scale class
    player.tokenEl.classList.add('moving');
    
    function makeNextStep() {
        if (stepCount < pathSteps.length) {
            player.pos = pathSteps[stepCount];
            updateTokenPositions();
            
            // Audio blip
            soundEffects.playMove();
            
            stepCount++;
            setTimeout(makeNextStep, 350); // Speed of hopping from tile to tile
        } else {
            // Reached final position, check rules
            player.tokenEl.classList.remove('moving');
            handleMovementFinish(playerId);
        }
    }
    
    setTimeout(makeNextStep, 300);
}

// Post-move calculations (Win or Hazard)
function handleMovementFinish(playerId) {
    const player = players[playerId];
    const finalPos = player.pos;
    
    // 1. Check Win
    if (finalPos === TOTAL_TILES) {
        triggerVictory(playerId);
        return;
    }
    
    // 2. Check Hazard (Multiples of 8)
    if (HAZARD_TILES.includes(finalPos)) {
        setTimeout(() => {
            soundEffects.playSwallow();
            
            logMessage(`🐍 OYUNBOZAN YILAN! ${player.name} ${finalPos}. bölüme takıldı ve en başa geri yutuldu! 😭`, 'hazard-msg');
            
            player.swallows++;
            player.swallowsEl.textContent = player.swallows;
            
            // Animate flying back to start (Tile 1)
            player.tokenEl.classList.add('moving');
            player.pos = 1;
            
            setTimeout(() => {
                updateTokenPositions();
                player.tokenEl.classList.remove('moving');
                
                // Complete turn
                isGameLocked = false;
                switchTurn();
            }, 600); // Backwards glide animation delay
            
        }, 500);
    } else {
        // Safe tile
        isGameLocked = false;
        switchTurn();
    }
}

// Victory screen trigger
let confettiInterval = null;
function triggerVictory(playerId) {
    const winner = players[playerId];
    soundEffects.playWin();
    
    logMessage(`🏆 TEBRİKLER! ${winner.name} 50. bölüme ulaşarak oyunu KAZANDI! 🏆`, 'win-msg');
    
    // Set victory details in modal
    document.getElementById('winner-title').style.color = winner.color;
    document.getElementById('winner-details').textContent = `${winner.name} inanılmaz bir başarı göstererek zirveye ulaştı!`;
    document.getElementById('winner-rolls').textContent = winner.rolls;
    document.getElementById('winner-swallows').textContent = winner.swallows;
    
    // Activate modal
    const modal = document.getElementById('victory-modal');
    modal.classList.add('active');
    
    // Start confetti
    startConfetti();
}

// Confetti System
function startConfetti() {
    const canvas = document.getElementById('confetti-canvas');
    const ctx = canvas.getContext('2d');
    
    // Set size
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    
    const colors = ['#a55eea', '#fa8231', '#05c46b', '#0be881', '#ff7675', '#4bc0c8', '#fdcb6e'];
    const particles = [];
    
    for (let i = 0; i < 150; i++) {
        particles.push({
            x: Math.random() * canvas.width,
            y: Math.random() * canvas.height - canvas.height,
            r: Math.random() * 6 + 4,
            d: Math.random() * canvas.height,
            color: colors[Math.floor(Math.random() * colors.length)],
            tilt: Math.random() * 10 - 5,
            tiltAngleIncremental: Math.random() * 0.07 + 0.02,
            tiltAngle: 0
        });
    }
    
    function draw() {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        
        particles.forEach((p, idx) => {
            p.tiltAngle += p.tiltAngleIncremental;
            p.y += (Math.cos(p.d) + 3 + p.r / 2) / 2;
            p.x += Math.sin(p.tiltAngle);
            p.tilt = Math.sin(p.tiltAngle - idx / 3) * 15;
            
            ctx.beginPath();
            ctx.lineWidth = p.r;
            ctx.strokeStyle = p.color;
            ctx.moveTo(p.x + p.tilt + p.r / 2, p.y);
            ctx.lineTo(p.x + p.tilt, p.y + p.tilt + p.r / 2);
            ctx.stroke();
            
            // Loop confetti back to top
            if (p.y > canvas.height) {
                particles[idx] = {
                    x: Math.random() * canvas.width,
                    y: -20,
                    r: p.r,
                    d: p.d,
                    color: p.color,
                    tilt: p.tilt,
                    tiltAngleIncremental: p.tiltAngleIncremental,
                    tiltAngle: p.tiltAngle
                };
            }
        });
    }
    
    function updateAnimation() {
        draw();
        confettiInterval = requestAnimationFrame(updateAnimation);
    }
    
    updateAnimation();
    
    // Resize handler for canvas
    window.addEventListener('resize', resizeConfettiCanvas);
}

function resizeConfettiCanvas() {
    const canvas = document.getElementById('confetti-canvas');
    if (canvas) {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
    }
}

function stopConfetti() {
    if (confettiInterval) {
        cancelAnimationFrame(confettiInterval);
    }
    window.removeEventListener('resize', resizeConfettiCanvas);
    const canvas = document.getElementById('confetti-canvas');
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
}

// Reset and Start Game
function restartGame() {
    stopConfetti();
    document.getElementById('victory-modal').classList.remove('active');
    
    // Reset players coordinates
    players[1].pos = 1;
    players[1].rolls = 0;
    players[1].swallows = 0;
    
    players[2].pos = 1;
    players[2].rolls = 0;
    players[2].swallows = 0;
    
    // Reset GUI states
    Object.keys(players).forEach(pId => {
        const player = players[pId];
        player.posEl.textContent = '1';
        player.rollsEl.textContent = '0';
        player.swallowsEl.textContent = '0';
    });
    
    activePlayer = 2; // Will swap back to 1 on switchTurn
    isGameLocked = false;
    
    const logsContainer = document.getElementById('logs-container');
    logsContainer.innerHTML = '<div class="log-entry system-msg">Yeni Oyun Başladı! Zar atarak ilerleyin.</div>';
    
    updateTokenPositions();
    switchTurn();
    
    // Reset Dice face
    const cube = document.getElementById('dice-cube');
    cube.style.transform = `translateZ(calc(-1 * var(--cube-half, 40px))) ${diceRotations[1]}`;
}

// Event Listeners setup
function setupEventListeners() {
    // Dice Click or roll button click
    document.getElementById('roll-button').addEventListener('click', rollDice);
    document.getElementById('dice-cube').addEventListener('click', () => {
        if (!isGameLocked) {
            rollDice();
        }
    });
    
    // Restart buttons
    document.getElementById('restart-button').addEventListener('click', restartGame);
    document.getElementById('play-again-button').addEventListener('click', restartGame);
    
    // Sound settings
    const muteBtn = document.getElementById('mute-button');
    muteBtn.addEventListener('click', () => {
        isAudioMuted = !isAudioMuted;
        if (isAudioMuted) {
            muteBtn.innerHTML = '<span class="icon">🔇</span> Ses Kapalı';
            muteBtn.classList.add('muted');
        } else {
            muteBtn.innerHTML = '<span class="icon">🔊</span> Ses Açık';
            muteBtn.classList.remove('muted');
            // Try to initialize audio context
            getAudioContext();
        }
    });
    
    // Re-adjust player token positions on screen resize
    window.addEventListener('resize', updateTokenPositions);
}

// Initialize on page load
window.addEventListener('DOMContentLoaded', () => {
    initializeBoard();
    setupEventListeners();
    
    // Wait briefly and update positions once layout is settled
    setTimeout(updateTokenPositions, 150);
});
