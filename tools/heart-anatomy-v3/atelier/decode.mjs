// Step 1 of 3: decodes the Anatomy Atelier heart.glb (one meshopt-compressed mesh, three webp textures) to raw files.
//   node decode.mjs <heart.glb> <outDir>   (see README.md in this folder)
import fs from "fs"; import {createRequire} from "module"; import {pathToFileURL} from "url";
const req=createRequire(new URL("../../../package.json", import.meta.url));
const {MeshoptDecoder:D}=await import(pathToFileURL(req.resolve("meshoptimizer")).href);
await D.ready; const [,,f,out]=process.argv; const b=fs.readFileSync(f); const n=b.readUInt32LE(12); const j=JSON.parse(b.subarray(20,20+n)); const bin=b.subarray(28+n);
const dec=i=>{const e=j.bufferViews[i].extensions.EXT_meshopt_compression;const t=new Uint8Array(e.count*e.byteStride);D.decodeGltfBuffer(t,e.count,e.byteStride,bin.subarray(e.byteOffset,e.byteOffset+e.byteLength),e.mode,e.filter);return t};
const p=j.meshes[0].primitives[0],A=j.accessors;
for(const [k,i] of [["idx",p.indices],["pos",p.attributes.POSITION],["uv",p.attributes.TEXCOORD_0]]){fs.writeFileSync(`${out}/${k}.bin`,dec(A[i].bufferView));console.log(k,JSON.stringify(A[i]))}
j.images.forEach((im,i)=>{const v=j.bufferViews[im.bufferView];fs.writeFileSync(`${out}/img${i}.webp`,bin.subarray(v.byteOffset||0,(v.byteOffset||0)+v.byteLength))});
console.log(JSON.stringify(j.nodes), JSON.stringify(j.materials));
