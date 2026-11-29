import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import Phaser from "phaser";
import {
  parseCharacterManifest,
  type SpriteManifest,
} from "../game/sprites/CharacterManifest";
import { AnimationReviewScene } from "../game/scenes/AnimationReviewScene";
import { SimulationCanvas } from "./SimulationCanvas";
import { SimulationEngine } from "../simulation/engine/SimulationEngine";
import { DEFAULT_CONFIG } from "../types/simulation";
import { zh } from "../i18n/zh";
import { PageHeading, Panel } from "./ui";
export function AssetLab() {
  const host = useRef<HTMLDivElement>(null),
    pausedRef = useRef(false),
    engine = useRef<SimulationEngine | null>(null);
  if (!engine.current) {
    engine.current = new SimulationEngine(DEFAULT_CONFIG);
    engine.current.step(95);
  }
  const [snapshot, setSnapshot] = useState(() => engine.current!.snapshot()),
    [manifest, setManifest] = useState<SpriteManifest>({}),
    [errors, setErrors] = useState<string[]>([]),
    [paused, setPaused] = useState(false),
    [running, setRunning] = useState(false),
    [session, setSession] = useState(0);
  pausedRef.current = paused;
  useEffect(() => {
    let game: Phaser.Game | undefined,
      cancelled = false;
    fetch("/assets/characters/manifest.json")
      .then((r) => {
        if (!r.ok) throw new Error();
        return r.json();
      })
      .then((raw) => {
        const m = parseCharacterManifest(raw);
        if (cancelled || !host.current) return;
        setManifest(m);
        game = new Phaser.Game({
          type: Phaser.AUTO,
          parent: host.current,
          width: 1000,
          height: 592,
          backgroundColor: "#f1f5fa",
          scene: new AnimationReviewScene(
            m,
            () => pausedRef.current,
            () => setErrors((e) => [...e, zh.asset.galleryError]),
          ),
          render: { pixelArt: true, antialias: false, roundPixels: true },
          scale: {
            mode: Phaser.Scale.FIT,
            autoCenter: Phaser.Scale.CENTER_BOTH,
          },
          audio: { noAudio: true },
        });
      })
      .catch(() => {
        if (!cancelled) setErrors([zh.asset.galleryError]);
      });
    return () => {
      cancelled = true;
      game?.destroy(true);
    };
  }, []);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => {
      const e = engine.current!;
      e.step(2);
      if (e.time >= 110 && !e.reassigned)
        e.confirmAction(
          e.requestAction("reassign").actionId,
          "性能场景假设执行",
          true,
          "counterfactual",
        );
      setSnapshot(e.snapshot());
    }, 100);
    return () => clearInterval(timer);
  }, [running]);
  const reset = () => {
    const e = new SimulationEngine(DEFAULT_CONFIG);
    e.step(95);
    engine.current = e;
    setSnapshot(e.snapshot());
    setSession((n) => n + 1);
    setRunning(true);
  };
  return (
    <div className="asset-lab">
      <PageHeading
        title={zh.asset.title}
        description={zh.asset.subtitle}
        actions={
          <Link className="button secondary" to="/settings">
            {zh.ui.back} · {zh.nav.settings}
          </Link>
        }
      />
      <p>
        {zh.asset.sourceSize}
        {zh.asset.noGenerated}
      </p>
      <Panel
        title={zh.asset.gallery}
        action={
          <button
            className="button secondary"
            onClick={() => setPaused(!paused)}
          >
            {paused ? zh.asset.playGallery : zh.asset.pauseGallery}
          </button>
        }
      >
        <div
          className="animation-review"
          ref={host}
          role="img"
          aria-label={zh.asset.gallery}
        />
        {errors.length ? (
          <div role="alert" className="asset-load-errors">
            {zh.asset.galleryError}
          </div>
        ) : (
          <p className="muted small">{zh.asset.galleryOK}</p>
        )}
        <p className="muted small">{zh.asset.note}</p>
      </Panel>
      <Panel title={zh.asset.original}>
        <div className="source-sheets">
          {Object.entries(manifest)
            .filter(([role]) => role !== "manager")
            .map(([role, s]) => (
              <figure key={role}>
                <img
                  src={s!.url}
                  alt={`${zh.canvas.roles[role as keyof typeof zh.canvas.roles]} · ${zh.asset.original}`}
                />
                <figcaption>
                  {zh.canvas.roles[role as keyof typeof zh.canvas.roles]} ·
                  48×96
                </figcaption>
              </figure>
            ))}
        </div>
      </Panel>
      <Panel
        title={zh.asset.benchmark}
        action={
          <div className="asset-lab-actions">
            <button className="button primary" onClick={reset}>
              {zh.asset.start}
            </button>
            <button
              className="button secondary"
              onClick={() => setRunning(!running)}
            >
              {running ? zh.asset.pause : zh.asset.resume}
            </button>
          </div>
        }
      >
        <p>{zh.asset.help}</p>
        <SimulationCanvas key={session} snapshot={snapshot} routes />
        <p className="muted small">
          {zh.asset.sampleTime}：
          <strong data-benchmark-time>
            {snapshot.time} {zh.ui.second}
          </strong>{" "}
          · {zh.ui.arrived}：{snapshot.metrics.arrived}/{snapshot.metrics.total}
        </p>
      </Panel>
      <p>{zh.asset.credits}</p>
    </div>
  );
}
