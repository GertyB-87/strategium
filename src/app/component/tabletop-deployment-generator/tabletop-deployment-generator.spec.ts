import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { TabletopDeploymentGeneratorComponent } from './tabletop-deployment-generator';

describe('TabletopDeploymentGeneratorComponent', () => {
  let component: TabletopDeploymentGeneratorComponent;
  let fixture: ComponentFixture<TabletopDeploymentGeneratorComponent>;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [TabletopDeploymentGeneratorComponent],
      providers: [provideRouter([])],
    })
    .compileComponents();

    fixture = TestBed.createComponent(TabletopDeploymentGeneratorComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should generate a scenario on initialization', () => {
    expect(component.state().currentScenario).toBeTruthy();
  });

  it('should save state to localStorage', () => {
    component.generateScenario();
    const saved = localStorage.getItem('deploymentGenerator');
    expect(saved).toBeTruthy();
  });

  it('should regenerate from the portrait Create New Map button', () => {
    const regenerate = vi.spyOn(component, 'clearAndGenerate');
    const button: HTMLButtonElement | null = fixture.nativeElement.querySelector('.keyboard-hint');

    expect(button?.querySelector('.create-map-label')?.textContent?.trim()).toBe('Create New Map');
    button?.click();

    expect(regenerate).toHaveBeenCalledOnce();
  });

  it('should calculate unclaimed area and exposed frontline lengths', () => {
    const zones = [
      { player: 0, type: 'rect' as const, label: '', x: 0, y: 0, w: 24, h: 12 },
      { player: 0, type: 'rect' as const, label: '', x: 24, y: 0, w: 24, h: 12 },
      { player: 1, type: 'rect' as const, label: '', x: 0, y: 36, w: 72, h: 12 },
    ];

    component.state.update(state => ({
      ...state,
      currentScenario: {
        arch: { title: 'Test', desc: '', shape: 'rect', make: () => zones },
        zones,
        distInfo: { dist: 24, p1: null, p2: null },
      },
    }));

    expect(component.battlefieldMetrics()).toEqual({
      noMansLandArea: 2016,
      player1Frontline: '60"',
      player2Frontline: '72"',
    });
  });

  it('should measure curved frontline edges without counting their board-edge diameter', () => {
    const zones = [
      { player: 0, type: 'semicircle' as const, label: '', cx: 36, cy: 0, r: 12, edge: 'top' as const },
    ];

    component.state.update(state => ({
      ...state,
      currentScenario: {
        arch: { title: 'Test', desc: '', shape: 'round', make: () => zones },
        zones,
        distInfo: { dist: 24, p1: null, p2: null },
      },
    }));

    expect(component.battlefieldMetrics()).toEqual({
      noMansLandArea: 3230,
      player1Frontline: '37.7"',
      player2Frontline: '0"',
    });
  });
});
