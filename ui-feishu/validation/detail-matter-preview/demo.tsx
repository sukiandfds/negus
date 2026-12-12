import {createRoot} from 'react-dom/client';
import {StatusPanel as Current} from './Current';
import {StatusPanel as Proposal} from './Proposal';
const Panel=location.search.includes('proposal')?Proposal:Current;
createRoot(document.getElementById('root')!).render(<Panel thread="preview" revision="1" name="技术研发" connected status={{} as any} context={{} as any} goal={null} onStop={async()=>false} onClose={()=>{}} controls={null}/>);
