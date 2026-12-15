export function mulberry(seed){let a=seed>>>0;return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
function randOrtho(seed,cells=40){ // random polyomino, simply connected, trace boundary
  const r=mulberry(seed);
  for(let attempt=0;attempt<4000;attempt++){
    const set=new Set(["0,0"]);const list=[[0,0]];
    while(list.length<cells){const [x,y]=list[Math.floor(r()*list.length)];const d=[[1,0],[-1,0],[0,1],[0,-1]][Math.floor(r()*4)];const k=(x+d[0])+","+(y+d[1]);if(!set.has(k)){set.add(k);list.push([x+d[0],y+d[1]]);}}
    // boundary directed edges CCW
    const out=new Map();let cnt=0,bad=false;
    const has=(x,y)=>set.has(x+","+y);
    const add=(a,b)=>{const k=a.join(",");if(out.has(k))bad=true;out.set(k,b);cnt++;};
    for(const [x,y] of list){
      if(!has(x,y-1))add([x,y],[x+1,y]);
      if(!has(x+1,y))add([x+1,y],[x+1,y+1]);
      if(!has(x,y+1))add([x+1,y+1],[x,y+1]);
      if(!has(x-1,y))add([x,y+1],[x,y]);
    }
    if(bad)continue;
    let start=out.keys().next().value;let cur=start;const loop=[];
    do{loop.push(cur.split(",").map(Number));cur=out.get(cur).join(",");}while(cur!==start&&loop.length<500);
    if(loop.length!==cnt)continue; // holes
    // drop collinear
    const P=loop.filter((p,i)=>{const a=loop[(i+loop.length-1)%loop.length],c=loop[(i+1)%loop.length];return (p[0]-a[0])*(c[1]-p[1])-(p[1]-a[1])*(c[0]-p[0])!==0;});
    if(P.length>=24&&P.length<=26)return P;
  }
  throw new Error("no ortho");
}
const star8=()=>{const P=[];for(let i=0;i<16;i++){const r=i%2?6:12,a=i*Math.PI/8;P.push([r*Math.cos(a),r*Math.sin(a)]);}return P;};
export const SHAPES=[
 {name:'rectangle',hard:false,P:[[0,0],[20,0],[20,12],[0,12]]},
 {name:'L',hard:false,P:[[0,0],[20,0],[20,8],[8,8],[8,20],[0,20]]},
 {name:'T',hard:false,P:[[0,12],[20,12],[20,20],[0,20]].length&&[[6,0],[14,0],[14,12],[20,12],[20,20],[0,20],[0,12],[6,12]]},
 {name:'U',hard:false,P:[[0,0],[20,0],[20,18],[14,18],[14,7],[6,7],[6,18],[0,18]]},
 {name:'plus',hard:false,P:[[7,0],[13,0],[13,7],[20,7],[20,13],[13,13],[13,20],[7,20],[7,13],[0,13],[0,7],[7,7]]},
 {name:'H',hard:false,P:[[0,0],[6,0],[6,7],[14,7],[14,0],[20,0],[20,20],[14,20],[14,13],[6,13],[6,20],[0,20]]},
 {name:'M',hard:false,P:[[0,0],[5,0],[5,11],[10,5],[15,11],[15,0],[20,0],[20,20],[15,20],[10,13],[5,20],[0,20]]},
 {name:'star8',hard:false,P:star8()},
 {name:'comb4',hard:false,P:[[0,0],[27,0],[27,16],[23,16],[23,6],[19,6],[19,16],[15,16],[15,6],[11,6],[11,16],[7,16],[7,6],[3,6],[3,16],[0,16]].filter((p,i,a)=>true)},
 {name:'HARD_ortho26',hard:true,P:randOrtho(7).map(p=>[p[0]*4,p[1]*4])},
 {name:'HARD_skew12',hard:true,P:[[0,0],[9,-2],[17,1],[22,8],[19,13],[21,20],[13,24],[10,17],[5,21],[-3,18],[-1,10],[3,6]]},
 {name:'HARD_sliver10to1',hard:true,P:[[0,0],[30,0],[30,3],[0,3]]},
];
