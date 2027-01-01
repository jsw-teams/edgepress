(()=>{
  const api=window.EdgePress3D;
  const {matrix,multiply,meshMatrix,normalMatrix,focalLength,Vec3}=api;
  const batches=new WeakMap();

  // A bounding box per run of triangles is cheap to construct for streamed
  // meshes and preserves the vertex-cache locality of the original indices.
  function boxes(geometry,points,version) {
    const saved=batches.get(geometry);
    if(saved && saved.version===version && !geometry.dynamic) return saved.list;
    const list=[],faces=geometry.faces;
    for(let begin=0;begin<faces.length;begin+=48) {
      const end=Math.min(faces.length,begin+48);
      const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
      for(let i=begin;i<end;i++) for(const index of faces[i]) {
        const p=points[index];
        for(let j=0;j<3;j++) {
          if(p[j]<min[j]) min[j]=p[j];
          if(p[j]>max[j]) max[j]=p[j];
        }
      }
      list.push({min,max,begin,end});
    }
    batches.set(geometry,{list,version});
    return list;
  }
  function crosses(box,origin,ray,near,far) {
    for(let k=0;k<3;k++) {
      if(Math.abs(ray[k])<1e-13) {
        if(origin[k]<box.min[k] || origin[k]>box.max[k]) return false;
      } else {
        const a=(box.min[k]-origin[k])/ray[k], b=(box.max[k]-origin[k])/ray[k];
        near=Math.max(near,Math.min(a,b));
        far=Math.min(far,Math.max(a,b));
        if(far<near) return false;
      }
    }
    return true;
  }
  function visible(pbr,geo,[a,b,c],u,v) {
    if(!pbr || pbr.alphaMode==="OPAQUE") return true;
    const sample=(data,i)=>data[a][i]*(1-u-v)+data[b][i]*u+data[c][i]*v;
    let alpha=pbr.base[3];
    if(geo.colors?.[0].length===4) alpha*=sample(geo.colors,3);
    const map=pbr.maps.base;
    if(map?.pixels) {
      const {width,height,data}=map.pixels;
      const coords=map.uv?geo.uv1:geo.uv;
      const s=sample(coords,0),t=sample(coords,1),m=map.matrix;
      const pixel=(x,n,mode)=>{
        if(mode===33071) return Math.max(0,Math.min(n-1,Math.floor(x*n)));
        const p=Math.floor((x-Math.floor(x))*n);
        return mode===33648 && (Math.floor(x)&1)?n-1-p:p;
      };
      const x=pixel(m[0]*s+m[3]*t+m[6],width,map.sampler.wrapS);
      const y=pixel(m[1]*s+m[4]*t+m[7],height,map.sampler.wrapT);
      alpha*=data[(y*width+x)*4+3]/255;
    }
    return alpha>=(pbr.alphaMode==="MASK"?pbr.cutoff:.01);
  }

  // Compute intersections in mesh space. This avoids synchronous GPU reads,
  // works in the Canvas path and handles animated and disassembled models.
  api.pick=(scene,camera,x,y,width,height)=>{
    if(!(width>0 && height>0)) return null;
    const lens=focalLength(camera,width,height);
    const direction=[(x-width*(.5+camera.pan[0]))/lens,(height*(.5+camera.pan[1])-y)/lens,-1];
    const view=matrix([0,0,-camera.distance],camera.rotation);
    let best=null,far=camera.far;
    for(const mesh of api.flattenScene(scene).children) {
      if(!mesh.visible || !mesh.material.opacity) continue;
      const part=mesh.userData.binding;
      const geo=mesh.geometry,rigid=part && !part.deforming;
      if(!geo.faces?.length) continue;
      const points=rigid?part.points:geo.vertices;
      let m=multiply(view,meshMatrix(mesh));
      if(rigid) {
        const bind=part.node.world.slice();
        for(let k=0;k<3;k++) bind[12+k]+=part.offset[k];
        m=multiply(m,bind);
      }
      const invT=normalMatrix(m);
      const inverse=([a,b,c])=>[0,4,8].map(i=>a*invT[i]+b*invT[i+1]+c*invT[i+2]);
      const origin=inverse([-m[12],-m[13],-m[14]]);
      const ray=inverse(direction);
      const pbr=mesh.userData.overridePBR?null:mesh.material.pbr;
      for(const box of boxes(geo,points,rigid?0:geo.version)) {
        if(!crosses(box,origin,ray,camera.near,far)) continue;
        for(let i=box.begin;i<box.end;i++) {
          const f=geo.faces[i],a=points[f[0]];
          const ab=Vec3.sub(points[f[1]],a),ac=Vec3.sub(points[f[2]],a);
          const normal=Vec3.cross(ray,ac), det=Vec3.dot(ab,normal);
          if(Math.abs(det)<1e-13 || (pbr && !pbr.doubleSided && det<0)) continue;
          const relative=Vec3.sub(origin,a),u=Vec3.dot(relative,normal)/det;
          if(u<0 || u>1) continue;
          const cross=Vec3.cross(relative,ab),v=Vec3.dot(ray,cross)/det;
          if(v<0 || u+v>1) continue;
          const depth=Vec3.dot(ac,cross)/det;
          if(depth<camera.near || depth>=far || !visible(pbr,geo,f,u,v)) continue;
          far=depth;
          best={depth,mesh:mesh.source||mesh,face:i,barycentric:[1-u-v,u,v],
            point:Vec3.add(origin,Vec3.scale(ray,depth)),part:mesh.userData.partName,id:mesh.userData.partId};
        }
      }
    }
    return best;
  };
})();
