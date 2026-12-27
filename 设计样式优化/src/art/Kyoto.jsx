// Layered woodcut landscape, drawn at the same scale in the chat and document viewer.
function Pine({x,y,size=1}) {
  return <g transform={`translate(${x} ${y}) scale(${size})`} fill="currentColor">
    <path d="M-2 2 0-65 2 2M0-64-8-42-4-43-12-29-6-31-16-14-9-17-21-3Q-2-8 0-5T21-3L9-17 16-14 6-31 12-29 4-43 8-42Z"/>
  </g>;
}
function Temple() {
  return <g transform="translate(510 53)">
    <path stroke="#343e38" strokeWidth="2" d="M0-42V5"/>
    {Array.from({length:7},(_,i)=><ellipse key={i} cy={-26+i*3} rx={2+i*.38} ry="1.1" fill="#303d38"/>)}
    {[4,3,2,1,0].map(i=><g key={i} transform={`translate(0 ${i*17}) scale(${1+i*.12} 1)`}>
      <path fill="#b9492a" d="M-15 3h30v19h-30z"/><path fill="#ffdf9e" d="M-12 6h24v6h-24z"/>
      {[-10,-5,0,5,10].map(x=><path key={x} stroke="#6c382b" strokeWidth="2.5" d={`M${x} 5v9`}/>)}
      <path fill="#2e3935" d="M-31 1Q-21 5 0-10 21 5 31 1L26 5Q0 8-26 5Z"/>
      <path fill="none" stroke="#913c24" strokeWidth="2" d="M-23 6H23M-19 14H19"/>
    </g>)}
  </g>;
}
export default function Kyoto() {
  return <svg className="landscape" viewBox="0 0 660 180" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">
    <defs>
      <filter id="paper"><feTurbulence type="fractalNoise" baseFrequency=".54" numOctaves="3" stitchTiles="stitch"/></filter>
      <linearGradient id="sky" x2="0" y2="1"><stop stopColor="#e5ddbd"/><stop offset=".65" stopColor="#f7edcf"/></linearGradient>
      <linearGradient id="mist"><stop stopColor="#f7edd6"/><stop offset=".32" stopColor="#f7edd6" stopOpacity=".94"/><stop offset=".64" stopColor="#f7edd6" stopOpacity="0"/></linearGradient>
    </defs>
    <path fill="url(#sky)" d="M0 0H660V180H0Z"/>
    <circle cx="414" cy="61" r="41" fill="#e9693f"/>
    <path fill="#fbefd6" opacity=".8" d="M330 47h76l-44 3h-73zm81 29h112l-68 3H400zm94-44h97l-82 3h-38Z"/>
    <path fill="#b6bda5" d="m120 110 94-40 16 5 32-12 16 1 19-10 53 24 20-4 28 13 31-4 24-11 49 13 15-11 17 3 42-24 11 1 73-32v158H120"/>
    <path fill="#8ca698" d="m137 113 122-32 20 5 20-8 45 25 41-4 12 6 52-13 38 4 24-6 65-23 21 4 63-32v141H137"/>
    <path fill="#547e75" d="M215 118Q269 76 324 111T438 110L491 99 528 117 660 62V180H215Z"/>
    <g color="#456d65">{Array.from({length:37},(_,i)=><Pine key={i} x={345+i*9} y={139-Math.max(0,i-16)*2} size={.25+Math.sin(2*i)*.16}/>)}</g>
    <path fill="#f5e4c4" d="M244 136H541L407 149 533 158H235Z"/>
    <path fill="#baac8d" d="M385 140h79l-24 2H371Zm-30 7h45l-27 1h-43Z"/>
    <Temple/>
    <path fill="#2c574f" d="M384 180Q406 156 446 150T507 135L600 95 660 88V180Z"/>
    <g color="#264f45">{[440,462,470,549,559,610,629,654].map((x,i)=><Pine key={x} x={x} y={157-i*4} size={[.51,.64,.36,.72,1.1,1.5,1.1,1.9][i]}/>)}</g>
    <path fill="#163f38" d="M205 180Q245 132 321 159T478 174L592 134 660 146V180Z"/>
    <path fill="#b74d28" d="M444 180q0-12 20-10 0-20 16-16 3-14 22-6 15-9 26 5 16-7 21 12l15 15Z"/>
    <g fill="#d77a32">{Array.from({length:36},(_,i)=><circle key={i} cx={565+i*3} cy={135+Math.sin(i*.19)*16+Math.cos(i*3)*7} r={10+i%3}/>)}</g>
    <path fill="#173931" d="M495 180Q537 158 572 163T660 137V180Z"/>
    <g stroke="#3c5348" fill="none" strokeWidth="1.4" strokeLinecap="round">
      <path d="M326 37q6-1 10 4 3-6 9-6m5-9q4-1 7 3 2-4 6-4m-58 21q4 0 7 3 2-4 5-4"/>
    </g>
    <path fill="url(#mist)" d="M0 0H660V180H0Z"/>
    <path filter="url(#paper)" opacity=".26" style={{mixBlendMode:'multiply'}} d="M0 0H660V180H0Z"/>
  </svg>;
}
