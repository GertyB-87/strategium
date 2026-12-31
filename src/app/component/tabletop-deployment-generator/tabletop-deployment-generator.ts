import { ChangeDetectionStrategy, Component, computed, HostListener, inject, signal } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { LocalStorageService } from '../../local-storage-service';
import {
  DeploymentGeneratorState,
  getDefaultDeploymentState,
  restoreDeploymentState,
  Zone,
  RectZone,
  SemicircleZone,
  QuartercircleZone,
  PolyZone,
  Scenario,
  GeneratedScenario,
  DistanceInfo,
} from '../../data/deployment-zone';
import scenariosJson from '../../data/deployment-scenarios.json';

const SCALE = 8;
const BOARD_W = 72;
const BOARD_H = 48;
const SVG_VIEWBOX = '-40 -30 656 442';
const MIN_AREA_SQIN = 430;

const PLAYER_STYLES = [
  { id: 1, name: 'Player 1', fill: 'rgba(59, 130, 246, 0.30)', stroke: '#60a5fa', badge: 'bg-blue-500/20 border-blue-500/40 text-blue-300', dot: 'bg-blue-500' },
  { id: 2, name: 'Player 2', fill: 'rgba(239, 68, 68, 0.30)', stroke: '#f87171', badge: 'bg-red-500/20 border-red-500/40 text-red-300', dot: 'bg-red-500' }
];

@Component({
  selector: 'tabletop-deployment-generator',
  imports: [MatIconModule, MatSelectModule, MatButtonModule, MatCheckboxModule],
  templateUrl: './tabletop-deployment-generator.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['./tabletop-deployment-generator.scss'],
})
export class TabletopDeploymentGeneratorComponent {
  private readonly storage = inject(LocalStorageService);
  private readonly router = inject(Router);
  private readonly sanitizer = inject(DomSanitizer);

  readonly state = signal<DeploymentGeneratorState>(getDefaultDeploymentState());
  readonly PLAYER_STYLES = PLAYER_STYLES;
  readonly Math = Math;

  readonly svgContent = computed(() => this.sanitizer.bypassSecurityTrustHtml(this.getSvgContent()));

  readonly battlefieldMetrics = computed(() => {
    const zones = this.state().currentScenario?.zones;
    if (!zones) return null;

    const claimedArea = zones.reduce((total, zone) => total + this.computeZoneArea(zone), 0);
    return {
      noMansLandArea: Math.max(0, Math.round(BOARD_W * BOARD_H - claimedArea)),
      player1Frontline: this.fmtInches(this.computeFrontlineLength(0, zones)),
      player2Frontline: this.fmtInches(this.computeFrontlineLength(1, zones)),
    };
  });

  readonly availableScenarios = computed(() => {
    return this.buildArchetypes();
  });

  readonly availableVariants = computed(() => {
    const scenarios = this.buildArchetypes();
    const variants: Array<{ key: string; title: string; scenario: Scenario; variantIndex: number }> = [];

    for (const scenario of scenarios) {
      const variantCount = scenario.variantCount || 1;

      if (variantCount > 1) {
        // Multiple variants - add each as separate entry
        for (let i = 0; i < variantCount; i++) {
          variants.push({
            key: `${scenario.title}|||${i}`,
            title: `${scenario.title} - V${i + 1}`,
            scenario,
            variantIndex: i
          });
        }
      } else {
        // Single variant - add without variant number
        variants.push({
          key: `${scenario.title}|||0`,
          title: scenario.title,
          scenario,
          variantIndex: 0
        });
      }
    }

    return variants;
  });

  readonly playerDetailsHtml = computed(() => {
    const scenario = this.state().currentScenario;
    if (!scenario) return '';

    const zones = scenario.zones;
    const cards: string[] = [];

    for (let p = 0; p < 2; p++) {
      const st = PLAYER_STYLES[p];
      const pZones = zones.filter(z => z.player === p);
      const totalArea = this.computePlayerArea(pZones);
      const areaOk = totalArea >= MIN_AREA_SQIN;
      const dimList = pZones.map(z => {
        if (z.type === 'rect') return `Rectangle ${this.fmtLen(z.w)} × ${this.fmtLen(z.h)}`;
        if (z.type === 'semicircle') return `Semicircle R ${this.fmtLen(z.r)}`;
        if (z.type === 'quartercircle') return `Quarter circle R ${this.fmtLen(z.r)}`;
        if (z.type === 'poly') return `Polygon (${z.points.length} sides)`;
        return 'Polygon';
      }).join(' + ');

      cards.push(`
        <div class="player-card">
          <span class="player-dot ${st.dot}"></span>
          <div class="player-info">
            <div class="player-header">
              <span class="player-name">${st.name}</span>
              <span class="area-badge ${areaOk ? 'area-ok' : 'area-warn'}">${totalArea} sq in ${areaOk ? '✓' : ''}</span>
            </div>
            <p class="player-dims">${dimList}</p>
            ${pZones.length > 1 ? `<p class="multi-part">${pZones.length} sub-areas combined</p>` : ''}
          </div>
        </div>
      `);
    }
    return cards.join('');
  });

  constructor() {
    const savedState = this.storage.getItem<DeploymentGeneratorState>('deploymentGenerator');
    if (savedState) {
      const restored = restoreDeploymentState(savedState);
      if (restored) {
        this.state.set(restored);
      }
    }

    // Check if we should clear and start fresh
    const navigationState = this.router.currentNavigation()?.extras.state;
    if (navigationState?.['clearDeployment']) {
      this.clearAndGenerate();
    } else if (!this.state().currentScenario) {
      this.generateScenario();
    }
  }


  setDistanceMode(mode: 'mostly24' | 'strict24' | 'allow18'): void {
    this.updateState({ distanceMode: mode });
    this.generateScenario();
  }

  setShapeMode(mode: 'mixed' | 'rect' | 'round'): void {
    this.updateState({ shapeMode: mode });
    this.generateScenario();
  }

  toggleAllowSplit(): void {
    this.updateState({ allowSplit: !this.state().allowSplit });
    this.generateScenario();
  }

  toggleAlternateZones(): void {
    this.updateState({ alternateZones: !this.state().alternateZones });
    this.generateScenario();
  }

  setAlternatePattern(pattern: 'checkerboard' | 'diagonal'): void {
    this.updateState({ alternatePattern: pattern });
    this.generateScenario();
  }

  clearAndGenerate(): void {
    this.updateState({ currentScenario: null });
    this.generateScenario();
  }

  selectSpecificScenario(key: string): void {
    if (!key) {
      // Random scenario selected
      this.clearAndGenerate();
      return;
    }

    // Parse the key: "title|||variantIndex"
    const parts = key.split('|||');
    if (parts.length !== 2) {
      console.error(`Invalid scenario key: ${key}`);
      return;
    }

    const title = parts[0];
    const variantIndex = parseInt(parts[1], 10);

    const allArchetypes = this.buildArchetypes();
    const selectedArchetype = allArchetypes.find(a => a.title === title);

    if (!selectedArchetype) {
      console.error(`Scenario "${title}" not found`);
      return;
    }

    // Use makeSpecificVariant if available, otherwise fall back
    let zones: Zone[];
    if (selectedArchetype.makeSpecificVariant) {
      zones = selectedArchetype.makeSpecificVariant(variantIndex);
    } else {
      zones = selectedArchetype.make();
    }

    const distInfo = this.computeMinDistance(zones);
    const chosen = { arch: selectedArchetype, zones, distInfo, variantNumber: variantIndex + 1 };

    this.updateState({ currentScenario: chosen, lastScenarioTitle: chosen.arch.title });
  }

  generateScenario(): void {
    const currentState = this.state();
    const allArchetypes = this.buildArchetypes();
    const filtered = allArchetypes.filter(a => {
      if (!currentState.allowSplit && a.isSplit) return false;
      if (currentState.shapeMode === 'mixed') return true;
      return a.shape === currentState.shapeMode;
    });

    // Filter out the last scenario to avoid repetition
    const availableArchetypes = filtered.filter(a => a.title !== currentState.lastScenarioTitle);
    const candidatePool = availableArchetypes.length > 0 ? availableArchetypes : filtered;

    const want24 = currentState.distanceMode === 'mostly24' ? Math.random() < 0.75 : currentState.distanceMode === 'strict24';
    const target = want24 ? 24 : 18;

    let chosen: GeneratedScenario | null = null;
    for (let attempt = 0; attempt < 80; attempt++) {
      const arch = this.randItem(candidatePool);
      const result = arch.makeWithVariant ? arch.makeWithVariant() : { zones: arch.make(), variantNumber: undefined };
      let zones = result.zones;

      // Apply alternating player assignment if enabled
      if (currentState.alternateZones && arch.isSplit) {
        zones = this.applyAlternatingPlayers(zones, currentState.alternatePattern);
      }

      const distInfo = this.computeMinDistance(zones);
      const areaOk = this.hasMinArea(zones);

      // When alternating, also verify equal areas between players
      let areasEqual = true;
      if (currentState.alternateZones) {
        const p0Zones = zones.filter(z => z.player === 0);
        const p1Zones = zones.filter(z => z.player === 1);
        const p0Area = this.computePlayerArea(p0Zones);
        const p1Area = this.computePlayerArea(p1Zones);
        areasEqual = Math.abs(p0Area - p1Area) <= 10; // Allow small rounding difference
      }

      if (areaOk && areasEqual && this.matchesTargetDistance(distInfo.dist, target, currentState.distanceMode)) {
        chosen = { arch, zones, distInfo, variantNumber: result.variantNumber };
        break;
      }
    }

    if (!chosen) {
      const arch = candidatePool[0];
      const result = arch.makeWithVariant ? arch.makeWithVariant() : { zones: arch.make(), variantNumber: undefined };
      let zones = result.zones;

      // Apply alternating player assignment if enabled
      if (currentState.alternateZones && arch.isSplit) {
        zones = this.applyAlternatingPlayers(zones, currentState.alternatePattern);
      }

      const distInfo = this.computeMinDistance(zones);
      chosen = { arch, zones, distInfo, variantNumber: result.variantNumber };
    }

    this.updateState({ currentScenario: chosen, lastScenarioTitle: chosen.arch.title });
  }

  private applyAlternatingPlayers(zones: Zone[], pattern: 'checkerboard' | 'diagonal'): Zone[] {
    // Calculate area and position of each zone
    const zonesWithArea = zones.map(z => ({
      zone: z,
      area: this.computeZoneArea(z),
      x: this.getZoneX(z),
      y: this.getZoneY(z)
    }));

    if (pattern === 'diagonal') {
      return this.applyDiagonalPattern(zonesWithArea);
    } else {
      return this.applyCheckerboardPattern(zonesWithArea);
    }
  }

  private applyCheckerboardPattern(zonesWithArea: Array<{ zone: Zone; area: number; x: number; y: number }>): Zone[] {
    // Sort by position (top-to-bottom, left-to-right)
    zonesWithArea.sort((a, b) => {
      if (Math.abs(a.y - b.y) > 6) return a.y - b.y; // Different rows
      return a.x - b.x; // Same row, sort by X
    });

    // Try to assign zones alternately while maintaining equal areas
    const result: Zone[] = [];
    let p0Area = 0;
    let p1Area = 0;

    for (const item of zonesWithArea) {
      // Assign to player with less total area
      let assignedPlayer: number;
      if (p0Area <= p1Area) {
        assignedPlayer = 0;
        p0Area += item.area;
      } else {
        assignedPlayer = 1;
        p1Area += item.area;
      }

      result.push({
        ...item.zone,
        player: assignedPlayer
      });
    }

    // Verify areas are equal (within rounding tolerance)
    const areaDiff = Math.abs(p0Area - p1Area);
    if (areaDiff > 10) {
      // If areas are too unequal, fall back to simple alternation
      return zonesWithArea.map((item, index) => ({
        ...item.zone,
        player: index % 2
      }));
    }

    return result;
  }

  private applyDiagonalPattern(zonesWithArea: Array<{ zone: Zone; area: number; x: number; y: number }>): Zone[] {
    // For diagonal pattern: assign based on diagonal position
    // Top-left and bottom-right = Player 0
    // Top-right and bottom-left = Player 1

    // Find center of battlefield
    const centerX = BOARD_W / 2;
    const centerY = BOARD_H / 2;

    // Classify zones by quadrant and assign to diagonals
    const p0Zones: typeof zonesWithArea = [];
    const p1Zones: typeof zonesWithArea = [];

    for (const item of zonesWithArea) {
      const relX = item.x - centerX;
      const relY = item.y - centerY;

      // Determine which diagonal: if x and y have same sign, it's main diagonal (P0)
      // otherwise it's anti-diagonal (P1)
      const isMainDiagonal = (relX * relY) >= 0;

      if (isMainDiagonal) {
        p0Zones.push(item);
      } else {
        p1Zones.push(item);
      }
    }

    // Calculate areas
    const p0Area = p0Zones.reduce((sum, item) => sum + item.area, 0);
    const p1Area = p1Zones.reduce((sum, item) => sum + item.area, 0);

    // Check if areas are roughly equal
    const areaDiff = Math.abs(p0Area - p1Area);
    if (areaDiff > 10) {
      // If not equal, try to balance by swapping zones
      return this.balanceDiagonalZones(p0Zones, p1Zones);
    }

    // Assign player IDs
    const result: Zone[] = [
      ...p0Zones.map(item => ({ ...item.zone, player: 0 })),
      ...p1Zones.map(item => ({ ...item.zone, player: 1 }))
    ];

    return result;
  }

  private balanceDiagonalZones(
    p0Zones: Array<{ zone: Zone; area: number; x: number; y: number }>,
    p1Zones: Array<{ zone: Zone; area: number; x: number; y: number }>
  ): Zone[] {
    // Try to balance by assigning zones to player with less area
    const result: Zone[] = [];
    const allZones = [...p0Zones, ...p1Zones];

    // Sort by area descending to assign largest first
    allZones.sort((a, b) => b.area - a.area);

    let p0Area = 0;
    let p1Area = 0;

    for (const item of allZones) {
      const assignedPlayer = p0Area <= p1Area ? 0 : 1;
      if (assignedPlayer === 0) {
        p0Area += item.area;
      } else {
        p1Area += item.area;
      }

      result.push({
        ...item.zone,
        player: assignedPlayer
      });
    }

    return result;
  }

  private getZoneY(zone: Zone): number {
    if (zone.type === 'rect') return zone.y;
    if (zone.type === 'semicircle') return zone.cy;
    if (zone.type === 'quartercircle') return zone.cy;
    if (zone.type === 'poly') {
      // Return center Y of polygon
      return zone.points.reduce((sum, p) => sum + p.y, 0) / zone.points.length;
    }
    return 0;
  }

  private getZoneX(zone: Zone): number {
    if (zone.type === 'rect') return zone.x;
    if (zone.type === 'semicircle') return zone.cx;
    if (zone.type === 'quartercircle') return zone.cx;
    if (zone.type === 'poly') {
      // Return center X of polygon
      return zone.points.reduce((sum, p) => sum + p.x, 0) / zone.points.length;
    }
    return 0;
  }

  getSvgContent(): string {
    const scenario = this.state().currentScenario;
    if (!scenario) return `<svg viewBox="${SVG_VIEWBOX}" class="battlefield-svg" xmlns="http://www.w3.org/2000/svg"></svg>`;

    const parts: string[] = [];

    parts.push(`<svg id="boardSvg" viewBox="${SVG_VIEWBOX}" class="battlefield-svg" xmlns="http://www.w3.org/2000/svg">`);

    // Defs for distance line arrows and filters
    parts.push(`
      <defs>
        <marker id="arrowWhite" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#ffffff"/>
        </marker>
        <filter id="distanceBadgeGlow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur in="SourceGraphic" stdDeviation="3" result="blur"/>
          <feColorMatrix in="blur" type="matrix" values="1 0 0 0 0  0 0.3 0 0 0  0 0 0.3 0 0  0 0 0 0.6 0"/>
          <feMerge>
            <feMergeNode/>
            <feMergeNode in="SourceGraphic"/>
          </feMerge>
        </filter>
      </defs>
    `);

    parts.push(`<rect x="-40" y="-30" width="656" height="442" fill="#0b1120"/>`);
    parts.push(`<rect x="0" y="0" width="${BOARD_W * SCALE}" height="${BOARD_H * SCALE}" fill="#131c2e" stroke="#475569" stroke-width="2.5"/>`);

    // Grids
    const currentState = this.state();
    if (currentState.grid6) {
      for (let x = 6; x < BOARD_W; x += 6) {
        if (x % 12 === 0 && currentState.grid12) continue;
        parts.push(`<line x1="${x * SCALE}" y1="0" x2="${x * SCALE}" y2="${BOARD_H * SCALE}" stroke="#1e293b" stroke-width="1"/>`);
      }
      for (let y = 6; y < BOARD_H; y += 6) {
        if (y % 12 === 0 && currentState.grid12) continue;
        parts.push(`<line x1="0" y1="${y * SCALE}" x2="${BOARD_W * SCALE}" y2="${y * SCALE}" stroke="#1e293b" stroke-width="1"/>`);
      }
    }

    if (currentState.grid12) {
      for (let x = 12; x < BOARD_W; x += 12) {
        if (x % 24 === 0 && currentState.grid24) continue;
        parts.push(`<line x1="${x * SCALE}" y1="0" x2="${x * SCALE}" y2="${BOARD_H * SCALE}" stroke="#28354d" stroke-width="1.5" stroke-dasharray="6,4"/>`);
      }
      for (let y = 12; y < BOARD_H; y += 12) {
        if (y % 24 === 0 && currentState.grid24) continue;
        parts.push(`<line x1="0" y1="${y * SCALE}" x2="${BOARD_W * SCALE}" y2="${y * SCALE}" stroke="#28354d" stroke-width="1.5" stroke-dasharray="6,4"/>`);
      }
    }

    if (currentState.grid24) {
      for (let x = 24; x < BOARD_W; x += 24) {
        parts.push(`<line x1="${x * SCALE}" y1="0" x2="${x * SCALE}" y2="${BOARD_H * SCALE}" stroke="#3b4f73" stroke-width="2" stroke-dasharray="10,6"/>`);
      }
      for (let y = 24; y < BOARD_H; y += 24) {
        parts.push(`<line x1="0" y1="${y * SCALE}" x2="${BOARD_W * SCALE}" y2="${y * SCALE}" stroke="#3b4f73" stroke-width="2" stroke-dasharray="10,6"/>`);
      }
    }

    // Edge labels
    for (let x = 0; x <= BOARD_W; x += 12) {
      const label = currentState.unitMode === 'cm' ? `${this.inchToCm(x)}` : `${x}"`;
      parts.push(`<text x="${x * SCALE}" y="-14" fill="#94a3b8" font-family="monospace" font-size="11" text-anchor="middle">${label}</text>`);
      parts.push(`<text x="${x * SCALE}" y="${BOARD_H * SCALE + 22}" fill="#64748b" font-family="monospace" font-size="11" text-anchor="middle">${label}</text>`);
    }
    for (let y = 0; y <= BOARD_H; y += 12) {
      const label = currentState.unitMode === 'cm' ? `${this.inchToCm(y)}` : `${y}"`;
      parts.push(`<text x="-14" y="${y * SCALE + 4}" fill="#94a3b8" font-family="monospace" font-size="11" text-anchor="end">${label}</text>`);
      parts.push(`<text x="${BOARD_W * SCALE + 14}" y="${y * SCALE + 4}" fill="#64748b" font-family="monospace" font-size="11" text-anchor="start">${label}</text>`);
    }

    // Deployment zones
    parts.push(`<g class="animate-zone">`);
    scenario.zones.forEach((zone) => {
      const st = PLAYER_STYLES[zone.player];
      const d = this.zoneToSvgPath(zone);
      const center = this.getZoneLabelCenter(zone);

      parts.push(`<path d="${d}" fill="${st.fill}" stroke="${st.stroke}" stroke-width="2.5"/>`);
      parts.push(`
        <g transform="translate(${center.x}, ${center.y})">
          <text y="-7" fill="#ffffff" font-family="sans-serif" font-size="13" font-weight="700" text-anchor="middle" style="text-shadow: 0 1px 4px rgba(0,0,0,0.85);">P${st.id}</text>
          <text y="11" fill="#e2e8f0" font-family="monospace" font-size="11" font-weight="600" text-anchor="middle" style="text-shadow: 0 1px 4px rgba(0,0,0,0.9);">${zone.label}</text>
        </g>
      `);
    });
    parts.push(`</g>`);

    // Distance line
    const { dist, p1, p2 } = scenario.distInfo;
    if (p1 && p2) {
      const x1 = p1.x * SCALE;
      const y1 = p1.y * SCALE;
      const x2 = p2.x * SCALE;
      const y2 = p2.y * SCALE;
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2;
      const badgeText = `↔ ${this.fmtLenShort(dist)}`;
      const badgeW = Math.max(70, badgeText.length * 10);
      const badgeH = 24;

      parts.push(`
        <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#ffffff" stroke-width="3" stroke-dasharray="8,6" marker-start="url(#arrowWhite)" marker-end="url(#arrowWhite)" opacity="0.9"/>
        <g filter="url(#distanceBadgeGlow)">
          <rect x="${mx - badgeW / 2}" y="${my - badgeH / 2}" width="${badgeW}" height="${badgeH}" rx="8" fill="#0f172a" stroke="#f87171" stroke-width="1.5" opacity="0.98"/>
        </g>
        <text x="${mx}" y="${my + 6}" fill="#fca5a5" font-family="monospace" font-size="16" font-weight="700" text-anchor="middle" letter-spacing="0.5">${badgeText}</text>
      `);
    }

    parts.push(`<rect x="0" y="0" width="${BOARD_W * SCALE}" height="${BOARD_H * SCALE}" fill="none" stroke="#64748b" stroke-width="2.5"/>`);

    parts.push('</svg>');

    return parts.join('\n');
  }

  @HostListener('document:keydown', ['$event'])
  handleKeydown(event: KeyboardEvent): void {
    // Handle spacebar to regenerate
    if (
      event.code === 'Space' &&
      document.activeElement?.tagName !== 'INPUT' &&
      document.activeElement?.tagName !== 'SELECT' &&
      document.activeElement?.tagName !== 'TEXTAREA'
    ) {
      event.preventDefault();
      this.generateScenario();
    }
  }

  private updateState(partial: Partial<DeploymentGeneratorState>): void {
    const updated = { ...this.state(), ...partial };
    this.state.set(updated);
    this.storage.setItem('deploymentGenerator', updated);
  }

  private inchToCm(inch: number): number {
    return Math.round(inch * 2.5);
  }

  private fmtLen(inch: number): string {
    const val = Number.isInteger(inch) ? inch : Number(inch.toFixed(1));
    const cm = this.inchToCm(inch);
    const unitMode = this.state().unitMode;
    if (unitMode === 'inch') return `${val}"`;
    if (unitMode === 'cm') return `${cm} cm`;
    return `${val}" / ${cm} cm`;
  }

  private fmtInches(inch: number): string {
    const val = Number.isInteger(inch) ? inch : Number(inch.toFixed(1));
    return `${val}"`;
  }

  private fmtLenShort(inch: number): string {
    const val = Number.isInteger(inch) ? inch : Number(inch.toFixed(1));
    const cm = this.inchToCm(inch);
    const unitMode = this.state().unitMode;
    if (unitMode === 'inch') return `${val}"`;
    if (unitMode === 'cm') return `${cm}cm`;
    return `${val}"`;
  }

  private randItem<T>(arr: T[]): T {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  private sampleZoneBoundary(zone: Zone): { x: number; y: number }[] {
    const pts: { x: number; y: number }[] = [];
    if (zone.type === 'rect') {
      const { x, y, w, h } = zone;
      const stepsX = Math.max(2, Math.ceil(w * 2));
      const stepsY = Math.max(2, Math.ceil(h * 2));
      for (let i = 0; i <= stepsX; i++) {
        const px = x + (w * i) / stepsX;
        pts.push({ x: px, y });
        pts.push({ x: px, y: y + h });
      }
      for (let i = 1; i < stepsY; i++) {
        const py = y + (h * i) / stepsY;
        pts.push({ x, y: py });
        pts.push({ x: x + w, y: py });
      }
    } else if (zone.type === 'semicircle') {
      const { cx, cy, r, edge } = zone;
      const steps = 48;
      let a0 = 0;
      let a1 = Math.PI;
      if (edge === 'top') { a0 = 0; a1 = Math.PI; }
      if (edge === 'bottom') { a0 = Math.PI; a1 = 2 * Math.PI; }
      if (edge === 'left') { a0 = -Math.PI / 2; a1 = Math.PI / 2; }
      if (edge === 'right') { a0 = Math.PI / 2; a1 = 1.5 * Math.PI; }
      for (let i = 0; i <= steps; i++) {
        const a = a0 + ((a1 - a0) * i) / steps;
        pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
      }
    } else if (zone.type === 'quartercircle') {
      const { cx, cy, r, corner } = zone;
      const steps = 32;
      let a0 = 0;
      let a1 = Math.PI / 2;
      if (corner === 'tl') { a0 = 0; a1 = Math.PI / 2; }
      if (corner === 'tr') { a0 = Math.PI / 2; a1 = Math.PI; }
      if (corner === 'br') { a0 = Math.PI; a1 = 1.5 * Math.PI; }
      if (corner === 'bl') { a0 = 1.5 * Math.PI; a1 = 2 * Math.PI; }
      for (let i = 0; i <= steps; i++) {
        const a = a0 + ((a1 - a0) * i) / steps;
        pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
      }
    } else if (zone.type === 'poly') {
      // Sample each edge of the polygon
      for (let i = 0; i < zone.points.length; i++) {
        const p1 = zone.points[i];
        const p2 = zone.points[(i + 1) % zone.points.length];
        const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
        const steps = Math.max(2, Math.ceil(dist * 2));
        for (let j = 0; j <= steps; j++) {
          const t = j / steps;
          pts.push({
            x: p1.x + (p2.x - p1.x) * t,
            y: p1.y + (p2.y - p1.y) * t
          });
        }
      }
    }
    return pts;
  }

  private computeZoneArea(zone: Zone): number {
    if (zone.type === 'rect') {
      return zone.w * zone.h;
    }
    if (zone.type === 'semicircle') {
      return 0.5 * Math.PI * zone.r * zone.r;
    }
    if (zone.type === 'quartercircle') {
      return 0.25 * Math.PI * zone.r * zone.r;
    }
    if (zone.type === 'poly') {
      // Use shoelace formula for polygon area
      let area = 0;
      const pts = zone.points;
      for (let i = 0; i < pts.length; i++) {
        const j = (i + 1) % pts.length;
        area += pts[i].x * pts[j].y;
        area -= pts[j].x * pts[i].y;
      }
      return Math.abs(area) / 2;
    }
    return 0;
  }

  private computePlayerArea(zones: Zone[]): number {
    const total = zones.reduce((sum, z) => sum + this.computeZoneArea(z), 0);
    return Math.round(total);
  }

  private computeFrontlineLength(player: number, zones: Zone[]): number {
    const step = 0.1;
    const epsilon = 1e-6;
    let length = 0;

    for (const zone of zones) {
      if (zone.player !== player) continue;

      const otherZones = zones.filter(candidate => candidate !== zone);
      for (const segment of this.sampleZonePerimeter(zone, step)) {
        const midpoint = {
          x: (segment.start.x + segment.end.x) / 2,
          y: (segment.start.y + segment.end.y) / 2,
        };

        if (
          midpoint.x <= epsilon ||
          midpoint.x >= BOARD_W - epsilon ||
          midpoint.y <= epsilon ||
          midpoint.y >= BOARD_H - epsilon ||
          otherZones.some(otherZone => this.isPointInZone(midpoint, otherZone))
        ) {
          continue;
        }

        length += Math.hypot(
          segment.end.x - segment.start.x,
          segment.end.y - segment.start.y,
        );
      }
    }

    return Math.round(length * 10) / 10;
  }

  private sampleZonePerimeter(
    zone: Zone,
    maxStep: number,
  ): Array<{ start: { x: number; y: number }; end: { x: number; y: number } }> {
    const segments: Array<{ start: { x: number; y: number }; end: { x: number; y: number } }> = [];

    const addLine = (start: { x: number; y: number }, end: { x: number; y: number }): void => {
      const distance = Math.hypot(end.x - start.x, end.y - start.y);
      const steps = Math.max(1, Math.ceil(distance / maxStep));
      let previous = start;

      for (let i = 1; i <= steps; i++) {
        const next = {
          x: start.x + ((end.x - start.x) * i) / steps,
          y: start.y + ((end.y - start.y) * i) / steps,
        };
        segments.push({ start: previous, end: next });
        previous = next;
      }
    };

    const addArc = (
      cx: number,
      cy: number,
      radius: number,
      startAngle: number,
      endAngle: number,
    ): { start: { x: number; y: number }; end: { x: number; y: number } } => {
      const arcLength = radius * Math.abs(endAngle - startAngle);
      const steps = Math.max(1, Math.ceil(arcLength / maxStep));
      const start = {
        x: cx + Math.cos(startAngle) * radius,
        y: cy + Math.sin(startAngle) * radius,
      };
      let previous = start;

      for (let i = 1; i <= steps; i++) {
        const angle = startAngle + ((endAngle - startAngle) * i) / steps;
        const next = {
          x: cx + Math.cos(angle) * radius,
          y: cy + Math.sin(angle) * radius,
        };
        segments.push({ start: previous, end: next });
        previous = next;
      }

      return { start, end: previous };
    };

    const addClosedPath = (points: Array<{ x: number; y: number }>): void => {
      for (let i = 0; i < points.length; i++) {
        addLine(points[i], points[(i + 1) % points.length]);
      }
    };

    if (zone.type === 'rect') {
      const { x, y, w, h } = zone;
      addClosedPath([
        { x, y },
        { x: x + w, y },
        { x: x + w, y: y + h },
        { x, y: y + h },
      ]);
    } else if (zone.type === 'poly') {
      addClosedPath(zone.points);
    } else if (zone.type === 'semicircle') {
      const angles = {
        top: [0, Math.PI],
        bottom: [Math.PI, 2 * Math.PI],
        left: [-Math.PI / 2, Math.PI / 2],
        right: [Math.PI / 2, 1.5 * Math.PI],
      }[zone.edge];
      const arc = addArc(zone.cx, zone.cy, zone.r, angles[0], angles[1]);
      addLine(arc.end, arc.start);
    } else {
      const angles = {
        tl: [0, Math.PI / 2],
        tr: [Math.PI / 2, Math.PI],
        br: [Math.PI, 1.5 * Math.PI],
        bl: [1.5 * Math.PI, 2 * Math.PI],
      }[zone.corner];
      const center = { x: zone.cx, y: zone.cy };
      const arc = addArc(zone.cx, zone.cy, zone.r, angles[0], angles[1]);
      addLine(center, arc.start);
      addLine(arc.end, center);
    }

    return segments;
  }

  private isPointInZone(point: { x: number; y: number }, zone: Zone): boolean {
    const epsilon = 1e-6;

    if (zone.type === 'rect') {
      return (
        point.x >= zone.x - epsilon &&
        point.x <= zone.x + zone.w + epsilon &&
        point.y >= zone.y - epsilon &&
        point.y <= zone.y + zone.h + epsilon
      );
    }

    if (zone.type === 'semicircle' || zone.type === 'quartercircle') {
      const dx = point.x - zone.cx;
      const dy = point.y - zone.cy;
      if (dx * dx + dy * dy > zone.r * zone.r + epsilon) return false;

      if (zone.type === 'semicircle') {
        if (zone.edge === 'top') return dy >= -epsilon;
        if (zone.edge === 'bottom') return dy <= epsilon;
        if (zone.edge === 'left') return dx >= -epsilon;
        return dx <= epsilon;
      }

      if (zone.corner === 'tl') return dx >= -epsilon && dy >= -epsilon;
      if (zone.corner === 'tr') return dx <= epsilon && dy >= -epsilon;
      if (zone.corner === 'br') return dx <= epsilon && dy <= epsilon;
      return dx >= -epsilon && dy <= epsilon;
    }

    let isInside = false;
    for (let i = 0, j = zone.points.length - 1; i < zone.points.length; j = i++) {
      const start = zone.points[j];
      const end = zone.points[i];
      if (this.isPointOnSegment(point, start, end, epsilon)) return true;

      const crossesRay = (start.y > point.y) !== (end.y > point.y);
      if (
        crossesRay &&
        point.x < start.x + ((point.y - start.y) * (end.x - start.x)) / (end.y - start.y)
      ) {
        isInside = !isInside;
      }
    }

    return isInside;
  }

  private isPointOnSegment(
    point: { x: number; y: number },
    start: { x: number; y: number },
    end: { x: number; y: number },
    epsilon: number,
  ): boolean {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const lengthSquared = dx * dx + dy * dy;
    if (lengthSquared === 0) return Math.hypot(point.x - start.x, point.y - start.y) <= epsilon;

    const projection = ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared;
    if (projection < -epsilon || projection > 1 + epsilon) return false;

    const cross = (point.x - start.x) * dy - (point.y - start.y) * dx;
    return Math.abs(cross) <= epsilon * Math.sqrt(lengthSquared);
  }

  private computeMinDistance(zones: Zone[]): DistanceInfo {
    let bestDist = Infinity;
    let pA: { x: number; y: number } | null = null;
    let pB: { x: number; y: number } | null = null;
    const sampled = zones.map(z => ({ player: z.player, pts: this.sampleZoneBoundary(z) }));

    // First pass: find the minimum distance
    for (let i = 0; i < sampled.length; i++) {
      for (let j = i + 1; j < sampled.length; j++) {
        if (sampled[i].player === sampled[j].player) continue;
        for (const a of sampled[i].pts) {
          for (const b of sampled[j].pts) {
            const d = Math.hypot(a.x - b.x, a.y - b.y);
            if (d < bestDist) {
              bestDist = d;
              pA = a;
              pB = b;
            }
          }
        }
      }
    }

    // Second pass: among all pairs at minimum distance, find the pair closest to center
    if (bestDist < Infinity) {
      const tolerance = 0.1; // Allow points within 0.1 inch of minimum distance
      const centerX = BOARD_W / 2;
      const centerY = BOARD_H / 2;
      let minCenterDist = Infinity;

      for (let i = 0; i < sampled.length; i++) {
        for (let j = i + 1; j < sampled.length; j++) {
          if (sampled[i].player === sampled[j].player) continue;
          for (const a of sampled[i].pts) {
            for (const b of sampled[j].pts) {
              const d = Math.hypot(a.x - b.x, a.y - b.y);
              if (Math.abs(d - bestDist) <= tolerance) {
                // This pair is at or very near the minimum distance
                const midX = (a.x + b.x) / 2;
                const midY = (a.y + b.y) / 2;
                const centerDist = Math.hypot(midX - centerX, midY - centerY);
                if (centerDist < minCenterDist) {
                  minCenterDist = centerDist;
                  pA = a;
                  pB = b;
                }
              }
            }
          }
        }
      }
    }

    const rounded = Math.round(bestDist * 10) / 10;
    return { dist: rounded, p1: pA, p2: pB };
  }

  private matchesTargetDistance(minDist: number, target: number, mode: string): boolean {
    if (minDist < 17.95 || minDist > 24.05) return false;
    if (mode === 'strict24') {
      return Math.abs(minDist - 24) <= 0.15;
    }
    if (mode === 'allow18') {
      return true;
    }
    if (target === 24) return Math.abs(minDist - 24) <= 0.15;
    return true;
  }

  private hasMinArea(zones: Zone[]): boolean {
    for (let p = 0; p < 2; p++) {
      const pZones = zones.filter(z => z.player === p);
      if (this.computePlayerArea(pZones) < MIN_AREA_SQIN) return false;
    }
    return true;
  }

  private zoneToSvgPath(z: Zone): string {
    if (z.type === 'rect') {
      const x = z.x * SCALE;
      const y = z.y * SCALE;
      const w = z.w * SCALE;
      const h = z.h * SCALE;
      return `M ${x} ${y} h ${w} v ${h} h ${-w} Z`;
    }
    if (z.type === 'semicircle') {
      const cx = z.cx * SCALE;
      const cy = z.cy * SCALE;
      const r = z.r * SCALE;
      if (z.edge === 'top') return `M ${cx - r} ${cy} A ${r} ${r} 0 0 0 ${cx + r} ${cy} Z`;
      if (z.edge === 'bottom') return `M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy} Z`;
      if (z.edge === 'left') return `M ${cx} ${cy - r} A ${r} ${r} 0 0 1 ${cx} ${cy + r} Z`;
      if (z.edge === 'right') return `M ${cx} ${cy - r} A ${r} ${r} 0 0 0 ${cx} ${cy + r} Z`;
    }
    if (z.type === 'quartercircle') {
      const cx = z.cx * SCALE;
      const cy = z.cy * SCALE;
      const r = z.r * SCALE;
      if (z.corner === 'tl') return `M ${cx} ${cy} L ${cx + r} ${cy} A ${r} ${r} 0 0 1 ${cx} ${cy + r} Z`;
      if (z.corner === 'tr') return `M ${cx} ${cy} L ${cx} ${cy + r} A ${r} ${r} 0 0 1 ${cx - r} ${cy} Z`;
      if (z.corner === 'br') return `M ${cx} ${cy} L ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx} ${cy - r} Z`;
      if (z.corner === 'bl') return `M ${cx} ${cy} L ${cx} ${cy - r} A ${r} ${r} 0 0 1 ${cx + r} ${cy} Z`;
    }
    if (z.type === 'poly') {
      const points = z.points.map(p => `${p.x * SCALE},${p.y * SCALE}`).join(' ');
      return `M ${z.points[0].x * SCALE} ${z.points[0].y * SCALE} ` +
        z.points.slice(1).map(p => `L ${p.x * SCALE} ${p.y * SCALE}`).join(' ') + ' Z';
    }
    return '';
  }

  private getZoneLabelCenter(z: Zone): { x: number; y: number } {
    if (z.type === 'rect') {
      return { x: (z.x + z.w / 2) * SCALE, y: (z.y + z.h / 2) * SCALE };
    }
    if (z.type === 'semicircle') {
      const off = z.r * 0.45 * SCALE;
      if (z.edge === 'top') return { x: z.cx * SCALE, y: z.cy * SCALE + off };
      if (z.edge === 'bottom') return { x: z.cx * SCALE, y: z.cy * SCALE - off };
      if (z.edge === 'left') return { x: z.cx * SCALE + off, y: z.cy * SCALE };
      if (z.edge === 'right') return { x: z.cx * SCALE - off, y: z.cy * SCALE };
    }
    if (z.type === 'quartercircle') {
      const off = z.r * 0.38 * SCALE;
      if (z.corner === 'tl') return { x: z.cx * SCALE + off, y: z.cy * SCALE + off };
      if (z.corner === 'tr') return { x: z.cx * SCALE - off, y: z.cy * SCALE + off };
      if (z.corner === 'br') return { x: z.cx * SCALE - off, y: z.cy * SCALE - off };
      if (z.corner === 'bl') return { x: z.cx * SCALE + off, y: z.cy * SCALE - off };
    }
    if (z.type === 'poly') {
      // Return geometric center (centroid) of polygon
      const cx = z.points.reduce((sum, p) => sum + p.x, 0) / z.points.length;
      const cy = z.points.reduce((sum, p) => sum + p.y, 0) / z.points.length;
      return { x: cx * SCALE, y: cy * SCALE };
    }
    return { x: 0, y: 0 };
  }

  private buildArchetypes(): Scenario[] {
    return this.loadScenariosFromJson();
  }

  private loadScenariosFromJson(): Scenario[] {
    const list: Scenario[] = [];
    const scenarios = scenariosJson.scenarios as any;

    if (!scenarios || !Array.isArray(scenarios)) {
      console.error('No scenarios found in deployment-scenarios.json');
      return list;
    }

    for (const jsonScenario of scenarios) {
      list.push({
        title: jsonScenario.title,
        desc: jsonScenario.description,
        shape: jsonScenario.shape as 'rect' | 'round' | 'mixed',
        isSplit: jsonScenario.isSplit,
        variantCount: jsonScenario.variants.length,
        make: () => {
          // Pick a random variant
          const variant = this.randItem(jsonScenario.variants) as any;
          // Convert JSON zones to typed zones with labels
          return variant.zones.map((jsonZone: any) => this.convertJsonZone(jsonZone));
        },
        makeWithVariant: () => {
          // Pick a random variant and track its index
          const variantIndex = Math.floor(Math.random() * jsonScenario.variants.length);
          const variant = jsonScenario.variants[variantIndex] as any;
          const zones = variant.zones.map((jsonZone: any) => this.convertJsonZone(jsonZone));
          return { zones, variantNumber: variantIndex + 1 }; // 1-indexed for display
        },
        makeSpecificVariant: (variantIndex: number) => {
          const variant = jsonScenario.variants[variantIndex] as any;
          return variant.zones.map((jsonZone: any) => this.convertJsonZone(jsonZone));
        }
      });
    }

    return list;
  }

  private convertJsonZone(jsonZone: any): Zone {
    const zone = { ...jsonZone };

    // Add label based on zone type
    if (zone.type === 'rect') {
      zone.label = `${this.fmtLenShort(zone.w)} × ${this.fmtLenShort(zone.h)}`;
    } else if (zone.type === 'semicircle' || zone.type === 'quartercircle') {
      zone.label = `R ${this.fmtLenShort(zone.r)}`;
    } else if (zone.type === 'poly') {
      // For polygons, use a generic label or calculate dimensions
      if (zone.points.length === 3) {
        zone.label = `Δ ${zone.points.length} pts`;
      } else if (zone.points.length === 4) {
        zone.label = `${zone.points.length} pts`;
      } else {
        zone.label = `${zone.points.length} pts`;
      }
    }

    return zone as Zone;
  }

}
