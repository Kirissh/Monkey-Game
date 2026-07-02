// Skill tree overlay (J): three branches, SVG-connected nodes, click to unlock.
import { SKILLS, BRANCHES } from './skills.js';

const NODE = 78, ROW_H = 108, COL_W = 430, TOP = 86;

export class SkillTree {
  constructor(game) {
    this.game = game;
    this.overlay = document.getElementById('skilltree');
    this.canvasWrap = document.getElementById('tree-nodes');
    this.svg = document.getElementById('tree-lines');
    this.pointsEl = document.getElementById('tree-points');
    this.levelEl = document.getElementById('tree-level');
    this.tooltip = document.getElementById('tree-tooltip');
    this.open = false;
    this._layout();
    this._buildDom();
    document.getElementById('tree-close').addEventListener('click', () => this.hide());
  }

  _layout() {
    // assign x/y for every skill node
    this.posById = {};
    for (let b = 0; b < BRANCHES.length; b++) {
      const branch = BRANCHES[b].id;
      for (let t = 0; t <= 5; t++) {
        const row = SKILLS.filter((s) => s.branch === branch && s.tier === t);
        row.forEach((s, i) => {
          const spread = row.length > 1 ? 130 : 0;
          const x = b * COL_W + COL_W / 2 + (i - (row.length - 1) / 2) * spread;
          const y = TOP + t * ROW_H;
          this.posById[s.id] = { x, y };
        });
      }
    }
  }

  _buildDom() {
    this.nodeEls = {};
    for (const s of SKILLS) {
      const p = this.posById[s.id];
      const div = document.createElement('div');
      div.className = 'tree-node';
      div.style.left = `${p.x - NODE / 2}px`;
      div.style.top = `${p.y - NODE / 2}px`;
      div.innerHTML = `<span class="node-icon">${s.icon}</span><span class="node-lvl">Lv ${s.minLevel}</span>`;
      div.addEventListener('click', () => this._tryBuy(s));
      div.addEventListener('mouseenter', (e) => this._showTip(s, p));
      div.addEventListener('mouseleave', () => this.tooltip.classList.remove('show'));
      this.canvasWrap.appendChild(div);
      this.nodeEls[s.id] = div;
    }
    // branch headers
    BRANCHES.forEach((b, i) => {
      const head = document.createElement('div');
      head.className = 'branch-head';
      head.style.left = `${i * COL_W}px`;
      head.style.width = `${COL_W}px`;
      head.style.color = b.color;
      head.textContent = b.name;
      this.canvasWrap.appendChild(head);
    });
    // svg lines
    this.svg.setAttribute('width', COL_W * 3);
    this.svg.setAttribute('height', TOP + 6 * ROW_H);
    this.lineEls = {};
    for (const s of SKILLS) {
      if (!s.prereq) continue;
      const a = this.posById[s.prereq], b = this.posById[s.id];
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line.setAttribute('x1', a.x); line.setAttribute('y1', a.y + NODE / 2 - 6);
      line.setAttribute('x2', b.x); line.setAttribute('y2', b.y - NODE / 2 + 6);
      this.svg.appendChild(line);
      this.lineEls[s.id] = line;
    }
  }

  _showTip(s, p) {
    const player = this.game.player;
    const owned = player.owned.has(s.id);
    const lockLvl = player.level < s.minLevel;
    const lockPre = s.prereq && !player.owned.has(s.prereq);
    let status = owned ? '<span class="tip-owned">UNLOCKED</span>'
      : lockLvl ? `<span class="tip-locked">Requires level ${s.minLevel}</span>`
        : lockPre ? `<span class="tip-locked">Requires ${SKILLS.find(x => x.id === s.prereq).name}</span>`
          : player.skillPoints < s.cost ? '<span class="tip-locked">Not enough points</span>'
            : '<span class="tip-buy">Click to unlock!</span>';
    this.tooltip.innerHTML = `<b>${s.icon} ${s.name}</b><br>${s.desc}<br>
      <span class="tip-cost">${s.cost} point${s.cost > 1 ? 's' : ''}</span> · ${status}`;
    this.tooltip.style.left = `${p.x + 50}px`;
    this.tooltip.style.top = `${p.y - 20}px`;
    this.tooltip.classList.add('show');
  }

  _tryBuy(s) {
    if (this.game.player.buySkill(s)) {
      this.refresh();
      this.game.ui.rebuildHotbar();
      this._showTip(s, this.posById[s.id]);
    } else {
      this.game.audio.play('deny');
    }
  }

  refresh() {
    const player = this.game.player;
    this.pointsEl.textContent = player.skillPoints;
    this.levelEl.textContent = player.level;
    for (const s of SKILLS) {
      const el = this.nodeEls[s.id];
      const owned = player.owned.has(s.id);
      const canLevel = player.level >= s.minLevel;
      const canPre = !s.prereq || player.owned.has(s.prereq);
      const afford = player.skillPoints >= s.cost;
      el.className = 'tree-node ' + (owned ? 'owned' : canLevel && canPre && afford ? 'available' : canLevel && canPre ? 'reachable' : 'locked');
      const line = this.lineEls[s.id];
      if (line) line.setAttribute('class', owned ? 'line-owned' : canPre ? 'line-open' : 'line-locked');
    }
  }

  show() {
    this.open = true;
    this.refresh();
    this.overlay.classList.add('show');
    this.game.input.unlock();
  }
  hide() {
    this.open = false;
    this.overlay.classList.remove('show');
    if (this.game.state === 'skilltree') this.game.setState('play');
  }
  toggle() { this.open ? this.hide() : this.show(); }
}
