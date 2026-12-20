import { BufferAttribute, BufferGeometry, Mesh, type Object3D } from "three";

/** Deltas in the packed GLB's vertex order. The rest pose has open AV and closed outflow valves. */
export async function loadValvePoses(signal: AbortSignal) {
  const response = await fetch("/models/explorer/valve-motion-v3.bin", { signal });
  if (!response.ok || !response.body) throw new Error("Valve poses unavailable");
  const bytes = await new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  const start = new Uint8Array(bytes).indexOf(10);
  const header: Record<string, number> = JSON.parse(new TextDecoder().decode(bytes.slice(0, start)));
  const data = new DataView(bytes);
  const poses = new Map<string, Float32Array>();
  let offset = start + 1;
  for (const [name,count] of Object.entries(header)) {
    const delta = new Float32Array(3 * count);
    for (let i = 0; i < delta.length; i++, offset += 2) delta[i] = data.getInt16(offset, true) * .000001;
    poses.set(name, delta);
  }
  return poses;
}

export function bindValves(root: Object3D, poses: Map<string, Float32Array>) {
  root.traverse(mesh => {
    if (!(mesh instanceof Mesh)) return;
    const delta = poses.get(mesh.name);
    if (!delta) return;
    const g: BufferGeometry = mesh.geometry;
    const p = g.getAttribute("position"), n = g.getAttribute("normal");
    if (p.count * 3 !== delta.length) throw new Error("Valve pose and heart versions differ");
    const end = new BufferGeometry();
    const pos = new BufferAttribute(new Float32Array(delta.length), 3);
    for (let i = 0; i < p.count; i++) pos.setXYZ(i, p.getX(i)+delta[3*i], p.getY(i)+delta[3*i+1], p.getZ(i)+delta[3*i+2]);
    end.setAttribute("position", pos);
    end.setIndex(g.index);
    end.computeVertexNormals();
    const normals = end.getAttribute("normal");
    for (let i = 0; i < p.count; i++) normals.setXYZ(i, normals.getX(i)-n.getX(i), normals.getY(i)-n.getY(i), normals.getZ(i)-n.getZ(i));
    g.morphTargetsRelative = true;
    g.morphAttributes.position = [new BufferAttribute(delta, 3)];
    g.morphAttributes.normal = [normals];
    mesh.updateMorphTargets();
    end.dispose();
  });
}
