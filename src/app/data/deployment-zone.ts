export type ShapeType = 'rect' | 'semicircle' | 'quartercircle' | 'poly';
export type EdgeType = 'top' | 'bottom' | 'left' | 'right';
export type CornerType = 'tl' | 'tr' | 'br' | 'bl';

export interface DeploymentZone {
  player: number;
  type: ShapeType;
  label: string;
}

export interface RectZone extends DeploymentZone {
  type: 'rect';
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SemicircleZone extends DeploymentZone {
  type: 'semicircle';
  cx: number;
  cy: number;
  r: number;
  edge: EdgeType;
}

export interface QuartercircleZone extends DeploymentZone {
  type: 'quartercircle';
  cx: number;
  cy: number;
  r: number;
  corner: CornerType;
}

export interface PolyZone extends DeploymentZone {
  type: 'poly';
  points: { x: number; y: number }[];
}

export type Zone = RectZone | SemicircleZone | QuartercircleZone | PolyZone;

export interface DistanceInfo {
  dist: number;
  p1: { x: number; y: number } | null;
  p2: { x: number; y: number } | null;
}

export interface Scenario {
  title: string;
  desc: string;
  shape: 'rect' | 'round' | 'mixed';
  isSplit?: boolean;
  variantCount?: number;
  make: () => Zone[];
  makeWithVariant?: () => { zones: Zone[]; variantNumber: number };
  makeSpecificVariant?: (variantIndex: number) => Zone[];
}

export interface GeneratedScenario {
  arch: Scenario;
  zones: Zone[];
  distInfo: DistanceInfo;
  variantNumber?: number;
}

export interface DeploymentGeneratorState {
  distanceMode: 'mostly24' | 'strict24' | 'allow18';
  shapeMode: 'mixed' | 'rect' | 'round';
  allowSplit: boolean;
  alternateZones: boolean;
  alternatePattern: 'checkerboard' | 'diagonal';
  unitMode: 'inch' | 'cm' | 'both';
  grid6: boolean;
  grid12: boolean;
  grid24: boolean;
  currentScenario: GeneratedScenario | null;
  lastScenarioTitle?: string;
}

export function getDefaultDeploymentState(): DeploymentGeneratorState {
  return {
    distanceMode: 'mostly24',
    shapeMode: 'mixed',
    allowSplit: true,
    alternateZones: false,
    alternatePattern: 'checkerboard',
    unitMode: 'both',
    grid6: true,
    grid12: true,
    grid24: true,
    currentScenario: null,
  };
}

export function restoreDeploymentState(data: unknown): DeploymentGeneratorState | null {
  if (!data || typeof data !== 'object') return null;
  const state = data as Partial<DeploymentGeneratorState>;

  return {
    distanceMode: ['mostly24', 'strict24', 'allow18'].includes(state.distanceMode ?? '')
      ? (state.distanceMode as DeploymentGeneratorState['distanceMode'])
      : 'mostly24',
    shapeMode: ['mixed', 'rect', 'round'].includes(state.shapeMode ?? '')
      ? (state.shapeMode as DeploymentGeneratorState['shapeMode'])
      : 'mixed',
    allowSplit: typeof state.allowSplit === 'boolean' ? state.allowSplit : true,
    alternateZones: typeof state.alternateZones === 'boolean' ? state.alternateZones : false,
    alternatePattern: ['checkerboard', 'diagonal'].includes(state.alternatePattern ?? '')
      ? (state.alternatePattern as DeploymentGeneratorState['alternatePattern'])
      : 'checkerboard',
    unitMode: ['inch', 'cm', 'both'].includes(state.unitMode ?? '')
      ? (state.unitMode as DeploymentGeneratorState['unitMode'])
      : 'both',
    grid6: typeof state.grid6 === 'boolean' ? state.grid6 : true,
    grid12: typeof state.grid12 === 'boolean' ? state.grid12 : true,
    grid24: typeof state.grid24 === 'boolean' ? state.grid24 : true,
    currentScenario: state.currentScenario ?? null,
  };
}
