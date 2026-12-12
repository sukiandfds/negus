import {ChevronRight} from 'lucide-react';
export function fileName(ref:string) {
  return ref.split('#')[0].split(/[\\/]/).pop() || ref;
}

export function FileReference({value}:{value:string}) {
  const files=value.split(/[、，,;；\n]/).map(part=>part.trim()).filter(Boolean);
  const name=fileName(files[0] || value);
  const label=files.length>1 ? `${name} 等 ${files.length} 个文件` : name;
  if(label===value)return <code>{value}</code>;
  return <details className="sp-reference">
    <summary>{label}<ChevronRight size={13}/></summary>
    <code>{value}</code>
  </details>;
}

// Keep URLs intact. Only shorten file paths in prose, never modify the stored text.
export function TopicText({text,compact=false}:{text:string;compact?:boolean}) {
  const parts=text.split(/(https?:\/\/[^\s，。]+|(?:[A-Za-z]:)?(?:[\w.@-]*[\\/])+[\w\p{Script=Han}@.-]+\.[a-zA-Z0-9]+(?:#[\w-]+)?)/gu);
  return parts.map((part,i)=>{
    if(i%2===0 || part.includes('://'))return part;
    return compact ? fileName(part) : <FileReference key={i} value={part}/>;
  });
}

export function Requirement({value}:{value:string}) {
  const id=value.match(/(?:^|[\\/])([A-Z]+-\d+)[\\/]/)?.[1];
  const name=fileName(value).replace(/\.md$/i,'');
  return <div className="sp-detail">
    <span className="sp-tag sp-requirement">关联需求</span>
    <strong>{id ? `${id} · ${name}` : name}</strong>
    {name!==value && <FileReference value={value}/>}
  </div>;
}

