/* ============================================================
   FACTORY TOPOLOGY — graph data (nodes / edges / zones)
   A graph-based AGV track: perimeter highway + cross aisles,
   stations, charging docks, pickup / dropoff zones.
   ============================================================ */

  const WORLD_W = 1740, WORLD_H = 1000;

  // grid coordinates
  const X = [120, 380, 660, 940, 1220, 1500];
  const Y = [110, 300, 500, 700, 890];

  // which grid cells (col,row) exist
  const CELLS = [
    [0,0],[1,0],[2,0],[3,0],[4,0],[5,0],
    [0,1],[1,1],[2,1],[3,1],[4,1],[5,1],
    [0,2],            [2,2],[3,2],      [5,2],
    [0,3],[1,3],[2,3],[3,3],[4,3],[5,3],
    [0,4],[1,4],[2,4],[3,4],[4,4],[5,4],
  ];

  // role assignment for special nodes  "c,r": type
  const ROLE = {
    "1,4":"pickup", "2,4":"pickup",
    "4,0":"dropoff","4,1":"dropoff",
    "2,2":"station","3,2":"station",
  };

  const id = (c,r) => `g${c}${r}`;
  const nodes = [];
  const nodeIndex = {};

  CELLS.forEach(([c,r]) => {
    const n = { id:id(c,r), c, r, x:X[c], y:Y[r], type: ROLE[`${c},${r}`] || "junction", label:"" };
    nodes.push(n); nodeIndex[n.id] = n;
  });

  // charging docks (spurs off the right edge)
  const docks = [
    { id:"d1", x:1660, y:380, type:"charging", label:"DOCK-A", dockNo:"01" },
    { id:"d2", x:1660, y:540, type:"charging", label:"DOCK-B", dockNo:"02" },
    { id:"d3", x:1660, y:700, type:"charging", label:"DOCK-C", dockNo:"03" },
  ];
  docks.forEach(d => { nodes.push(d); nodeIndex[d.id] = d; });

  // numbering (reading order) for non-charging nodes
  let counter = 1;
  nodes
    .filter(n => n.type !== "charging")
    .sort((a,b) => (a.y - b.y) || (a.x - b.x))
    .forEach(n => { n.num = counter++; n.label = String(n.num).padStart(2,"0"); });
  docks.forEach(d => { d.num = null; });

  // ---- edges ----
  const edges = [];
  let eid = 1;
  const addEdge = (a, b, dir, speed) => {
    const A = nodeIndex[a], B = nodeIndex[b];
    const len = Math.round(Math.hypot(A.x - B.x, A.y - B.y));
    edges.push({ id:`e${eid++}`, source:a, target:b, dir, speed: speed || 1.0, length: len });
  };

  // perimeter ring — one-way clockwise
  const ring = [
    [0,0],[1,0],[2,0],[3,0],[4,0],[5,0],
    [5,1],[5,2],[5,3],[5,4],
    [4,4],[3,4],[2,4],[1,4],[0,4],
    [0,3],[0,2],[0,1],
  ];
  for (let i=0;i<ring.length;i++){
    const a = id(ring[i][0],ring[i][1]);
    const b = id(ring[(i+1)%ring.length][0], ring[(i+1)%ring.length][1]);
    addEdge(a,b,"one-way",1.15);
  }

  // horizontal cross aisle row 1
  [[0,1],[1,1],[2,1],[3,1],[4,1],[5,1]].forEach((cell,i,arr)=>{
    if(i<arr.length-1) addEdge(id(cell[0],cell[1]), id(arr[i+1][0],arr[i+1][1]), "bidirectional");
  });
  // horizontal cross aisle row 3
  [[0,3],[1,3],[2,3],[3,3],[4,3],[5,3]].forEach((cell,i,arr)=>{
    if(i<arr.length-1) addEdge(id(cell[0],cell[1]), id(arr[i+1][0],arr[i+1][1]), "bidirectional");
  });
  // vertical aisle col 2
  [[2,0],[2,1],[2,2],[2,3],[2,4]].forEach((cell,i,arr)=>{
    if(i<arr.length-1) addEdge(id(cell[0],cell[1]), id(arr[i+1][0],arr[i+1][1]), "bidirectional");
  });
  // vertical aisle col 3
  [[3,0],[3,1],[3,2],[3,3],[3,4]].forEach((cell,i,arr)=>{
    if(i<arr.length-1) addEdge(id(cell[0],cell[1]), id(arr[i+1][0],arr[i+1][1]), "bidirectional");
  });

  // dock spurs
  addEdge("g52","d1","bidirectional",0.6); // (5,2)
  addEdge("g52","d2","bidirectional",0.6);
  addEdge("g53","d3","bidirectional",0.6); // (5,3)

  // ---- zones (decorative + status) ----
  const zones = [
    { id:"f1", label:"FACTORY 1", kind:"factory", x:300,  y:360, w:330, h:280, accent:"#2563eb" },
    { id:"f2", label:"FACTORY 2", kind:"factory", x:740,  y:560, w:340, h:240, accent:"#6366f1" },
    { id:"f3", label:"FACTORY 3", kind:"factory", x:1010, y:170, w:340, h:170, accent:"#0ea5e9" },
    { id:"gin",  label:"GOODS IN",  kind:"goods",  x:300,  y:830, w:320, h:130, accent:"#11a36b" },
    { id:"gout", label:"GOODS OUT", kind:"goods",  x:1080, y:60,  w:300, h:120, accent:"#f59e0b" },
    { id:"chg",  label:"CHARGING",  kind:"charging",x:1590, y:330, w:150, h:420, accent:"#11a36b" },
  ];

export const FACTORY = { WORLD_W, WORLD_H, nodes, nodeIndex, edges, zones, docks };
