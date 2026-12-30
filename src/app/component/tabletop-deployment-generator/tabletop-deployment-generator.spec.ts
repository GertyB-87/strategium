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
});
