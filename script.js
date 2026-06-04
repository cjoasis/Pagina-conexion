// ==================== CONFIGURACIÓN SUPABASE ====================
const SUPABASE_URL = 'https://gbfczplaydtdbjfxmioa.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImdiZmN6cGxheWR0ZGJqZnhtaW9hIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzU2Nzc0NjksImV4cCI6MjA5MTI1MzQ2OX0.bpm7Jcogyf6lXyGl5MhlBkclSoyI60n8sppbe4tnBHk';
const VISTA_MATERIALIZADA = 'vw_mat_resumen_ultima_temporada';

const supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// Variables de estado global
let currentSeasonData = [];
let playersData = [];
let selectedMatch = null;
let selectedPlayer = null;

// ==================== FUNCIONES DE AYUDA ====================
function parsePostgresArray(pgArray) {
  if (!pgArray) return [];
  if (Array.isArray(pgArray)) return pgArray;
  return pgArray.replace(/^{|}$/g, '').split(',').map(item => item.trim().replace(/^"|"$/g, ''));
}

// ==================== OBTENER DATOS DE SUPABASE ====================
async function fetchData() {
  try {
    // 1. Obtener datos de la temporada actual desde la vista materializada
    const { data: seasonData, error: seasonError } = await supabase
      .from(VISTA_MATERIALIZADA)
      .select('*')
      .order('numero_partido', { ascending: true });

    if (seasonError) throw seasonError;
    currentSeasonData = seasonData || [];

    // 2. Obtener lista de jugadores y sus calificaciones actuales
    const { data: players, error: playersError } = await supabase
      .from('jugadores')
      .select('nombre, calificacion');

    if (playersError) throw playersError;
    
    // 3. Obtener historial de calificaciones para las gráficas
    const { data: history, error: historyError } = await supabase
      .from('historial_calificaciones')
      .select('jugador_nombre, calificacion_nueva, fecha_cambio')
      .order('fecha_cambio', { ascending: true });

    if (historyError) throw historyError;

    // Procesar y unir datos de jugadores con su historial
    playersData = players.map(p => {
      const playerHistory = history.filter(h => h.jugador_nombre === p.nombre);
      const ewinrateHistory = {};
      playerHistory.forEach(h => {
        const year = new Date(h.fecha_cambio).getFullYear();
        ewinrateHistory[year] = parseFloat(h.calificacion_nueva);
      });

      return {
        id: p.nombre.toLowerCase().replace(/\s+/g, ''),
        name: p.nombre,
        rating: parseFloat(p.calificacion) || 0,
        ewinrateHistory: ewinrateHistory,
        loseAgainst: [],
        winAgainst: [],
        dreamTeam: []
      };
    });

    console.log("✅ Datos cargados exitosamente desde Supabase");
    console.log("📊 Partidos encontrados:", currentSeasonData.length);
    console.log("👥 Jugadores encontrados:", playersData.length);
    
    initUI();

  } catch (error) {
    console.error("❌ Error al cargar datos de Supabase:", error);
    document.getElementById('matchCircles').innerHTML = 
      `<p style="color:red; text-align:center; padding:20px;">
        Error cargando datos: ${error.message}<br>
        <small>Verifica la consola (F12) para más detalles.</small>
      </p>`;
  }
}

// ==================== ACTUALIZAR UI ====================
function initUI() {
  updateEwinrateDisplay();
  renderMatchCircles();
  renderMatchDetail();
  renderPlayerList();
  
  if (playersData.length > 0) {
    selectedPlayer = playersData[0].id;
    renderPlayerData();
  }
}

function updateEwinrateDisplay() {
  if (currentSeasonData.length === 0) return;
  
  const latest = currentSeasonData[currentSeasonData.length - 1];
  
  const ewinA = parseFloat(latest.ewinrate_cap1) || 0;
  const ewinB = parseFloat(latest.ewinrate_cap2) || 0;
  const copasA = latest.copas_historicas_cap1 || 0;
  const copasB = latest.copas_historicas_cap2 || 0;
  
  const total = ewinA + ewinB;
  const gap = Math.max(0, 100 - total);

  document.getElementById('capAName').textContent = latest.capitan1_nombre || 'CAP 1';
  document.getElementById('capBName').textContent = latest.capitan2_nombre || 'CAP 2';

  document.getElementById('ewinA').textContent = ewinA.toFixed(1) + '%';
  document.getElementById('ewinB').textContent = ewinB.toFixed(1) + '%';
  
  document.getElementById('progressA').style.width = ewinA + '%';
  document.getElementById('progressGap').style.width = gap + '%';
  document.getElementById('progressB').style.width = (total >= 100 ? (100 - ewinA) : ewinB) + '%';

  document.getElementById('capAStreak').textContent = '🔥Copas: ' + copasA;
  document.getElementById('capBStreak').textContent = 'Copas: ' + copasB;
}

function renderMatchCircles() {
  const container = document.getElementById('matchCircles');
  container.innerHTML = '';

  currentSeasonData.forEach(match => {
    const circle = document.createElement('div');
    circle.className = 'match-circle';

    if (match.resultado === 'ganador_cap1') circle.classList.add('win-a');
    else if (match.resultado === 'ganador_cap2') circle.classList.add('win-b');
    else if (match.resultado === 'empate') circle.classList.add('draw');
    else circle.classList.add('upcoming');

    if (match.numero_partido === selectedMatch) circle.classList.add('active');
    circle.textContent = match.numero_partido;

    circle.addEventListener('click', () => {
      selectedMatch = match.numero_partido;
      renderMatchCircles();
      renderMatchDetail();
    });

    container.appendChild(circle);
  });
  
  if (selectedMatch === null && currentSeasonData.length > 0) {
    selectedMatch = currentSeasonData[currentSeasonData.length - 1].numero_partido;
    renderMatchCircles();
  }
}

function renderMatchDetail() {
  const match = currentSeasonData.find(m => m.numero_partido === selectedMatch);
  const detail = document.getElementById('matchDetail');

  if (!match || match.resultado === null) {
    detail.classList.remove('expanded');
    detail.innerHTML = '<div style="text-align:center;padding:30px;color:var(--text-gray);">Próximo partido - Sin resultado aún</div>';
    detail.classList.add('expanded');
    return;
  }

  const winnerClass = match.resultado === 'ganador_cap1' ? 'winner-a' : 
                      (match.resultado === 'ganador_cap2' ? 'winner-b' : '');
  const winnerText = match.resultado === 'empate' ? 'EMPATE' : 
                     `GANÓ ${match.resultado === 'ganador_cap1' ? match.capitan1_nombre : match.capitan2_nombre}`;

  const teamAPlayers = parsePostgresArray(match.alineacion_cap1).map(name => ({
    name: name,
    mvp: match.mvps_partido && parsePostgresArray(match.mvps_partido).includes(name)
  }));
  
  const teamBPlayers = parsePostgresArray(match.alineacion_cap2).map(name => ({
    name: name,
    mvp: match.mvps_partido && parsePostgresArray(match.mvps_partido).includes(name)
  }));

  const fieldPlayersA = generateFieldPositions(teamAPlayers, 'left');
  const fieldPlayersB = generateFieldPositions(teamBPlayers, 'right');

  detail.innerHTML = `
    <div class="match-detail-header">
      <span class="match-score">${match.goles_cap1} - ${match.goles_cap2}</span>
      <span class="match-winner-text ${winnerClass}">${winnerText}</span>
    </div>
    <div class="field-container">
      <div class="field">
        <div class="field-half-line"></div>
        <div class="vs-field-text">VS</div>
        ${fieldPlayersA.map(p => `
          <div class="player-on-field" style="left:${p.x}%;top:${p.y}%">
            <div class="player-avatar ${p.mvp ? 'mvp' : ''}">
              <img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='36' height='36'%3E%3Crect fill='%23555' width='36' height='36'/%3E%3Ctext x='18' y='22' text-anchor='middle' fill='%23ccc' font-size='14'%3E👤%3C/text%3E%3C/svg%3E" alt="${p.name}">
            </div>
            <div class="player-name-small">${p.name}</div>
          </div>
        `).join('')}
        ${fieldPlayersB.map(p => `
          <div class="player-on-field" style="left:${p.x}%;top:${p.y}%">
            <div class="player-avatar ${p.mvp ? 'mvp' : ''}">
              <img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='36' height='36'%3E%3Crect fill='%23555' width='36' height='36'/%3E%3Ctext x='18' y='22' text-anchor='middle' fill='%23ccc' font-size='14'%3E👤%3C/text%3E%3C/svg%3E" alt="${p.name}">
            </div>
            <div class="player-name-small">${p.name}</div>
          </div>
        `).join('')}
      </div>
    </div>
    <div class="team-score-bar">
      <span class="score-a">${parseFloat(match.calificacion_equipo_cap1 || 0).toFixed(1)}</span>
      <span class="vs-small">vs</span>
      <span class="score-b">${parseFloat(match.calificacion_equipo_cap2 || 0).toFixed(1)}</span>
      <span class="label">PUNTAJE DE EQUIPO</span>
    </div>
  `;

  detail.classList.add('expanded');
}

function generateFieldPositions(team, side) {
  const positions = [];
  const count = team.length;
  if (side === 'left') {
    if (count >= 1) positions.push({name: team[0].name, mvp: team[0].mvp, x: 15, y: 25});
    if (count >= 2) positions.push({name: team[1].name, mvp: team[1].mvp, x: 25, y: 50});
    if (count >= 3) positions.push({name: team[2].name, mvp: team[2].mvp, x: 15, y: 75});
    if (count >= 4) positions.push({name: team[3].name, mvp: team[3].mvp, x: 30, y: 35});
  } else {
    if (count >= 1) positions.push({name: team[0].name, mvp: team[0].mvp, x: 85, y: 25});
    if (count >= 2) positions.push({name: team[1].name, mvp: team[1].mvp, x: 75, y: 50});
    if (count >= 3) positions.push({name: team[2].name, mvp: team[2].mvp, x: 85, y: 75});
    if (count >= 4) positions.push({name: team[3].name, mvp: team[3].mvp, x: 70, y: 35});
  }
  return positions;
}

function renderPlayerList() {
  const container = document.getElementById('playerList');
  container.innerHTML = '';

  const sortedPlayers = [...playersData].sort((a, b) => b.rating - a.rating);

  sortedPlayers.forEach(player => {
    const card = document.createElement('div');
    card.className = 'player-card' + (player.id === selectedPlayer ? ' selected' : '');
    card.innerHTML = `
      <div class="card-photo">
        <img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='42' height='42'%3E%3Crect fill='%23444' width='42' height='42'/%3E%3Ctext x='21' y='27' text-anchor='middle' fill='%23aaa' font-size='16'%3E👤%3C/text%3E%3C/svg%3E" alt="${player.name}">
      </div>
      <div class="card-name">${player.name}</div>
      <div class="card-rating">${player.rating.toFixed(1)}</div>
    `;
    card.addEventListener('click', () => {
      selectedPlayer = player.id;
      renderPlayerList();
      renderPlayerData();
    });
    container.appendChild(card);
  });
}

function renderPlayerData() {
  const player = playersData.find(p => p.id === selectedPlayer);
  if (!player) return;

  const panel = document.getElementById('playerDataPanel');
  const years = Object.keys(player.ewinrateHistory).sort();

  panel.innerHTML = `
    <div class="player-profile-header">
      <div class="player-profile-photo">
        <img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='70' height='70'%3E%3Crect fill='%23444' width='70' height='70'/%3E%3Ctext x='35' y='45' text-anchor='middle' fill='%23aaa' font-size='28'%3E👤%3C/text%3E%3C/svg%3E" alt="${player.name}">
      </div>
      <div class="player-profile-info">
        <div class="profile-rating">${player.rating.toFixed(1)} <span>/ 5.0</span></div>
        <div class="profile-name">${player.name}</div>
      </div>
    </div>

    <div class="graph-section">
      <div class="graph-title">Rendimiento por Temporada</div>
      <div class="graph-container">
        <canvas id="perfGraph"></canvas>
      </div>
      <div class="graph-years">
        ${years.length > 0 ? years.map(y => `
          <div class="graph-year-label">
            <div class="year">${y}</div>
            <div class="ewin">${player.ewinrateHistory[y]}%</div>
          </div>
        `).join('') : '<p style="text-align:center; color:var(--text-gray);">Sin datos históricos</p>'}
      </div>
    </div>

    <div class="rival-analysis">
      <div class="rival-column lose">
        <h4>PIERDE CONTRA</h4>
        <div class="rival-list">
          <span class="rival-tag">Sin datos</span>
        </div>
      </div>
      <div class="rival-column win">
        <h4>GANA CONTRA</h4>
        <div class="rival-list">
          <span class="rival-tag">Sin datos</span>
        </div>
      </div>
    </div>

    <div class="dream-team-section">
      <h4>GANA CON (DREAM TEAM)</h4>
      <div class="dream-team-grid">
        <p style="text-align:center; color:var(--text-gray); width:100%;">Datos no disponibles en BD</p>
      </div>
    </div>
  `;

  setTimeout(() => drawPerformanceGraph(player), 100);
}

function drawPerformanceGraph(player) {
  const canvas = document.getElementById('perfGraph');
  if (!canvas) return;

  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.parentElement.getBoundingClientRect();
  canvas.width = rect.width * dpr;
  canvas.height = rect.height * dpr;
  ctx.scale(dpr, dpr);

  const width = rect.width;
  const height = rect.height;
  const years = Object.keys(player.ewinrateHistory).sort();
  const values = years.map(y => player.ewinrateHistory[y]);

  if (values.length === 0) return;

  const maxVal = Math.max(...values, 5);
  const minVal = Math.min(...values, 0);
  const padding = 10;

  ctx.clearRect(0, 0, width, height);

  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const y = padding + (height - 2 * padding) * (i / 4);
    ctx.beginPath();
    ctx.moveTo(padding, y);
    ctx.lineTo(width - padding, y);
    ctx.stroke();
  }

  const xStep = (width - 2 * padding) / (values.length - 1 || 1);
  const points = values.map((v, i) => ({
    x: padding + i * xStep,
    y: padding + (height - 2 * padding) * ((maxVal - v) / (maxVal - minVal || 1))
  }));

  const gradient = ctx.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, 'rgba(1,255,66,0.3)');
  gradient.addColorStop(1, 'rgba(1,255,66,0)');

  ctx.beginPath();
  ctx.moveTo(points[0].x, height - padding);
  points.forEach(p => ctx.lineTo(p.x, p.y));
  ctx.lineTo(points[points.length - 1].x, height - padding);
  ctx.closePath();
  ctx.fillStyle = gradient;
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) {
    ctx.lineTo(points[i].x, points[i].y);
  }
  ctx.strokeStyle = '#01ff42';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  points.forEach(p => {
    ctx.beginPath();
    ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
    ctx.fillStyle = '#01ff42';
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  });
}

// ==================== INICIALIZACIÓN ====================
fetchData();

window.addEventListener('resize', () => {
  const player = playersData.find(p => p.id === selectedPlayer);
  if (player) drawPerformanceGraph(player);
});