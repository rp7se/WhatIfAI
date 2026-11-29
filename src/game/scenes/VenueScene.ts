import { simText } from "../../i18n/simulation";
import type { CausalEvent } from "../../types/causality";
import { worldZones } from "../../simulation/engine/topology";
import { zh } from "../../i18n/zh";
import Phaser from "phaser";
import {
  CELL,
  COLS,
  ROWS,
  WIDTH,
  HEIGHT,
  center,
  isObstacle,
  zoneAt, indoorDesk, outdoorDesk, extraDesk,
} from "../maps/venue";
import { SpriteAdapter, type SpriteManifest } from "../sprites/SpriteAdapter";
import {
  EnvironmentAdapter,
  type EnvironmentManifest,
} from "../maps/EnvironmentAdapter";
import { RendererMeter, type RendererStats } from "./RendererStats";
import type { Agent, Snapshot } from "../../types/simulation";
import type { SimulationTimingSummary } from '../../simulation/runtime/PlaybackClock';
import {routeAt} from '../../services/presentation/simulationView';
import type {FrameCost} from '../display/FrameAudit';
export type SceneOptions = {
  source: () => Snapshot;
  focus?: () => CausalEvent | null;
  routes: () => boolean;
  onSelect?: (id: string) => void;
  layout?: "standard" | "narrow";
  manifest?: SpriteManifest;
  environment?: EnvironmentManifest;
  onAssetError?: (message: string) => void;
  onStats?: (stats: RendererStats) => void;
  onReady?: () => void;
  onInspect?: (target: {kind:'zone'|'station';id:string}) => void;
  selected?: () => string | null;
  follow?: () => boolean;
  simulationCost?: () => number;
  simulationTimings?: () => SimulationTimingSummary;
  showPending?: () => boolean;
  paused?: () => boolean|undefined;
  view?:()=> 'overview'|'flows'|'distribution';
  onEventSelect?:(event:CausalEvent)=>void;
  onFrame?:(now:number,cost:FrameCost)=>void;
};
export class VenueScene extends Phaser.Scene {
  private sprites = new Map<string, Phaser.GameObjects.Sprite>();
  private badges = new Map<string, Phaser.GameObjects.Text>();
  private paths!: Phaser.GameObjects.Graphics;
  private weather!: Phaser.GameObjects.Graphics;
  private heat!: Phaser.GameObjects.Graphics;
  private markers!: Phaser.GameObjects.Graphics;
  private rainLabel!: Phaser.GameObjects.Text;
  private selected: string | null = null;
  private options: SceneOptions;
  private meter = new RendererMeter();
  private lastSimTime = -1;
  private focusOverlay!: Phaser.GameObjects.Graphics;
  private focusId: string | null = null;
  private stateOverlay!: Phaser.GameObjects.Graphics;
  private eventLabel!: Phaser.GameObjects.Text;
  private lastEventId: string | null = null;
  private eventPulseAt = 0;
  private zoneCounters = new Map<string, Phaser.GameObjects.Text>();
  private zoneDefinitions: ReturnType<typeof worldZones> = [];
  private changedAt = 0;
  private frameCost=0;
  private frameVisible=0;
  private frameMoving=0;
  private frameAnimations=0;
  private renderingBegan:number|null=null;
  private firstFrameReady=false;
  private redrawPaths=true;
  private lastPathSignature='';
  private dragging=false;
  private dragX=0;
  private dragY=0;
  constructor(options: SceneOptions) {
    super("venue");
    this.options = options;
  }
  preload() {
    this.load.on("loaderror", (file: Phaser.Loader.File) =>
      this.options.onAssetError?.(`Asset load failed: ${file.key}`),
    );
    SpriteAdapter.preload(this, this.options.manifest);
    EnvironmentAdapter.preload(this, this.options.environment);
  }
  create() {
    this.zoneDefinitions = worldZones(this.options.layout ?? "standard");
    this.drawEnvironment();
    this.cameras.main.setBounds(0, 0, WIDTH, HEIGHT);
    this.focusOverlay = this.add.graphics().setDepth(880);
    this.stateOverlay = this.add.graphics().setDepth(875);
    this.eventLabel = this.add
      .text(WIDTH / 2, 76, "", {
        fontFamily: "Arial",
        fontSize: 13,
        color: "#eff5ff",
        backgroundColor: "#243e60",
        padding: { x: 10, y: 6 },
      })
      .setOrigin(0.5, 0)
      .setDepth(905)
      .setVisible(false);
    this.eventLabel.setInteractive({useHandCursor:true}).on('pointerup',()=>{const event=this.options.source().causalEvents.at(-1);if(event)this.options.onEventSelect?.(event);});
    for (const [id, x, y] of [
      ["Outdoor", 36, 177],
      ["Check-in", 342, 194],
      ["Main hall", 664, 60],
      ["Catering", 386, 70],
    ] as [string, number, number][]) {
      this.zoneCounters.set(
        id,
        this.add
          .text(x, y, "", {
            fontFamily: "Arial",
            fontSize: 11,
            color: "#e0e7ef",
            backgroundColor: "#263844",
            padding: { x: 4, y: 2 },
          })
          .setDepth(704),
      );
    }
    this.heat = this.add.graphics().setDepth(1);
    this.paths = this.add.graphics().setDepth(800);
    this.markers = this.add.graphics().setDepth(850);
    this.weather = this.add.graphics().setDepth(900);
    this.rainLabel = this.add
      .text(35, 603, zh.canvas.rain, {
        fontFamily: "Arial",
        fontSize: 12,
        color: "#9ad6ee",
        backgroundColor: "#16313b",
        padding: { x: 5, y: 3 },
      })
      .setDepth(901)
      .setVisible(false);
    SpriteAdapter.create(this, this.options.manifest, (message) =>
      this.options.onAssetError?.(message),
    );
    this.input.on('wheel', (_pointer:Phaser.Input.Pointer,_over:unknown, _dx:number,dy:number)=>this.zoomBy(dy>0?.9:1.1));
    this.input.on('pointerdown',(p:Phaser.Input.Pointer)=>{this.dragging=true;this.dragX=p.x;this.dragY=p.y;});
    this.input.on('pointermove',(p:Phaser.Input.Pointer)=>{if(this.dragging&&p.isDown){this.cameras.main.scrollX-=(p.x-this.dragX)/this.cameras.main.zoom;this.cameras.main.scrollY-=(p.y-this.dragY)/this.cameras.main.zoom;this.dragX=p.x;this.dragY=p.y;}});
    this.input.on('pointerup',(p:Phaser.Input.Pointer,over:Phaser.GameObjects.GameObject[])=>{this.dragging=false;if(p.getDistance()>6||over.length)return;const point=this.cameras.main.getWorldPoint(p.x,p.y);if(this.options.routes()){const agents=this.options.source().agents.filter(a=>a.id===this.selected||a.role==='attendee'&&Number(a.id.slice(1))%35===0),id=routeAt(agents,{x:point.x/CELL-.5,y:point.y/CELL-.5});if(id){this.selected=id;this.options.onSelect?.(id);return;}}for(const [id,desk] of [['indoor',indoorDesk],['outdoor',outdoorDesk],['extra',extraDesk]] as const){const art=id==='indoor'?{x:450,y:280}:id==='outdoor'?{x:170,y:260}:{x:550,y:280};if(Math.hypot(point.x-(desk.x+.5)*CELL,point.y-(desk.y+.5)*CELL)<30||Math.abs(point.x-art.x)<=24&&point.y>=art.y-54&&point.y<=art.y+8){this.options.onInspect?.({kind:'station',id});return;}}this.options.onInspect?.({kind:'zone',id:zoneAt({x:Math.floor(point.x/CELL),y:Math.floor(point.y/CELL)})});});
    this.input.on('pointerupoutside',()=>{this.dragging=false;});
    this.game.events.on(Phaser.Core.Events.POST_RENDER,this.measureFrame,this);
    this.game.events.on(Phaser.Core.Events.PRE_RENDER,this.beginRender,this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN,()=>{this.game.events.off(Phaser.Core.Events.POST_RENDER,this.measureFrame,this);this.game.events.off(Phaser.Core.Events.PRE_RENDER,this.beginRender,this);});
  }
  fitScene(){this.cameras.main.stopFollow();this.cameras.main.setZoom(1);this.cameras.main.centerOn(WIDTH/2,HEIGHT/2);}
  zoomBy(factor:number){this.cameras.main.setZoom(Phaser.Math.Clamp(this.cameras.main.zoom*factor,.7,3));}
  restartMeasurement(){this.meter=new RendererMeter();}
  private beginRender(){this.renderingBegan=performance.now();}
  private measureFrame(){
    const s=this.options.source();
    const now=performance.now();
    this.options.onFrame?.(now,{updateMs:this.frameCost,renderSubmitMs:this.renderingBegan===null?null:now-this.renderingBegan,agents:s.agents.length,sprites:this.sprites.size,moving:this.frameMoving,animations:this.frameAnimations});
    const expected=this.options.showPending?.()&&s.time===0?s.agents.length:1;
    if(!this.firstFrameReady&&this.sprites.size===s.agents.length&&this.frameVisible>=expected){
      this.firstFrameReady=true;
      this.options.onReady?.();
    }
    const stats=this.meter.sample(performance.now(),this.frameCost,this.frameVisible,this.frameMoving,'render',s.time,s.agents.length,this.frameAnimations,this.options.simulationCost?.()??0,this.options.simulationTimings?.());
    if(stats)this.options.onStats?.(stats);
  }
  private drawEnvironment() {
    const ready = EnvironmentAdapter.valid(this, this.options.environment);
    if (this.options.environment && !ready)
      this.options.onAssetError?.(
        "Environment pack failed validation. Using the original schematic venue.",
      );
    const g = this.add.graphics().setDepth(-5);
    if (ready) {
      const floor = (x: number, y: number, w: number, h: number, id: string) =>
        this.add
          .tileSprite(x, y, w, h, `office-${id}`)
          .setOrigin(0)
          .setTileScale(CELL / 16)
          .setDepth(-10);
      floor(0, 0, 300, HEIGHT, "floor_tile");
      floor(300, 0, 300, HEIGHT, "floor_carpet");
      floor(600, 0, WIDTH - 600, HEIGHT, "floor_wood");
    } else {
      g.fillStyle(0x253a32);
      g.fillRect(0, 0, 300, HEIGHT);
      g.fillStyle(0x222e30);
      g.fillRect(300, 0, WIDTH - 300, HEIGHT);
    }
    for (let x = 0; x < COLS; x++)
      for (let y = 0; y < ROWS; y++) {
        const wall = x === 0 || x === 47 || y === 0 || y === 31 || x === 15;
        const blocked =
          isObstacle({ x, y }) ||
          (this.options.layout === "narrow" &&
            x === 15 &&
            y >= 16 &&
            y <= 21 &&
            (y < 18 || y > 20));
        if (!blocked) continue;
        if (ready && wall) {
          const id =
            y === 0
              ? "wall_cap_top"
              : x === 0
                ? "wall_cap_left"
                : x === 47
                  ? "wall_cap_right"
                  : "wall_lower";
          this.add
            .image((x + 0.5) * CELL, (y + 0.5) * CELL, `office-${id}`)
            .setScale(CELL / 16)
            .setDepth(-3);
        } else if (!ready) {
          g.fillStyle(wall ? 0x61716d : 0x607a68);
          g.fillRoundedRect(x * CELL + 1, y * CELL + 1, 18, 18, 3);
        }
      }
    if (ready) {
      const object = (id: string, x: number, y: number) =>
        EnvironmentAdapter.image(this, id, x, y, CELL / 16);
      object("desk_monitor", 450, 280);
      object("desk_monitor", 550, 280);
      object("desk_monitor", 170, 260);
      for (let x = 18; x <= 26; x += 2)
        object("coffee_table", (x + 1) * CELL, 100);
      for (let x = 34; x <= 42; x += 2) object("desk", (x + 1) * CELL, 120);
      object("box_stack", 890, 120);
      for (let y = 9; y <= 19; y += 3)
        for (let x = 33; x <= 45; x += 4)
          object("chair_office_down", (x + 0.5) * CELL, (y + 1) * CELL);
      for (const y of [7, 10, 24]) object("plant_big", 310, (y + 1) * CELL);
    }
    // These overlays describe simulated operational state; they are not part of the original artwork.
    g.fillStyle(0x18523a, 0.93);
    g.fillRect(320, 540, 600, 60);
    g.lineStyle(1, 0x9ed9ad, 0.45);
    for (let x = 325; x < 915; x += 24) g.lineBetween(x, 595, x + 30, 545);
    g.fillStyle(0x18362d);
    g.fillRoundedRect(390, 558, 455, 26, 5);
    const label = (
      x: number,
      y: number,
      text: string,
      color = "#e4ebdf",
      size = 12,
    ) =>
      this.add
        .text(x, y, text, {
          fontFamily: "Arial",
          fontSize: size,
          color,
          backgroundColor: "#20332ee8",
          padding: { x: 5, y: 4 },
          letterSpacing: 1,
        })
        .setDepth(700);
    label(36, 145, zh.canvas.outdoor);
    label(342, 162, zh.canvas.indoor);
    label(664, 30, zh.canvas.hall);
    label(684, 76, zh.canvas.forum);
    label(386, 38, zh.canvas.catering);
    label(410, 561, zh.canvas.access, "#b9e7be", 13);
    label(38, 212, zh.canvas.deskOutdoor);
    label(395, 210, zh.canvas.deskA);
    label(503, 210, zh.canvas.deskB);
    label(258, 441, zh.canvas.entry, "#d5f8b0");
    label(842, 545, '紧急出口 →', '#c5efd4', 12);
  }
  update(time: number, delta: number) {
    const began = performance.now(),
      s = this.options.source();
    if (!s) return;
    if(s.time<this.lastSimTime)this.meter=new RendererMeter();
    if(this.options.selected)this.selected=this.options.selected();
    const pathSignature=`${s.time}:${this.selected}:${this.options.routes()}`;
    this.redrawPaths=pathSignature!==this.lastPathSignature;
    this.lastPathSignature=pathSignature;
    const latest = s.causalEvents.at(-1);
    if (latest && latest.eventId !== this.lastEventId) {
      this.lastEventId = latest.eventId;
      if (latest.occurredAt > this.lastSimTime) {
        this.eventPulseAt = began;
        this.eventLabel.setText(simText.eventTypes[latest.eventType]);
      }
    }
    this.stateOverlay.clear();
    const pulse = Math.max(0, 1 - (began - this.eventPulseAt) / 1600);
    this.eventLabel.setVisible(pulse > 0).setAlpha(pulse);
    if (latest && pulse > 0) {
      for (const zone of this.zoneDefinitions.filter((z) =>
        latest.affectedZones.includes(z.id),
      )) {
        const xs = zone.cells.map((p) => p.x),
          ys = zone.cells.map((p) => p.y);
        this.stateOverlay.lineStyle(2, 0xf2bc67, pulse * 0.8);
        this.stateOverlay.strokeRect(
          Math.min(...xs) * CELL,
          Math.min(...ys) * CELL,
          (Math.max(...xs) - Math.min(...xs) + 1) * CELL,
          (Math.max(...ys) - Math.min(...ys) + 1) * CELL,
        );
      }
    }
    for (const p of s.dynamicObstacles) {
      this.stateOverlay
        .fillStyle(0x687386, 0.9)
        .fillRect(p.x * CELL, p.y * CELL, CELL, CELL)
        .lineStyle(2, 0xcbd5e1, 0.9);
      this.stateOverlay.lineBetween(
        p.x * CELL,
        p.y * CELL,
        (p.x + 1) * CELL,
        (p.y + 1) * CELL,
      );
    }
    for (const [zone, label] of this.zoneCounters) {
      const text = `${s.metrics.zonePopulation[zone] ?? 0} 人 · 参与者 ${s.metrics.zoneOccupancy[zone] ?? 0}`;
      if (label.text !== text) label.setText(text);
    }

    if (s.time !== this.lastSimTime) {
      this.lastSimTime = s.time;
      this.changedAt = began;
    }
    const frozen = s.halted || (this.options.paused?.() ?? began - this.changedAt > 300);
    const focus = this.options.focus?.() ?? null;
    if ((focus?.eventId ?? null) !== this.focusId) {
      this.focusId = focus?.eventId ?? null;
      this.focusOverlay.clear();
      if (focus) {
        const zones = this.zoneDefinitions.filter((z) =>
          focus.affectedZones.includes(z.id),
        );
        const cells = zones.flatMap((z) => z.cells);
        if (cells.length) {
          const xs = cells.map((p) => p.x),
            ys = cells.map((p) => p.y);
          const x = Math.min(...xs) * CELL,
            y = Math.min(...ys) * CELL,
            w = (Math.max(...xs) - Math.min(...xs) + 1) * CELL,
            h = (Math.max(...ys) - Math.min(...ys) + 1) * CELL;
          this.focusOverlay
            .fillStyle(0x6a9cda, 0.13)
            .fillRect(x, y, w, h)
            .lineStyle(3, 0x81b4f4, 1)
            .strokeRect(x, y, w, h);
          this.cameras.main.zoomTo(1.15, 250);
          this.cameras.main.pan(x + w / 2, y + h / 2, 250);
        }
      } else {
        this.cameras.main.zoomTo(1, 250);
        this.cameras.main.pan(WIDTH / 2, HEIGHT / 2, 250);
      }
    }

    if(this.redrawPaths)this.paths.clear();
    this.markers.clear();
    this.heat.clear();
    this.weather.clear();
    this.rainLabel.setVisible(s.rain);
    if(this.options.view?.()==='distribution'){
      const maximum=Math.max(1,...Object.values(s.metrics.zonePopulation));
      for(const z of this.zoneDefinitions){const weight=(s.metrics.zonePopulation[z.id]??0)/maximum;this.heat.fillStyle(0x438baa,.04+weight*.19);for(const cell of z.cells)this.heat.fillRect(cell.x*CELL,cell.y*CELL,CELL,CELL);}
    }
    const outdoor=s.serviceStations.find(st=>st.id==='outdoor');
    if(outdoor&&!outdoor.enabled){this.stateOverlay.fillStyle(0x843c3c,.12).fillRect(22,196,265,102).lineStyle(2,0xd89175,.8).strokeRect(22,196,265,102);}
    if (s.metrics.waiting >= 25 && s.rain) {
      this.heat.fillStyle(0xd48842, 0.16 + Math.sin(time / 900) * 0.025);
      this.heat.fillRoundedRect(325, 283, 260, 232, 8);
      this.heat.lineStyle(1, 0xf3b86d, 0.6);
      this.heat.strokeRoundedRect(325, 283, 260, 232, 8);
    }
    let visible = 0,
      moving = 0;
    // The cockpit stays mounted across navigation and scenario changes.
    // Remove render objects for agents absent from the new world.
    const population=new Set(s.agents.map(agent=>agent.id));
    for(const [id,sprite] of this.sprites){
      if(population.has(id))continue;
      sprite.destroy();this.sprites.delete(id);
      this.badges.get(id)?.destroy();this.badges.delete(id);
      if(this.selected===id)this.selected=null;
    }
    for (const agent of s.agents) {
      if (this.drawAgent(agent, delta, frozen)) moving++;
      if(this.sprites.get(agent.id)?.visible)visible++;
    }
    const tracked=this.selected&&this.sprites.get(this.selected);
    if(tracked&&this.options.follow?.())this.cameras.main.centerOn(tracked.x,tracked.y);
    if (s.rain) {
      this.weather.fillStyle(0x193847,.12).fillRect(0,0,300,HEIGHT);
      this.weather.lineStyle(1, 0x94cce1, 0.35);
      for (let i = 0; i < 70; i++) {
        const x = ((i * 47 + time / 45) % 290) + 5,
          y = (i * 83 + time / 8) % HEIGHT;
        this.weather.lineBetween(x, y, x - 5, y + 12);
      }
    }
    this.frameVisible=visible;this.frameMoving=moving;
    this.frameAnimations=0;for(const sprite of this.sprites.values())if(sprite.visible&&sprite.anims.isPlaying&&!sprite.anims.isPaused)this.frameAnimations++;
    this.frameCost=performance.now()-began;
  }
  private drawAgent(a: Agent, delta: number, frozen: boolean) {
    let sprite = this.sprites.get(a.id);
    const p = center(a.position),
      manifest = this.options.manifest ?? {};
    if (!sprite) {
      sprite = this.add.sprite(
        p.x,
        p.y,
        SpriteAdapter.texture(a.role, manifest),
      );
      SpriteAdapter.configure(sprite, a.role, manifest);
      sprite.setInteractive({ useHandCursor: true });
      sprite.on("pointerup", (pointer:Phaser.Input.Pointer) => {
        if(pointer.getDistance()>6)return;
        this.selected = a.id;
        this.options.onSelect?.(a.id);
      });
      this.sprites.set(a.id, sprite);
      const badge = manifest[a.role]?.badge;
      if (badge) {
        const text = this.add
          .text(0, 0, zh.canvas.badges[a.role], {
            fontFamily: "Arial",
            fontSize: 6,
            fontStyle: "bold",
            color: "#142019",
            backgroundColor: badge.color,
            padding: { x: 2, y: 1 },
          })
          .setOrigin(0.5, 1)
          .setDepth(860);
        this.badges.set(a.id, text);
      }
    }
    const active=a.state!=='pending', shown=active||!!this.options.showPending?.();
    sprite.setVisible(shown);
    sprite.setAlpha(active?1:.72);
    const badge = this.badges.get(a.id);
    badge?.setVisible(shown);
    if (!shown) return false;
    const distance = Phaser.Math.Distance.Between(sprite.x, sprite.y, p.x, p.y),
      factor = Math.min(1, delta / 65);
    if (distance > 90) sprite.setPosition(p.x, p.y);
    else {
      sprite.x += (p.x - sprite.x) * factor;
      sprite.y += (p.y - sprite.y) * factor;
    }
    const depth=10+Math.round(sprite.y);if(sprite.depth!==depth)sprite.setDepth(depth);
    const view=this.cameras.main.worldView;
    const inView=sprite.x+sprite.displayWidth/2>=view.x&&sprite.x-sprite.displayWidth/2<=view.right&&sprite.y>=view.y&&sprite.y-sprite.displayHeight<=view.bottom;
    sprite.setVisible(inView);
    badge?.setVisible(inView);
    const walking =
      distance > 0.75 &&
      ["walking", "rerouting", "toHall"].includes(a.state) &&
      !frozen;
    const pose = a.state === "seated" ? "sit" : walking ? "walk" : "idle";
    SpriteAdapter.pose(sprite, a.role, pose, a.direction, frozen||!inView||!active);
    if (badge) {
      badge.setPosition(sprite.x, sprite.y - sprite.displayHeight + 8);
      const color = Phaser.Display.Color.HexStringToColor(
        manifest[a.role]!.badge!.color,
      ).color;
      this.markers.lineStyle(1, color, 0.9);
      this.markers.strokeEllipse(sprite.x, sprite.y + 1, 16, 6);
    }
    if (a.state === "rerouting") {
      this.markers.lineStyle(1, 0xf3cf81, 0.8);
      this.markers.strokeRect(p.x - 9, p.y - 13, 18, 15);
    }
    if (this.selected === a.id) {
      this.markers.lineStyle(1.5, 0x91b9f5, 0.9);
      this.markers.strokeRect(
        sprite.x - 11,
        sprite.y - sprite.displayHeight + 5,
        22,
        sprite.displayHeight - 3,
      );
    }
    if (
      this.redrawPaths && this.options.routes() &&
      (this.selected === a.id ||
        (Number(a.id.slice(1)) % 35 === 0 && a.role === "attendee")) &&
      a.route.length
    ) {
      this.paths.lineStyle(1, 0xb7dce9, this.selected === a.id ? 0.9 : 0.35);
      this.paths.beginPath();
      this.paths.moveTo(p.x, p.y);
      for (const cell of a.route) {
        const q = center(cell);
        this.paths.lineTo(q.x, q.y);
      }
      this.paths.strokePath();
    }
    return walking;
  }
}
