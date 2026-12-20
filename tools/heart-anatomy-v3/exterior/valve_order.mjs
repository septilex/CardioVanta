// Record Blender's final vertex order for the pose generator, after meshopt and colour splits.
import {readFileSync,writeFileSync} from "node:fs";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {MeshoptDecoder} from "three/addons/libs/meshopt_decoder.module.js";
const file=readFileSync("public/models/explorer/heart-anatomy-v3.glb");
const gltf=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength),"");
const order={};
gltf.scene.traverse(o=>{
  if(!o.isMesh || !/^(mitral|tricuspid|pulmonary|aortic)-(.*leaflet|cusp-.|nodules|chordae-tendineae)$/.test(o.name))return;
  const p=o.geometry.getAttribute("position");
  order[o.name]=Array.from({length:p.count},(_,i)=>[p.getX(i)*1000,-p.getZ(i)*1000,p.getY(i)*1000]);
});
writeFileSync("assets-source/work/valve-order.json",JSON.stringify(order));
