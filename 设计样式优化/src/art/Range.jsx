// Fixed seeds keep the ridgelines identical across renders and screen sizes.
function ridge(knots, seed, roughness) {
  let value = seed;
  function split([x,y],[u,v],scale) {
    if (u-x<2) return 'L'+u+' '+v.toFixed(1);
    value=(value*16807)%2147483647;
    const mid=[(x+u)/2,(v+y)/2+(value/2147483647-.5)*scale];
    return split([x,y],mid,scale*.62)+split(mid,[u,v],scale*.62);
  }
  return 'M0 220'+knots.slice(1).map((point,i)=>split(knots[i],point,roughness)).join('')+'V220Z';
}
const layers=[
  ['#dbe6fb',[[0,136],[205,125],[276,91],[309,105],[408,57],[443,86],[517,42],[539,55],[620,13],[698,80],[795,35],[900,61]]],
  ['#b6cdf7',[[0,177],[289,117],[369,125],[453,84],[496,117],[561,76],[615,102],[712,41],[746,56],[850,12],[900,34]]],
  ['#89adf0',[[0,180],[268,167],[385,127],[459,135],[540,100],[624,136],[666,115],[732,85],[784,99],[900,23]]],
  ['#587fd5',[[0,187],[378,171],[534,139],[632,152],[754,113],[831,74],[900,67]]],
  ['#315aaf',[[0,196],[454,180],[598,169],[710,159],[767,140],[853,97],[900,90]]]
].map(([color,points],i)=>[color,ridge(points,73+i*58,20-i*2)]);
export function Range() {
  return <svg className="range" viewBox="0 0 900 220" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">
    <defs>
      <linearGradient id="fade"><stop stopColor="white"/><stop offset=".16" stopColor="white"/><stop offset=".55" stopColor="white" stopOpacity="0"/></linearGradient>
      <linearGradient id="lake" x2="0" y2="1"><stop stopColor="#d5e5ff"/><stop offset="1" stopColor="white"/></linearGradient>
      <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".62" numOctaves="3" stitchTiles="stitch"/></filter>
    </defs>
    <circle cx="493" cy="59" r="28" fill="#ffc47e"/>
    {layers.map(([fill,d])=><path key={fill} {...{fill,d}}/>)}
    <path fill="url(#lake)" d="M0 173H900V220H0Z"/>
    <path fill="#3056a7" d="M730 174 900 132V175Z"/>
    <g stroke="#5472a7" opacity=".3">{Array.from({length:40},(_,i)=><path key={i} d={`M${250+(i*347)%690} ${175+i%23}h${9+i*7%82}`}/>)}</g>
    <g fill="#223f78"><path d="m568 190 32-2-5 5h-21Z"/><path d="M583 187v-25l-12 25Z" fill="white"/><path d="m585 187 10-1-10-26Z"/></g>
    <path fill="#234791" d="M705 220Q774 177 900 147V220Z"/>
    <g fill="#204081">{Array.from({length:85},(_,i)=>{
      const x=724+i*2.12, y=216-i*.77, h=(.4+i/52)*(4+Math.abs(Math.cos(i*67))*17);
      return <path key={i} d={`M${x} ${y-h}l${-h*.21} ${h+3}h${h*.42}Z`}/>;
    })}</g>
    <path stroke="#385f9e" fill="none" strokeWidth="1.8" strokeLinecap="round" d="M334 70q7-2 12 4 3-8 10-8m-42 15q4-1 7 3 2-5 6-5m33-30q5-1 8 3 2-6 8-5"/>
    <path d="M0 0H900V220H0Z" filter="url(#grain)" opacity=".14" style={{mixBlendMode:'multiply'}}/>
    <path d="M0 0H900V220H0Z" fill="url(#fade)"/>
  </svg>;
}

export function Brand() {
  return <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
    <path fill="currentColor" d="M2 27V7Q2 2 7 2h3l1 17-9 8Zm20-15 8-8v21q0 5-5 5h-3Z"/>
    <path fill="currentColor" d="M3 4Q7 0 11 4l18 24q-4 4-8 0Z"/>
    <path fill="#fff" opacity=".32" d="M2 27V7L11 19Zm28-2-8-13 8-8Z"/>
  </svg>;
}
