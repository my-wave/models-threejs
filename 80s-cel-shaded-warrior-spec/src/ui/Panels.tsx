import { useEffect, useState } from "react";
import { CLIPS } from "../character/clips";
import { PARTS } from "../character/geo";
import { buildGLB } from "../character/exportGLB";
import { PARENT, BONE_NAMES } from "../character/rig";
import type { FK, Pose } from "../character/pose";
import type { Viewer } from "../character/Viewer";
import { Btn, Head, Slider } from "./controls";

const DEFAULT_PALETTE = PARTS.map((p) => p.color as string);
const SCHEMES: [string, Partial<Record<string, string>>][] = [
  ["Reference", {}],
  ["Forest", { suit: "#26302a", leatherPanel: "#3b493e", plate: "#4d5c4c", trim: "#c59a32", boot: "#1c231e", bladeRed: "#2f7a4b" }],
  ["Frost", { hair: "#d9d5cd", hairHi: "#f3f0e9", suit: "#27304a", leatherPanel: "#3a4766", plate: "#64718c", trim: "#5fc0cf", bladeRed: "#3373a8" }],
  ["Raven", { hair: "#242033", hairHi: "#40395a", suit: "#3a2329", leatherPanel: "#52313a", plate: "#6a4048", trim: "#d8d0c0" }],
];

export function LookPanel({ viewer }: { viewer: Viewer }) {
  const u = viewer.uniforms;
  const [palette, setPalette] = useState(() => u.palette.value.map((c) => "#" + c.getHexString("srgb-linear")));
  const [, redraw] = useState(0);
  const [az, setAz] = useState(35);
  const [el, setEl] = useState(37);

  const apply = (next: string[]) => {
    next.forEach((h, i) => u.palette.value[i].set(h));
    setPalette(next);
  };
  const num = (key: "outline" | "shadowAt" | "lightAt" | "highlightMix") => (v: number) => {
    u[key].value = v;
    redraw((n) => n + 1);
  };
  const light = (a: number, e: number) => {
    setAz(a);
    setEl(e);
    const r = Math.PI / 180;
    u.lightDir.value.set(Math.sin(a * r) * Math.cos(e * r), Math.sin(e * r), Math.cos(a * r) * Math.cos(e * r));
  };

  return (
    <div>
      <Head>Map view</Head>
      <div className="grid grid-cols-4 gap-1">
        {["Cel", "Albedo", "ID map", "Normals"].map((m, i) => (
          <Btn key={m} on={u.mode.value === i} onClick={() => { u.mode.value = i; redraw((n) => n + 1); }}>{m}</Btn>
        ))}
      </div>
      <Head>Cel ramp and ink</Head>
      <Slider label="Outline" min={0} max={0.009} step={0.0002} value={u.outline.value} onChange={num("outline")} />
      <Slider label="Shadow split" min={-0.5} max={0.7} value={u.shadowAt.value} onChange={num("shadowAt")} />
      <Slider label="Light split" min={0.4} max={1} value={u.lightAt.value} onChange={num("lightAt")} />
      <Slider label="Highlight" min={0} max={0.6} value={u.highlightMix.value} onChange={num("highlightMix")} />
      <Slider label="Light turn" min={-180} max={180} step={1} value={az} onChange={(v) => light(v, el)} />
      <Slider label="Light height" min={-30} max={85} step={1} value={el} onChange={(v) => light(az, v)} />
      <div className="mt-1 flex gap-3 text-xs">
        {([["shadowTint", "Shadow tint"], ["highlight", "Highlight"], ["bounce", "Bounce"]] as const).map(([k, label]) => (
          <label key={k} className="flex items-center gap-1">
            <input type="color" className="h-6 w-6 cursor-pointer" value={"#" + u[k].value.getHexString("srgb-linear")} onChange={(e) => { u[k].value.set(e.target.value); redraw((n) => n + 1); }} />
            {label}
          </label>
        ))}
      </div>
      <Head>Colour schemes</Head>
      <div className="flex flex-wrap gap-1">
        {SCHEMES.map(([name, o]) => (
          <Btn key={name} onClick={() => apply(PARTS.map((p, i) => o[p.key] ?? DEFAULT_PALETTE[i]))}>{name}</Btn>
        ))}
      </div>
      <Head>ID colour swaps</Head>
      <div className="grid grid-cols-2 gap-x-2 gap-y-1">
        {PARTS.map((p, i) => (
          <label key={p.key} className="flex items-center gap-1.5 text-xs">
            <input type="color" className="h-6 w-6 shrink-0 cursor-pointer" value={palette[i]} onChange={(e) => apply(palette.map((c, j) => (j === i ? e.target.value : c)))} />
            {p.label}
          </label>
        ))}
      </div>
    </div>
  );
}

type Limb = "armR" | "armL" | "legR" | "legL";
const LIMBS: [Limb, string][] = [["armR", "Right arm"], ["armL", "Left arm"], ["legR", "Right leg"], ["legL", "Left leg"]];
const KEYS = { armR: ["rh", "rp"], armL: ["lh", "lp"], legR: ["rf", "rk"], legL: ["lf", "lk"] } as const;

export function RigPanel({ viewer, manualSignal }: { viewer: Viewer; manualSignal: string }) {
  const [skel, setSkel] = useState(false);
  const [ctl, setCtl] = useState(false);
  const [wire, setWire] = useState(false);
  const [posing, setPosing] = useState(false);
  const [limb, setLimb] = useState<Limb>("armR");
  const [pose, setPose] = useState<Pose>(() => viewer.standPose());
  const [fk, setFk] = useState<FK>({});

  useEffect(() => viewer.setOverlay(skel, ctl, wire), [viewer, skel, ctl, wire]);
  // choosing a clip elsewhere leaves pose mode
  useEffect(() => setPosing(false), [manualSignal]);

  const push = (p: Pose, f: FK) => {
    setPose(p);
    setFk(f);
    setPosing(true);
    viewer.setManual({ pose: p, fk: f });
  };
  const [target, pole] = KEYS[limb];
  const isFk = !!fk[limb];
  const leg = limb.startsWith("leg");
  const set = (key: keyof Pose, i: number, v: number) => push({ ...pose, [key]: pose[key].map((x, j) => (j === i ? v : x)) }, fk);
  const setF = (i: number, v: number) => {
    const next = [...fk[limb]!] as [number, number, number, number];
    next[i] = v;
    push(pose, { ...fk, [limb]: next });
  };

  return (
    <div>
      <Head>Overlays</Head>
      <div className="flex flex-wrap gap-1">
        <Btn on={skel} onClick={() => setSkel(!skel)}>Skeleton</Btn>
        <Btn on={ctl} onClick={() => setCtl(!ctl)}>Sockets and IK</Btn>
        <Btn on={wire} onClick={() => setWire(!wire)}>Wireframe</Btn>
      </div>
      <p className="mt-1 text-[11px] leading-snug text-[#6d6268]">Blue: IK targets. Purple: pole targets. Gold: weapon sockets. Green: hair bones.</p>

      <Head>IK / FK pose test</Head>
      <div className="flex gap-1">
        <Btn on={posing} onClick={() => { if (posing) { setPosing(false); viewer.setManual(null); } else { setCtl(true); push(pose, fk); } }}>{posing ? "Exit pose mode" : "Enter pose mode"}</Btn>
        <Btn onClick={() => push(viewer.standPose(), {})}>Reset pose</Btn>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-1">
        {LIMBS.map(([k, label]) => (
          <Btn key={k} on={limb === k} onClick={() => setLimb(k)}>{label}{fk[k] ? " (FK)" : " (IK)"}</Btn>
        ))}
      </div>
      <div className="my-2 flex gap-1">
        <Btn on={!isFk} onClick={() => push(pose, { ...fk, [limb]: undefined })}>IK</Btn>
        <Btn on={isFk} onClick={() => push(pose, { ...fk, [limb]: fk[limb] ?? [0, 0, 0, 8] })}>FK</Btn>
      </div>
      {isFk ? (
        <>
          <Slider label="Swing X" min={-170} max={90} step={1} value={fk[limb]![0]} onChange={(v) => setF(0, v)} />
          <Slider label="Twist Y" min={-90} max={90} step={1} value={fk[limb]![1]} onChange={(v) => setF(1, v)} />
          <Slider label="Raise Z" min={-150} max={150} step={1} value={fk[limb]![2]} onChange={(v) => setF(2, v)} />
          <Slider label={leg ? "Knee bend" : "Elbow bend"} min={0} max={140} step={1} value={fk[limb]![3]} onChange={(v) => setF(3, v)} />
        </>
      ) : (
        <>
          {["Target X", "Target Y", "Target Z"].map((l, i) => (
            <Slider key={l} label={l} min={i === 1 ? 0 : -0.8} max={i === 1 ? 2 : 0.8} value={pose[target][i]} onChange={(v) => set(target, i, v)} />
          ))}
          {["Pole X", "Pole Y", "Pole Z"].map((l, i) => (
            <Slider key={l} label={l} min={-1} max={1} value={pose[pole][i]} onChange={(v) => set(pole, i, v)} />
          ))}
        </>
      )}
      <Head>Torso and head</Head>
      <Slider label="Hip height" min={-0.6} max={0.05} value={pose.hp[1]} onChange={(v) => set("hp", 1, v)} />
      <Slider label="Spine bend" min={-30} max={50} step={1} value={pose.sp[0]} onChange={(v) => set("sp", 0, v)} />
      <Slider label="Spine twist" min={-50} max={50} step={1} value={pose.sp[1]} onChange={(v) => set("sp", 1, v)} />
      <Slider label="Head turn" min={-70} max={70} step={1} value={pose.hd[1]} onChange={(v) => set("hd", 1, v)} />

      <Head>Armature ({BONE_NAMES.length} bones)</Head>
      <BoneTree name="root" depth={0} />
    </div>
  );
}

function BoneTree({ name, depth }: { name: string; depth: number }) {
  const kids = BONE_NAMES.filter((n) => PARENT[n] === name);
  return (
    <>
      <div className="font-mono text-[11px] leading-4" style={{ paddingLeft: depth * 10 }}>{name}</div>
      {kids.map((k) => <BoneTree key={k} name={k} depth={depth + 1} />)}
    </>
  );
}

function download(data: BlobPart, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function ExportPanel({ viewer }: { viewer: Viewer }) {
  const [state, setState] = useState("");
  const [busy, setBusy] = useState(false);
  const s = viewer.stats;

  const glb = async () => {
    setBusy(true);
    setState(`Baking ${CLIPS.length} clips…`);
    await new Promise((r) => setTimeout(r, 60));
    try {
      const buf = await buildGLB(viewer.geometry, viewer.uniforms.palette.value, viewer.uniforms.outline.value, viewer.rootMotion);
      download(buf, `red_warrior_${viewer.rootMotion ? "rootmotion" : "inplace"}.glb`, "model/gltf-binary");
      setState(`Saved ${(buf.byteLength / 1048576).toFixed(1)} MB.`);
    } catch (e) {
      setState(`Export failed: ${e instanceof Error ? e.message : String(e)}`);
    }
    setBusy(false);
  };

  return (
    <div className="text-xs leading-relaxed">
      <Head>Model budget</Head>
      <table className="w-full tabular-nums">
        <tbody>
          {([["Body and armour", s.body], ["Hair", s.hair], ["All weapons and props", s.props], ["Total triangles", s.total]] as const).map(([k, v]) => (
            <tr key={k} className="border-b border-[#ddd5ca]">
              <td className="py-1">{k}</td>
              <td className="text-right">{v.toLocaleString()}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-1 text-[#6d6268]">The outline hull draws the mesh a second time.</p>

      <Head>Download</Head>
      <div className="flex flex-col gap-1.5">
        <Btn disabled={busy} onClick={glb}>Export rigged GLB with all clips</Btn>
        <Btn onClick={() => { const a = document.createElement("a"); a.href = viewer.snapshot(); a.download = "warrior.png"; a.click(); }}>Save current frame as PNG</Btn>
      </div>
      <p className="mt-1" role="status">{state}</p>
      <p className="mt-1 text-[#6d6268]">The GLB follows the Root motion / In place switch. Heading turns are exported starting from north.</p>

      <Head>In Blender</Head>
      <ol className="list-decimal pl-4">
        <li>File › Import › glTF 2.0.</li>
        <li>Clips arrive as actions on the armature.</li>
        <li>Prop visibility is baked as prop bone scale.</li>
        <li>The outline is a separate hull mesh. Turn on backface culling on its material, or delete it and use a Solidify modifier.</li>
        <li>Rebuild the 3-band ramp with Shader to RGB and a constant ColorRamp.</li>
      </ol>

      <Head>Not included</Head>
      <p>No .blend file, UV unwrap or painted texture maps: colour comes from per-part IDs. Topology is generated from quad lofts, not hand retopologised. IK controls are baked to bone rotations on export.</p>
    </div>
  );
}
