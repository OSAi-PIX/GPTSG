/* Final Gauntlet — single-file game logic
   Drop index.html, style.css, game.js in a repo and open index.html.
   Controls:
     - Arrow keys: move
     - Shift: run (if Allow Run checked)
     - Space: QTE / tug fast-tap
     - L / R: choose tile
     - Enter or Start button: begin
*/

(() => {
  // ---- Config / state ----
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  const statusEl = document.getElementById('status');
  const startBtn = document.getElementById('start-btn');
  const restartBtn = document.getElementById('restart-btn');
  const toggleBlood = document.getElementById('toggle-blood');
  const toggleSound = document.getElementById('toggle-sound');
  const toggleRun = document.getElementById('toggle-run');
  const toggleAuto = document.getElementById('toggle-autoplay');

  let soundOn=true, bloodOn=true, runAllowed=true, autoPlay=false;

  toggleSound.onchange = () => soundOn = toggleSound.checked;
  toggleBlood.onchange = () => bloodOn = toggleBlood.checked;
  toggleRun.onchange = () => runAllowed = toggleRun.checked;
  toggleAuto.onchange = () => autoPlay = toggleAuto.checked;

  startBtn.onclick = () => {
    if(state.phase === 'idle' || state.phase === 'end') startGame();
  };
  restartBtn.onclick = ()=> location.reload();

  const width = canvas.width, height = canvas.height;

  // simple audio helper
  function beep(freq=440,dur=0.08,vol=0.07){
    if(!soundOn) return;
    try{
      const ac = beep.ac || (beep.ac = new (window.AudioContext||window.webkitAudioContext)());
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = 'sine';
      o.frequency.value = freq;
      g.gain.value = vol;
      o.connect(g); g.connect(ac.destination);
      o.start();
      o.stop(ac.currentTime + dur);
    }catch(e){}
  }

  // ---- Game state ----
  const state = {
    phase: 'idle', // idle -> mini1 -> mini2 -> mini3 -> end
    round: 1,
    players: [], // includes player + bots
    message: 'Press Start or Enter to begin',
    timer:0,
    miniState: null,
  };

  // Player template
  function createPlayer(isHuman,name,color){
    return {
      id: Math.random().toString(36).slice(2,9),
      name: name||'Player',
      x: 120,
      y: height - 90,
      vx: 0,
      vy: 0,
      speed: 1.4,
      runSpeed: 2.6,
      size: 22,
      alive: true,
      isHuman: !!isHuman,
      color: color||'#9ee6b7',
      blood: 0,
    };
  }

  // input
  const keys = {};
  window.addEventListener('keydown', (e)=> { keys[e.key.toLowerCase()] = true; if(e.key==='Enter'){ if(state.phase==='idle' || state.phase==='end') startGame(); }});
  window.addEventListener('keyup', (e)=> { keys[e.key.toLowerCase()] = false; });

  // initialize players: 1 human + 5 bots
  function resetPlayers(){
    state.players = [];
    state.players.push(createPlayer(true,'You','#f7d07a'));
    const botColors = ['#9ee6b7','#9ad5ff','#ff9ab5','#d5a9ff','#a6f0ff'];
    for(let i=0;i<5;i++){
      const p = createPlayer(false,'Bot'+(i+1),botColors[i%botColors.length]);
      p.x = 140 + i*110;
      state.players.push(p);
    }
  }

  // ---- Mini-game 1: Statue Sprint (Red/Green-like) ----
  function startMini1(){
    state.phase = 'mini1';
    state.miniState = {
      timer: 0,
      green: true,
      interval: 180 + Math.floor(Math.random()*120), // frames
      finishLine: width - 120,
    };
    // reset positions
    let baseX = 80;
    state.players.forEach((p,idx)=>{
      p.x = baseX + idx*90;
      p.y = height - 110;
      p.alive = true;
      p.blood = 0;
    });
    state.message = 'Mini 1: Statue Sprint — reach the finish without moving during STOP';
    beep(660,0.08);
  }

  function updateMini1(){
    const ms = state.miniState;
    ms.timer++;
    // flip green/red occasionally
    if(ms.timer % ms.interval === 0){
      ms.green = !ms.green;
      ms.interval = 120 + Math.floor(Math.random()*140);
      ms.timer = 0;
      if(ms.green) beep(900,0.12);
      else beep(200,0.12);
    }
    // update players: bots take steps only on green; humans controlled by arrow keys
    state.players.forEach(p=>{
      if(!p.alive) return;
      if(p.isHuman){
        // movement on green allowed; on red moving causes elimination
        let moving = false;
        let s = p.speed;
        if(runAllowed && keys['shift']) s = p.runSpeed;
        if(keys['arrowright']) { p.x += s; moving = true; }
        if(keys['arrowleft']) { p.x -= s; moving = true; }
        // clamp
        p.x = Math.max(60, Math.min(ms.finishLine, p.x));
        if(!ms.green && moving){
          // eliminated
          eliminatePlayer(p,'moved on STOP');
        }
      } else {
        // simple AI: moves forward slowly when green, stops on red
        if(ms.green){
          // dissolve some bots quicker when further behind
          const dist = ms.finishLine - p.x;
          const step = 0.4 + Math.random()*1.6;
          p.x += Math.min(step, dist);
        } else {
          // 2% chance of bot slip and move during red -> eliminated
          if(Math.random() < 0.02){
            eliminatePlayer(p,'failed to freeze');
          }
        }
      }
    });

    // check winners (reach finish)
    const survivors = state.players.filter(p=>p.alive);
    survivors.forEach(p=>{
      if(p.x >= ms.finishLine - 1){
        p.reached = true;
      }
    });
    // if human reached, win mini early
    if(state.players[0].reached){
      state.message = 'You reached the line! Proceeding...';
      beep(1100,0.12);
      setTimeout(()=> startMini2(), 800);
    } else {
      // if all bots eliminated and human alive -> proceed
      const humanAlive = state.players[0].alive;
      const botAlive = state.players.slice(1).some(b=>b.alive);
      if(!botAlive || !humanAlive){
        // if human dead -> end
        if(!humanAlive){
          state.message = 'You were eliminated in Mini 1.';
          beep(90,0.18);
          setTimeout(()=> endGame(false), 900);
        } else {
          state.message = 'All opponents gone — you survive!';
          setTimeout(()=> startMini2(), 900);
        }
      }
    }
  }

  // ---- Mini-game 2: Rope Push (tug-of-war QTE) ----
  function startMini2(){
    state.phase = 'mini2';
    state.miniState = {
      timer: 0,
      duration: 600,
      playerPower: 0,
      enemyPower: 0,
      target: 150 + Math.floor(Math.random()*220),
      prompt: 'Tap Space rapidly to pull!',
      finished: false,
    };
    // alive check: only participants still alive remain
    state.message = 'Mini 2: Rope Push — quick taps to pull the rope!';
    beep(700,0.14);
  }

  // count space taps per second; maintain small decay
  let lastSpace = 0;
  window.addEventListener('keydown', (e)=> {
    if(e.code === 'Space'){
      const now = performance.now();
      if(now - lastSpace < 30) return; // avoid auto-repeat spam
      lastSpace = now;
      const ms = state.miniState;
      if(state.phase === 'mini2' && ms && !ms.finished){
        // human adds power
        ms.playerPower += 8 + Math.random()*6;
      }
      // if in other states, space may be used for prompts
    }
  });

  function updateMini2(){
    const ms = state.miniState;
    ms.timer++;
    // bots produce steady power if alive
    const activeOpponents = state.players.slice(1).filter(p=>p.alive).length;
    const enemyBase = 4 + activeOpponents*3;
    // increase enemy power slowly
    ms.enemyPower += enemyBase + Math.random()*2;
    // player decays a bit
    ms.playerPower = Math.max(0, ms.playerPower - 0.6);
    // bots may have bursts
    if(Math.random()<0.02) ms.enemyPower += 12;

    // compare and move a visual tug marker
    // if playerPower outperforms enemyPower, "pull" increases
    if(ms.playerPower > ms.enemyPower){
      ms.target -= Math.min(6, (ms.playerPower - ms.enemyPower)/6);
    } else {
      ms.target += Math.min(6, (ms.enemyPower - ms.playerPower)/6);
    }

    // finish conditions
    if(ms.target <= 0){
      ms.finished = true;
      state.message = 'You pulled the rope! Proceeding...';
      beep(1100,0.14);
      setTimeout(()=> startMini3(), 900);
    } else if(ms.target >= 700){
      ms.finished = true;
      // if human still alive but lost — risk elimination
      const human = state.players[0];
      eliminatePlayer(human,'lost the rope pull');
    }
    // safety: time out
    if(ms.timer > ms.duration && !ms.finished){
      // decide winner by comparing final powers
      ms.finished = true;
      if(ms.playerPower > ms.enemyPower){
        state.message = 'You scraped a win by power!';
        setTimeout(()=> startMini3(), 900);
      } else {
        eliminatePlayer(state.players[0], 'failed the pull-out');
      }
    }
  }

  // ---- Mini-game 3: Tile Jump (glass tile-like) ----
  function startMini3(){
    state.phase = 'mini3';
    // tile sequence: safe = true/false, length 12
    const seq = [];
    for(let i=0;i<12;i++){
      // create a pattern with about 50% safe per tile
      seq.push(Math.random() < 0.55);
    }
    state.miniState = {
      seq,
      posIndex: 0,
      timer:0,
      prompt: 'Choose L or R for the next tile. Choose quickly!',
      humanTurn: true,
      fallen: false,
    };
    // position player at start
    const p = state.players[0];
    p.x = 120;
    p.y = height - 140;
    p.alive = p.alive !== false;
    state.message = 'Mini 3: Tile Jump — choose left or right across the tiles';
    beep(880,0.12);
  }

  function updateMini3(){
    const ms = state.miniState;
    ms.timer++;
    // bots move automatically or choose randomly
    // for human: check L/R keys
    const human = state.players[0];
    if(ms.humanTurn && human.alive){
      if(keys['l']){
        chooseTile(0);
      } else if(keys['r']){
        chooseTile(1);
      }
    } else {
      // bots step automatically with some delay
      if(Math.random() < 0.02){
        // advance bots — simplified: reduce opponents count
        const bot = state.players.slice(1).find(b=>b.alive);
        if(bot){
          // bots have 65% chance to pick safe
          if(Math.random() < 0.65){
            // safe
          } else {
            eliminatePlayer(bot,'wrong tile');
          }
        }
      }
    }

    // win condition: human reaches beyond last tile
    if(ms.posIndex >= ms.seq.length){
      state.message = 'You crossed the tile field! Final victory!';
      beep(1200,0.14);
      setTimeout(()=> endGame(true), 900);
    }
    // if human died during this phase, handled by eliminatePlayer
  }

  function chooseTile(choice){
    // choice: 0 = left, 1 = right. We'll map left/right to boolean safe with a random mapping per step.
    const ms = state.miniState;
    if(!ms || ms.fallen) return;
    // for each pos, decide which side is safe. We'll assign safely: leftSafe = seq[pos] else right safe.
    const leftSafe = ms.seq[ms.posIndex];
    const chosenSafe = (choice === 0 ? leftSafe : !leftSafe);
    // If chosenSafe true -> survive; else -> fall
    if(chosenSafe){
      // move forward
      ms.posIndex++;
      ms.humanTurn = true; // immediate next step
      beep(1000,0.08);
      // small visual reward
      state.players[0].x += 48;
    } else {
      // fall
      eliminatePlayer(state.players[0], 'chose wrong tile');
      ms.fallen = true;
    }
  }

  // eliminate player helper
  function eliminatePlayer(player, reason){
    if(!player || !player.alive) return;
    player.alive = false;
    player.deathReason = reason;
    player.blood = 50 + Math.random()*120;
    state.message = `${player.name} eliminated: ${reason}`;
    if(player.isHuman){
      beep(120,0.2);
      setTimeout(()=> endGame(false), 900);
    } else {
      beep(220,0.12);
    }
  }

  // ---- End game ----
  function endGame(win){
    state.phase = 'end';
    state.message = win ? 'You survived the Final Gauntlet! Victory!' : 'You were eliminated. Game Over.';
    statusEl.textContent = state.message;
  }

  // ---- Game loop and drawing ----
  function startGame(){
    resetPlayers();
    state.phase = 'starting';
    state.message = 'Starting Round 1...';
    statusEl.textContent = state.message;
    setTimeout(()=> startMini1(), 800);
  }

  // draw simple player sprites (rounded)
  function drawPlayer(p){
    if(!p) return;
    const cx = p.x;
    const cy = p.y;
    const s = p.size;
    // body shadow
    ctx.beginPath();
    ctx.ellipse(cx, cy+s*0.65, s*0.9, s*0.42, 0, 0, Math.PI*2);
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.fill();
    // body
    ctx.beginPath();
    roundRect(ctx, cx - s*0.7, cy - s*1.1, s*1.4, s*1.6, 6);
    ctx.fillStyle = p.color;
    ctx.fill();
    // head
    ctx.beginPath();
    ctx.arc(cx, cy - s*1.35, s*0.5, 0, Math.PI*2);
    ctx.fillStyle = '#111';
    ctx.fill();
    // eyes
    ctx.fillStyle = '#fff';
    ctx.fillRect(cx - 7, cy - s*1.45, 4, 4);
    ctx.fillRect(cx + 3, cy - s*1.45, 4, 4);
    // blood effect
    if(bloodOn && p.blood > 0){
      ctx.globalAlpha = Math.min(0.9, p.blood/180);
      ctx.fillStyle = 'rgba(180,10,10,0.95)';
      for(let i=0;i<6;i++){
        const rx = cx - 10 + Math.random()*20;
        const ry = cy - 6 + Math.random()*24;
        ctx.beginPath();
        ctx.ellipse(rx, ry, 3+Math.random()*8, 2+Math.random()*6, Math.random()*Math.PI, 0, Math.PI*2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }

  function roundRect(ctx, x, y, w, h, r){
    ctx.beginPath();
    ctx.moveTo(x+r,y);
    ctx.arcTo(x+w,y,x+w,y+h,r);
    ctx.arcTo(x+w,y+h,x,y+h,r);
    ctx.arcTo(x,y+h,x,y,r);
    ctx.arcTo(x,y,x+w,y,r);
    ctx.closePath();
  }

  function render(){
    ctx.clearRect(0,0,width,height);
    // background grid
    ctx.fillStyle = '#071425';
    ctx.fillRect(0,0,width,height);
    // draw stage depending on phase
    if(state.phase === 'idle' || state.phase === 'starting'){
      ctx.fillStyle = '#0b1b2a';
      ctx.fillRect(0,0,width,height);
      ctx.fillStyle = '#8fbfe6';
      ctx.font = '24px Arial';
      ctx.fillText('Final Gauntlet — Press Start or Enter', 220, 240);
    } else if(state.phase === 'mini1'){
      drawMini1();
    } else if(state.phase === 'mini2'){
      drawMini2();
    } else if(state.phase === 'mini3'){
      drawMini3();
    } else if(state.phase === 'end'){
      ctx.fillStyle = '#071425';
      ctx.fillRect(0,0,width,height);
      ctx.fillStyle = '#fff';
      ctx.font = '28px Arial';
      ctx.fillText(state.message, 240, 240);
    }

    // status
    statusEl.textContent = state.message;
  }

  function drawMini1(){
    const ms = state.miniState;
    // stage background
    ctx.fillStyle = '#041726';
    ctx.fillRect(0,0,width,height);
    // finish line
    ctx.fillStyle = '#ffefaa';
    ctx.fillRect(ms.finishLine, 60, 6, height - 120);
    ctx.font = '18px Arial';
    ctx.fillStyle = ms.green ? '#c3ffd1' : '#ffd1d1';
    ctx.fillText(ms.green ? 'GREEN — MOVE' : 'STOP — NO MOVEMENT', 20, 40);
    // draw players
    state.players.forEach(p=>{
      if(!p.alive) return;
      drawPlayer(p);
    });
  }

  function drawMini2(){
    const ms = state.miniState;
    // stage
    ctx.fillStyle = '#041426';
    ctx.fillRect(0,0,width,height);
    ctx.fillStyle = '#cfcfcf';
    ctx.font = '18px Arial';
    ctx.fillText(ms.prompt, 20, 40);
    // draw a rope bar across middle with a marker at ms.target
    ctx.fillStyle = '#6a6a6a';
    ctx.fillRect(60, height/2 - 20, 760, 40);
    // marker
    const pos = Math.max(0, Math.min(700, ms.target));
    ctx.fillStyle = '#ffcc77';
    ctx.fillRect(60 + pos, height/2 - 28, 8, 56);
    // small labels
    ctx.fillStyle = '#fff';
    ctx.fillText('You', 60, height/2 - 40);
    ctx.fillText('Opponents', 780, height/2 - 40);
    // draw players at top and bottom
    state.players.forEach((p, idx) => {
      p.x = 80 + idx * 120;
      p.y = idx % 2 === 0 ? 120 : height - 120;
      if(p.alive) drawPlayer(p);
    });
    // show bars for playerPower and enemyPower
    ctx.fillStyle = '#222';
    ctx.fillRect(60, 80, 320, 12);
    ctx.fillRect(520, 80, 320, 12);
    ctx.fillStyle = '#88f';
    ctx.fillRect(60, 80, Math.min(320, ms.playerPower), 12);
    ctx.fillStyle = '#f66';
    ctx.fillRect(520, 80, Math.min(320, ms.enemyPower/2.2), 12);
  }

  function drawMini3(){
    const ms = state.miniState;
    ctx.fillStyle = '#05202a';
    ctx.fillRect(0,0,width,height);
    ctx.fillStyle = '#fff';
    ctx.font = '18px Arial';
    ctx.fillText(ms.prompt, 20, 40);
    // draw tiles as a grid of pairs; position by index
    const tileW = 80, tileH = 40;
    const startX = 120, startY = height/2 - 20;
    for(let i=0;i<ms.seq.length;i++){
      const leftX = startX + i*tileW*1.2;
      // left tile
      ctx.fillStyle = '#cfd8e3';
      ctx.fillRect(leftX, startY, tileW, tileH);
      // right tile
      ctx.fillStyle = '#dfe8f0';
      ctx.fillRect(leftX + tileW + 8, startY, tileW, tileH);
      // index marker
      ctx.fillStyle = '#041a28';
      ctx.fillText(i+1, leftX + 12, startY + 26);
    }
    // draw player near current pos
    const p = state.players[0];
    p.x = startX + ms.posIndex*tileW*1.2 + 20;
    p.y = startY - 40;
    if(p.alive) drawPlayer(p);
  }

  // main update loop
  function step(){
    // state updates
    if(state.phase === 'mini1'){
      updateMini1();
    } else if(state.phase === 'mini2'){
      updateMini2();
    } else if(state.phase === 'mini3'){
      updateMini3();
    }
    render();
    requestAnimationFrame(step);
  }

  // start rendering
  render();
  requestAnimationFrame(step);

  // small guidance: show messages on load
  statusEl.textContent = state.message;
})();
