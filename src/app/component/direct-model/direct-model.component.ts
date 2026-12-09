import { AfterViewInit, Component, ElementRef, EventEmitter, effect, Input, NgZone, OnChanges, OnDestroy, Output, ViewChild } from '@angular/core';
import { tableViewRotation } from '@udonarium/table-view-rotation';
import { Subscription } from 'rxjs';
import { EventSystem } from '@udonarium/core/system';
import { ResourceTier } from '@udonarium/core/file-storage/resource-policy';
import { modelAssets } from '@udonarium/terrain-model/model-assets';
import { DeviceResourceProfileService } from 'service/device-resource-profile.service';
import { FolderMediaHydrator } from 'service/folder-media-hydrator';
import type { acquireModel } from '@udonarium/terrain-model/model-renderer';

@Component({
  selector: 'app-direct-model',
  standalone: true,
  template: '<canvas #surface aria-hidden="true" [style.width.px]="span" [style.height.px]="span" [style.transform]="transform"></canvas>',
  styles: [':host{position:absolute;inset:0;pointer-events:none;transform-style:preserve-3d}canvas{position:absolute;left:50%;top:50%;pointer-events:none;visibility:hidden}']
})
export class DirectModelComponent implements OnChanges, AfterViewInit, OnDestroy {
  @Input() id = '';
  @Input() width = 1;
  @Input() height = 1;
  @Input() depth = 1;
  @Input() altitude = 0;
  @Input() facing = 0;
  @Input() appearanceTransform: string | null = null;
  get yaw(): number { return tableViewRotation().z + this.facing; }
  get pitch(): number { return tableViewRotation().x; }
  @Output() readyChange = new EventEmitter<boolean>(true);
  @ViewChild('surface') surface: ElementRef<HTMLCanvasElement>;
  get span(): number { return Math.max(1, Math.hypot(this.width, this.height, this.depth)); }
  get transform(): string {
    return 'translate(-50%, -50%) translateZ(' + (this.altitude + this.height / 2) + 'px) rotateZ(' + -this.yaw + 'deg) rotateX(' + -this.pitch + 'deg) rotateY(' + -tableViewRotation().y + 'deg)' + (this.appearanceTransform ? ' ' + this.appearanceTransform : '');
  }

  private instance?: Awaited<ReturnType<typeof acquireModel>>;
  private tier: ResourceTier;
  private binding = '';
  private generation = 0;
  private unwatch?: () => void;
  private observer: IntersectionObserver;
  private subscription: Subscription;
  private visible = false;
  private loadVisible?: () => Promise<void>;
  private ready = false;
  private frame = 0;
  private last = 0;

  constructor(private profile: DeviceResourceProfileService, private zone: NgZone) {
    effect(() => { tableViewRotation(); this.schedule(); });
  }
  ngAfterViewInit(): void {
    this.observer = new IntersectionObserver(([entry]) => {
      this.visible = entry.isIntersecting;
      if (this.visible) { void this.loadVisible?.(); this.schedule(); }
    });
    this.observer.observe(this.surface.nativeElement);
    this.subscription = this.profile.policy$.subscribe(policy => { this.tier = policy.tier; this.bind(); });
  }
  ngOnChanges(): void { if (this.surface) this.bind(); }
  ngOnDestroy(): void {
    this.subscription?.unsubscribe();
    this.observer?.disconnect();
    this.reset();
  }
  private reset(): void {
    this.generation++;
    EventSystem.unregister(this);
    this.unwatch?.();
    this.unwatch = undefined;
    this.instance?.release();
    this.instance = undefined;
    this.loadVisible = undefined;
    this.setReady(false);
    cancelAnimationFrame(this.frame);
    this.frame = this.last = 0;
  }
  private setReady(value: boolean): void {
    if (this.surface) this.surface.nativeElement.style.visibility = value ? 'visible' : 'hidden';
    if (this.ready === value) return;
    this.ready = value;
    this.zone.run(() => this.readyChange.emit(value));
  }
  private bind(): void {
    const id = this.tier && this.tier !== 'low' ? this.id : '';
    if (id === this.binding) { this.schedule(); return; }
    this.reset();
    this.binding = id;
    if (!id) return;
    const generation = this.generation;
    let loading = false;
    const load = async () => {
      const file = modelAssets.get(id);
      if (!this.visible || loading || !file || this.instance || generation !== this.generation) return;
      loading = true;
      try {
        const { acquireModel } = await import('@udonarium/terrain-model/model-renderer');
        const instance = await acquireModel(id, file);
        if (generation !== this.generation) { instance.release(); return; }
        this.instance = instance;
        this.schedule();
      } catch { if (generation === this.generation) this.setReady(false); }
      finally { loading = false; }
    };
    this.loadVisible = load;
    EventSystem.register(this).on('MODEL_AVAILABLE/' + id, () => void load());
    this.unwatch = modelAssets.watch(id);
    if (!modelAssets.get(id)) void FolderMediaHydrator.instance.hydrateModel(id).catch(() => {});
    void load();
  }
  private schedule(): void {
    if (this.frame || !this.instance || !this.visible) return;
    this.zone.runOutsideAngular(() => { this.frame = requestAnimationFrame(now => this.draw(now)); });
  }
  private draw(now: number): void {
    this.frame = 0;
    if (!this.visible || !this.instance) return;
    const high = this.tier === 'high';
    const interval = 1000 / (high ? 30 : 12);
    if (this.last && this.instance.mixer && now - this.last < interval) { this.schedule(); return; }
    const pixels = Math.max(16, Math.min(high ? 768 : 384, Math.ceil(this.span * (high ? Math.min(2, devicePixelRatio) : 1))));
    try {
      this.instance.draw(this.surface.nativeElement, this.width, this.height, this.depth, this.pitch, this.yaw, pixels,
        this.last ? Math.min((now - this.last) / 1000, 0.25) : 0, tableViewRotation().y);
      this.last = now;
      this.setReady(true);
      if (this.instance.mixer) this.schedule();
    } catch { this.instance.release(); this.instance = undefined; this.setReady(false); }
  }
}
