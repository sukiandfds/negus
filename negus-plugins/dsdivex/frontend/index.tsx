import { useState } from 'react';
import styles from './page.module.css';

export default function BackgroundBrowser({ onBack }: { onBack: () => void }) {
  const [status, setStatus] = useState('');
  return <main className={styles.page}>
    <button className={styles.back} onClick={onBack}>‹ 返回</button>
    <h2>DSDiveX 后台浏览器</h2>
    <p>在 Negus 对话中发送指令。默认使用独立浏览器查公开网页；需要已登录账号时，在指令中说明用已登录的专用 Chrome（可指定模型与代理）。专用模式请提供固定工作页的完整网址。只读可跳过模型，视觉操作保留已填内容，仅滚动或填写空白普通文本框。</p>
    <form className={styles.form} onChange={() => setStatus('')} onSubmit={async event => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const command = '用 DSDiveX 在后台打开 ' + data.get('url') + '，' + data.get('goal');
      try {
        await navigator.clipboard.writeText(command);
        setStatus('已复制，请粘贴到对话中发送。');
      } catch {
        setStatus(command);
      }
    }}>
      <label>公开网址<input name="url" type="url" pattern="https://.+" placeholder="https://" required maxLength={2048} /></label>
      <label>任务<textarea name="goal" required maxLength={1200} rows={4} placeholder="描述您要操作的内容" /></label>
      <button className="ui-primary" type="submit">复制对话指令</button>
      <output>{status}</output>
    </form>
  </main>;
}
