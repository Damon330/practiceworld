// Both entrance leaves are baked into a combined mesh in the Blender export.
// Undo the hinge rotation in the unscaled room before placing the model.
export function closeEntrance(model){
 const doors=model.getObjectByName("ARCH_Doors_Windows");
 doors?.traverse(mesh=>{
  if(!mesh.isMesh)return;
  const wood=mesh.material.name.includes("long grain");
  if(!wood&&!/moulding|glazing|brass/i.test(mesh.material.name))return;
  const g=mesh.geometry,p=g.attributes.position,n=g.attributes.normal;
  for(let i=0;i<p.count;i++){
   const x=p.getX(i),z=p.getZ(i),side=Math.sign(x);
   if(Math.abs(x)<.92||Math.abs(x)>1.32||z<(wood?-.01:.14))continue;
   const a=side*85*Math.PI/180,c=Math.cos(a),s=Math.sin(a),dx=x-side*1.2;
   p.setXYZ(i,side*1.2+(c*dx-s*z)*1.034,p.getY(i),s*dx+c*z);
   const nx=n.getX(i),nz=n.getZ(i);
   n.setXYZ(i,c*nx-s*nz,n.getY(i),s*nx+c*nz);
  }
  g.computeBoundingSphere();g.computeBoundingBox();
 });
}
