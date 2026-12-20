// Builds the Explorer manifest for heart anatomy v3 and installs the GLB.
//
//   node tools/heart-anatomy-v3/manifest.mjs <export.glb> <parts.json>
//
// Inputs: registry.json (python tools/heart-anatomy-v3/registry.py), the Blender export and its parts JSON
// (blender/export.py), references.json (cited sources and the one-sentence descriptions taken from them).
// Outputs: public/models/explorer/heart-anatomy-v3.glb and src/content/anatomy/heart-anatomy-v3.json.
import { createHash } from "node:crypto";
import { copyFileSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../..");
const [glbIn, partsIn] = process.argv.slice(2);
const living = path.basename(glbIn) === "living.glb";
const registry = JSON.parse(readFileSync(path.join(here, "registry.json"), "utf8"));
const parts = JSON.parse(readFileSync(partsIn, "utf8"));
const refs = existsSync(path.join(here, "references.json")) ? JSON.parse(readFileSync(path.join(here, "references.json"), "utf8")) : { sources: {}, descriptions: {} };

const TINT = {
  ventricle: "#74302d", atrium: "#6f2b33", auricle: "#682732", aorta: "#c99083", pulmonaryArtery: "#b98a8c",
  pulmonaryVein: "#8f4f5b", vena: "#5a4d6e", fat: "#d8b05a", coronaryArtery: "#c23a2e", cardiacVein: "#4f3f72",
  valve: "#dcc2ad", papillary: "#83332d", chorda: "#e4d6c4", fibrous: "#e6dccb", conduction: "#e0a43a",
  pericardium: "#d9cbb8", serous: "#e9d6cf", endocardium: "#9a4840",
};
const LIFT = { chamber: 2, "great-vessel": 1 };

const glb = readFileSync(glbIn);
const sha256 = createHash("sha256").update(glb).digest("hex");
const url = "/models/explorer/heart-anatomy-v3.glb";
copyFileSync(glbIn, path.join(repo, "public", url));

const ref = (key) => {
  const r = refs.sources[key];
  if (!r) throw new Error(`unknown reference ${key}`);
  return `${r.title} — ${r.url}`;
};

const source = (key) => {
  const r = refs.sources[key];
  if (!r) throw new Error(`unknown reference ${key}`);
  return { title: r.title, url: r.url };
};

const structures = [];
const missing = [];
const displayCorrections = [];
for (const [id, s] of Object.entries(registry.structures)) {
  const p = parts[id];
  if (!p) {
    missing.push(id);
    continue;
  }
  const d = refs.descriptions[id];
  const valve = living && /^(mitral|tricuspid|aortic|pulmonary)-(.*leaflet|annulus|cusp-.|nodules|chordae-tendineae)$/.test(id);
  const sourced = s.kind === "sourced" && !valve;
  if (p.name && s.kind === "sourced") {
    for (const fj of s.fjs)
      displayCorrections.push({
        structureId: id,
        mesh: fj,
        label: s.source_label,
        ontologyId: s.fma,
        displayName: p.name,
        reason:
          "The FMA label uses older attitudinal names; the display name follows Terminologia Anatomica and was assigned from the measured position (cusps: nearest coronary ostium, or most anterior for the pulmonary valve; LV papillary muscles: the one arising next to the septum on the inferior wall is posteromedial, the lateral free-wall one is anterolateral; FJ2418's own label, “anterolateral head”, conflicts with its position next to the septum).",
      });
  }
  structures.push({
    id,
    name: p.name ?? s.name,
    category: s.category,
    meshes: [id],
    source: sourced ? "bodyparts3d" : "constructed",
    liftMm: LIFT[s.category] ?? 0,
    centroid: p.centroid,
    radius: p.radius,
    sourceLabels: s.kind === "sourced" ? s.fjs.map((fj) => ({ mesh: fj, label: s.source_label, ontologyId: s.fma })) : [],
    tissue: s.tissue,
    provenance: valve
      ? {
          kind: "constructed",
          basis: "Fitted to the previous model’s valve and papillary landmarks. The hinge, membrane, nodule and chord shapes are illustrative.",
          references: [...(s.refs ?? []).map(ref), "https://pmc.ncbi.nlm.nih.gov/articles/PMC" +
            ({ mitral: "8495880", tricuspid: "8469874", aortic: "4734055", pulmonary: "9605303" })[id.split("-")[0]] + "/"],
        }
      : sourced
      ? {
          kind: s.split ? "derived" : "sourced",
          basis: s.split
            ? `BodyParts3D v4.0 element file ${s.fjs.join(", ")} (${s.fma}, “${s.source_label}”), ${s.split}`
            : `BodyParts3D v4.0 element file${s.fjs.length > 1 ? "s" : ""} ${s.fjs.join(", ")} (${s.fma}, “${s.source_label}”): cleaned (coincident vertices merged, detached fragments removed) and placed in the Explorer frame by one rigid transform`,
          sourceMeshes: s.fjs,
          references: (s.refs ?? []).map(ref),
        }
      : { kind: "constructed", basis: s.note ? `${s.basis}. ${s.note}` : s.basis, references: (s.refs ?? []).map(ref) },
    colour: TINT[s.tissue] ?? "#8a5a50",
    layer: s.layer,
    description: d ? d.text : null,
    descriptionSource: d ? source(d.refs?.[0] ?? d.ref) : null,
    // A CardioVanta summary cites every page its facts were checked on; an excerpt cites the one page it is from.
    descriptionWording: d ? d.wording ?? "excerpt" : null,
    descriptionSources: d ? (d.refs ?? [d.ref]).map(source) : null,
  });
}
if (missing.length) console.warn("registry ids without a mesh (left out):", missing.join(", "));

const frame = parts._frame;
const manifest = {
  schemaVersion: 1,
  id: "heart-anatomy-v3",
  variant: "anatomy",
  title: "Heart anatomy v3",
  asset: { url, sha256, bytes: glb.length, sourceOffsetM: [0, 0, 0] },
  sources: [
    {
      title: "BodyParts3D",
      version: "4.0",
      creators: ["Database Center for Life Science (DBCLS)"],
      sourceReviewers: [],
      date: "2025-02-27",
      doi: refs.sources.bp3dPaper?.doi ?? "",
      url: "https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html",
      metadata: "https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html",
      citation: "BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International",
      license: "CC BY 4.0",
      licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
      retrieved: "2026-12-13",
    },
  ],
  libraryCitation: "BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International",
  modifications: [
    "BodyParts3D heart parts cleaned (coincident vertices merged, detached fragments removed), joined per structure and placed in the Explorer frame by one rigid transform (no scaling).",
    "The single BodyParts3D ventricular wall is split into the left and right free walls and the muscular interventricular septum by the nearest blood pool.",
    "The great vessels (solid lumen casts in the source) are hollowed to typical wall thicknesses and opened into their chambers and valves; the atrial walls get the matching orifices; the coronary ostia are cut through the aortic wall.",
    "The IVC and the descending aorta are trimmed a short way from the heart.",
    "The atrioventricular leaflets are separated from the chordal ribbons fused to them, and the chordae are rebuilt as tapered strands along the ribbons' own courses; the interatrial septum is rebuilt as one closed plate between the source's two faces.",
    "The exterior is reshaped (stage 6): the whole heart, inside and outside together, is slimmed and slightly lengthened toward averaged measurements of healthy hearts (Rodero et al., Virtual cohort of adult healthy four-chamber heart meshes from CT images, Zenodo, https://doi.org/10.5281/zenodo.4590294, CC BY 4.0; measurements only, none of its geometry is in this model). The great vessels are rebuilt as round walls along the middle lines of the BodyParts3D vessels and end in slightly flared, oblique cuts; the pulmonary trunk is set to 0.83 of the width of the ascending aorta, the two lobar branches at the end of each pulmonary artery are constructed, and side branches of the pulmonary veins are left out. Both auricles are constructed as flattened, notched pouches after published measurements.",
    "The coronary arteries and cardiac veins are laid out again along the middle lines of the BodyParts3D vessels as two continuous trees of tapering tubes; the sinoatrial and atrioventricular nodal arteries, the oblique vein of the left atrium and the bridges between the source's pieces are constructed.",
    ...(path.basename(glbIn) === "living.glb" ? ["Stage 7 reshapes the right atrium, appendage and pulmonary arch, repairs the walls and papillary bases, and adjusts the epicardial fat and coronary trees. Valve leaflets, chords, nodules and hinge paths are constructed from the earlier attachment landmarks. Sources and limitations are listed in docs/living-heart/STAGE-1.md."] : []),
    "Surface relief and colour variation in the viewer are generated by CardioVanta from mathematical noise (tools/heart-realism/textures.mjs); nothing is scanned, photographed or taken from another model.",
    "Structures the source does not contain are modelled in Blender from cited descriptions and labelled as constructed; the conduction system is schematic.",
  ],
  review: { status: "not-reviewed", note: "Not reviewed by an anatomy expert for CardioVanta." },
  structures,
  excluded: [],
  limitations: [
    { name: "Composite model", text: "Shape from the BodyParts3D heart (CC BY 4.0); structures it does not contain are constructed in Blender from cited descriptions and marked as constructed. Not a single-donor reconstruction." },
    { name: "Static model", text: "This model does not beat; the heartbeat, valve motion and blood flow are on the v2 realism model." },
    { name: "Illustrative colours", text: "Colours are illustrative tissue colours, not scanned or histological tissue." },
    { name: "Cut faces", text: path.basename(glbIn) === "living.glb" ? "The wall linings are colour bands sampled from the model surfaces. Their visible widths are illustrative." : "A cut face is one colour per tissue group; the epicardium, myocardium and endocardium are not drawn as separate layers on cut faces." },
    { name: "Not modelled", text: "Not modelled: the transverse and oblique pericardial sinuses, the mitral scallops (A1–A3, P1–P3) as separate parts, the lunules and interleaflet triangles of the semilunar valves, and the smallest cardiac (Thebesian) veins." },
  ],
  displayCorrections,
  preservedMeshes: [],
  previousAssets: [],
  frame,
  layers: registry.layers,
  coronaryDominance: "right",
};
writeFileSync(path.join(repo, "src/content/anatomy/heart-anatomy-v3.json"), JSON.stringify(manifest, null, 1) + "\n");
const tris = Object.entries(parts).filter(([k]) => !k.startsWith("_")).reduce((n, [, p]) => n + p.triangles, 0);
console.log(`manifest: ${structures.length} structures, ${tris} triangles, ${glb.length} bytes, sha256 ${sha256.slice(0, 12)}`);
