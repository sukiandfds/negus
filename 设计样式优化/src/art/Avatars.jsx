import { FolderClosed, ListChecks, UsersRound } from 'lucide-react';

export function Mark() {
  return <svg viewBox="0 0 40 40" width="38" height="38" fill="none" aria-hidden="true">
    <path fill="#9ad5b6" d="M4 34V10a6 6 0 0 1 6-6h4v20z"/>
    <path fill="#fffdf2" d="M4 10c0-5 7-9 11-4l21 24c0 5-7 9-11 4L4 10Z"/>
    <path fill="#9ad5b6" d="M26 16 36 6v24L26 19z"/>
  </svg>;
}
const palette = {
  fox:['#ffdba9','#ec7833'],owl:['#d4e4fa','#526d93'],cat:['#ceded4','#354944'],
  bear:['#f3dac7','#a36343'],rabbit:['#e5dcfa','#fffaf0'],bird:['#f9eab6','#326e83']
};
const icons = {group:[UsersRound,'#dcd9f8','#61549d'],folder:[FolderClosed,'#f5e4b9','#9b6a26'],check:[ListChecks,'#d5e9e3','#2b715c']};

function Portrait({face}) {
  if(face==='logo')return <Mark/>;
  if(face==='me')return <svg viewBox="0 0 64 64">
    <path fill="#dfdbbb" d="M0 0h64v64H0Z"/><circle fill="#ef8858" cx="42" cy="20" r="10"/>
    <path fill="#779892" d="M0 36 20 15 50 49H0"/><path fill="#446564" d="m0 51 34-21 30 21v13H0"/>
    <path fill="#213e38" d="m0 49 23 3L64 32v32H0"/>
  </svg>;
  if(icons[face]){const [Icon,bg,color]=icons[face];return <span style={{background:bg,color}}><Icon size="56%" strokeWidth={1.8}/></span>}
  const [bg,fur]=palette[face]||palette.fox;
  const owl=face==='owl', fox=face==='fox', cat=face==='cat', bear=face==='bear', bird=face==='bird';
  return <svg viewBox="0 0 64 64" aria-hidden="true">
    <path fill={bg} d="M0 0h64v64H0Z"/>
    <path fill={fur} d="M10 68Q11 44 32 44T54 68"/>
    {bear?<g fill={fur}><circle cx="15" cy="22" r="9"/><circle cx="49" cy="22" r="9"/></g>:
    face==='rabbit'? <g fill={fur}><ellipse cx="23" cy="21" rx="6" ry="20" transform="rotate(-12 23 21)"/><ellipse cx="41" cy="21" rx="6" ry="20" transform="rotate(12 41 21)"/></g>:
    !bird&&<path fill={fur} d="M10 35 9 9Q19 11 28 20H36Q45 11 55 9L54 36"/>}
    <ellipse fill={fur} cx="32" cy="37" rx="23" ry="21"/>
    {fox&&<><path fill="#fff3d9" d="M7 37Q21 33 32 46 43 33 57 37 53 55 32 57 11 55 7 37"/><path fill="#7f3924" d="m13 15 8 6-7 5m37-11-8 6 7 5"/></>}
    {owl&&<g fill="#fff5dc"><circle cx="22" cy="35" r="12"/><circle cx="42" cy="35" r="12"/></g>}
    {bear&&<ellipse cx="32" cy="43" rx="11" ry="9" fill="#f6d9b7"/>}
    {cat&&<path d="M15 44 5 42m10 5L6 49m43-5 10-2m-10 5 9 2" stroke="#f9e7c4" strokeWidth="1.4"/>}
    {bird&&<ellipse cx="32" cy="48" rx="19" ry="15" fill="#fff2d9"/>}
    <g fill={cat||bird?'#fff4c8':'#252a26'}><ellipse cx="23" cy="35" rx={owl?4:2.2} ry={owl?4.6:2.9}/><ellipse cx="41" cy="35" rx={owl?4:2.2} ry={owl?4.6:2.9}/></g>
    {owl||bird?<path fill="#faab42" d="m26 41 6-4 6 4-6 6Z"/>:<>
      <path fill={cat?'#ffa785':'#342921'} d="M28 41Q32 39 36 41 35 45 32 45T28 41"/>
      <path fill="none" stroke={cat?'#fff1d8':'#422e24'} strokeWidth="1.5" strokeLinecap="round" d="M32 44v2q-2 3-5 1m5-1q2 3 5 1"/>
    </>}
    <path fill={fox?'#137968':owl?'#ca6741':cat?'#597ec4':'#597f78'} d="M13 53Q32 61 51 53L55 64H9"/>
  </svg>;
}
export function Avatar({face,size=44,active=false}) {
  return <span className="avatar" style={{width:size,height:size}}>
    <span className="portrait"><Portrait face={face}/></span>{active&&<i/>}
  </span>;
}
