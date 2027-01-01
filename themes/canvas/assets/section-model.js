(()=>{
  (window.EdgePress3DQueue||=[]).push(engine=>{
    engine.registerScene("section-model",({Primitives,Mesh,Material,Geometry},{scale})=>{
      const stone=[208,199,181], chalk=[248,241,214], timber=[188,105,46], ink=[45,61,65], lacquer=[173,52,27];
      // Batch solids of a single finish per storey. Each storey stays together
      // as the cutaway is taken apart, including its fittings and furniture.
      const groups=new Map();
      function box(level,finish,x,y,z,w,h,d) {
        const key=[level,...finish].join(",");
        if(!groups.has(key)) groups.set(key,{level,finish,vertices:[],faces:[]});
        const {vertices,faces}=groups.get(key);
        const geo=Primitives.box(w,h,d), base=vertices.length;
        for(const [a,b,c] of geo.vertices) vertices.push([scale*(x+a),scale*(y+b),scale*(z+c)]);
        for(const face of geo.faces) faces.push(face.map(i=>base+i));
      }
      box(0,stone,0,-.62,0,2.1,.11,1.29);
      box(0,chalk,0,-.552,0,2,.026,1.18);
      for(let layer=0;layer<2;layer++) {
        const y=-.27+layer*.55;
        for(const x of [-.91,.91]) for(const z of [-.49,.51]) box(layer,ink,x,y,z,.04,.55,.04);
        box(layer,stone,0,y,-.53,1.88,.55,.04);
        for(let j=0;j<12;j++) box(layer,timber,-.94,y,j*.084-.46,.08,.54,.025);
        for(let j=0;j<4;j++) box(layer,timber,-.28,y-.21+j*.134,-.435,1.12,.018,.13);
      }
      box(0,timber,-.28,-.31,.235,.86,.036,.26);
      for(const x of [-.63,.07]) box(0,ink,x,-.435,.235,.048,.22,.21);
      box(0,lacquer,-.27,-.405,.436,.58,.034,.09);
      for(const x of [-.51,-.04]) box(0,lacquer,x,-.48,.436,.032,.125,.09);
      for(let i=0;i<10;i++) box(0,timber,.67,-.502+i*.056,.47-i*.087,.32,.045,.091);
      box(1,chalk,-.41,.023,0,1.17,.062,1.13);
      box(1,chalk,.593,.023,-.45,.836,.062,.23);
      for(let i=0;i<10;i++) box(1,ink,.161,.147,-.312+i*.092,.014,.19,.014);
      box(1,lacquer,.161,.25,.096,.029,.026,.854);
      box(2,chalk,-.41,.59,0,1.26,.085,1.29);
      box(2,chalk,.89,.59,0,.3,.085,1.29);
      for(const z of [-.55,.55]) box(2,chalk,.48,.59,z,.52,.085,.19);
      for(let i=0;i<6;i++) box(2,ink,.48,.623,-.45+i*.18,.55,.024,.018);
      const meshes=[];
      for(const {level,finish,vertices,faces} of groups.values()) {
        const mesh=new Mesh(new Geometry(vertices,faces,{normalize:false}),new Material({type:"clay",color:finish}));
        Object.assign(mesh.userData,{partId:level,partName:["首层与楼梯","阅读夹层","天窗与屋面"][level],explode:[0,scale*(level-1)*.62,0]});
        meshes.push(mesh);
      }
      return {meshes,description:"两层阅览空间的剖面，西侧木格栅与东侧楼梯之间有一处通高天井。"};
    });
  });
})();
