import * as T from "./assets/three.module.min.js";

const centers=[-6.843,-4.517,-1.163,1.163,4.517,6.843];
const adjustment=[-.18,.18,-.18,.18,-.18,.18];

function rowOffset(z){
 const index=centers.findIndex(center=>Math.abs(center-z)<.14);
 return adjustment[index]??0;
}

export function widenRackAisles(model){
 const matrix=new T.Matrix4();
 for(const root of model.children){
  const offset=rowOffset(root.position.z);
  if(root.userData["Runtime LOD Mesh"]!==undefined&&offset)root.position.z+=offset;
  if(!/Linked[_ ]Cabinet[_ ]Instances/.test(root.name))continue;
  root.traverse(node=>{
   if(!node.isInstancedMesh)return;
   for(let i=0;i<node.count;i++){
    node.getMatrixAt(i,matrix);
    matrix.elements[14]+=rowOffset(matrix.elements[14]);
    node.setMatrixAt(i,matrix);
   }
   node.instanceMatrix.needsUpdate=true;
   node.computeBoundingBox();node.computeBoundingSphere();
  });
 }
}

export function widenedRackBounds(bounds){
 const next=bounds.slice();
 for(let i=0;i+5<next.length;i+=6){
  const [left,bottom,near,right,top,far]=next.slice(i,i+6);
  if(left>-8&&left<-7.6&&right>10.6&&right<11&&bottom===0&&top>2&&top<2.1){
   const offset=rowOffset((near+far)/2);
   next[i+2]+=offset;next[i+5]+=offset;
  }
 }
 return next;
}
