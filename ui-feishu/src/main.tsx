import { restoreDirectory } from '../shared/features/project-directory/data/projectDirectoryApi';
import { createRoot } from 'react-dom/client';
import { FeishuApp } from './FeishuApp';
import { restoreConversationCache } from '../shared/features/conversations/data/conversationSnapshot';
import './style.css';
import { prepareMobileChat } from '../shared/features/conversations/model/chatRoute';

prepareMobileChat();
let viewportFrame = 0;
const resize = () => {
  cancelAnimationFrame(viewportFrame);
  viewportFrame = requestAnimationFrame(() => {
    document.documentElement.style.setProperty('--app-viewport-height', `${window.visualViewport?.height || innerHeight}px`);
    document.documentElement.style.setProperty('--app-viewport-offset-top', `${window.visualViewport?.offsetTop || 0}px`);
  });
};
resize();
window.addEventListener('resize', resize);
window.visualViewport?.addEventListener('resize', resize);
window.visualViewport?.addEventListener('scroll', resize);
void restoreConversationCache().then(snapshot => {
  restoreDirectory(snapshot?.projects, snapshot?.pins);
  createRoot(document.getElementById('root')!).render(<FeishuApp />);
});
