import { deviceKey } from '../../../shared/device';
import { useMemo, useRef, useState } from "react";
import { MessageCircleQuestion } from "lucide-react";
import type { UserInputRequest } from "../../execution/model/types";
import { executionApi } from "../../execution/data/executionApi";
import styles from "./UserInputDialog.module.css";

const otherValue = "__negus_other__";

export function UserInputDialog({ request, onSubmit }: {
  request: UserInputRequest;
  onSubmit: (answers: Record<string, { answers: string[] }>) => Promise<boolean>;
}) {
  const modal = Boolean(request.required || request.questions.some(q => q.isSecret));
  const key = deviceKey("negus-question:") + JSON.stringify([request.threadId, request.turnId, request.requestId]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [collapsed, setCollapsed] = useState(false);
  const [editError, setEditError] = useState("");
  const [draft, setDraft] = useState<Record<string, string>>(() => {
    if (!modal) try {
      const saved = JSON.parse(sessionStorage.getItem(key) || "null");
      if (saved && typeof saved === "object") return saved;
    } catch { /* storage disabled */ }
    return {};
  });
  const lastTouch = useRef(0);
  function change(id: string, value: string) {
    const next = {...draft, [id]:value};
    setDraft(next);
    if (modal) return;
    try { sessionStorage.setItem(key, JSON.stringify(next)); } catch { /* keep in memory */ }
    if (request.expiresAt && Date.now() - lastTouch.current >= 750) {
      lastTouch.current = Date.now();
      void executionApi.editingQuestion(request).then(() => setEditError("")).catch(() => {
        lastTouch.current = 0;
        setEditError("延长等待失败，请检查连接并重试");
      });
    }
  }
  const answers = useMemo(() => {
    const result: Record<string, { answers: string[] }> = {};
    for (const question of request.questions) {
      const value = draft[question.id] === otherValue ? draft["text:"+question.id] : draft[question.id];
      const answer = String(value || "");
      if (answer.trim()) result[question.id] = { answers: [modal ? answer.trim() : answer] };
    }
    return result;
  }, [draft, modal, request.questions]);

  const complete = request.questions.length > 0
    && request.questions.every((question) => answers[question.id]?.answers.length);

  return (
    <div className={modal ? styles.backdrop : styles.dock}>
      <section className={modal ? styles.dialog : styles.card} role={modal ? "dialog" : "region"} aria-modal={modal || undefined} aria-labelledby="user-input-title">
        <header className={styles.header}>
          <span className={styles.icon} aria-hidden="true"><MessageCircleQuestion /></span>
          <div>
            <h2 id="user-input-title">{modal ? "Codex 需要您的选择" : "补充回答"}</h2>
            <p>{modal ? "回答后，当前任务会继续执行" : request.isBlocking
              ? "30 秒未输入将继续已授权的工作" : "30 秒未输入将关闭，不代您选择"}</p>
          </div>
          {!modal && <button className={styles.toggle} type="button" aria-expanded={!collapsed}
            onClick={() => setCollapsed(!collapsed)}>{collapsed ? "展开" : "收起"}</button>}
        </header>

        <form hidden={collapsed} className={styles.form} onSubmit={(event) => {
          event.preventDefault();
          if (!complete || busy) return;
          setBusy(true);
          setError("");
          void onSubmit(answers).then(ok => {
            if (ok && !modal) try { sessionStorage.removeItem(key); } catch { /* storage disabled */ }
          }).catch(reason => {
            setError(reason instanceof Error ? reason.message : "提交失败，请重试");
          }).finally(() => setBusy(false));
        }}>
          <div className={styles.questions}>
            {request.questions.map((question, questionIndex) => (
              <fieldset className={styles.question} key={question.id}>
                <legend hidden={!modal && !question.header && request.questions.length === 1}>
                  {request.questions.length > 1 ? <span>{questionIndex + 1}</span> : null}
                  {question.header || (question.options?.length ? "请选择" : "请补充")}
                </legend>
                <p>{question.question}</p>
                {question.options?.length ? (
                  <div className={styles.options}>
                    {question.options.map((option) => (
                      <label className={styles.option} key={option.label}>
                        <input
                          type="radio"
                          name={question.id}
                          value={option.label}
                          checked={draft[question.id] === option.label}
                          onChange={() => change(question.id, option.label)}
                        />
                        <span><strong>{option.label}</strong>{option.description ? <small>{option.description}</small> : null}</span>
                      </label>
                    ))}
                    {question.isOther ? (
                      <label className={`${styles.option} ${styles.other}`}>
                        <input
                          type="radio"
                          name={question.id}
                          value={otherValue}
                          checked={draft[question.id] === otherValue}
                          onChange={() => change(question.id, otherValue)}
                        />
                        <span>
                          <strong>其他</strong>
                          <input
                            className={styles.otherInput}
                            type={question.isSecret ? "password" : "text"}
                            value={draft["text:"+question.id] || ""}
                            aria-label="自填回答" autoComplete="off"
                            placeholder="请输入您的回答"
                            onFocus={() => { if (draft[question.id] !== otherValue) change(question.id, otherValue); }}
                            onChange={(event) => change("text:"+question.id, event.currentTarget.value)}
                          />
                        </span>
                      </label>
                    ) : null}
                  </div>
                ) : (
                  <input
                    className={styles.textInput}
                    type={question.isSecret ? "password" : "text"}
                    value={draft[question.id] || ""}
                    autoComplete="off"
                    placeholder="请输入您的回答"
                    onChange={(event) => change(question.id, event.currentTarget.value)}
                  />
                )}
              </fieldset>
            ))}
          </div>
          {error || editError ? <p className={styles.error} role="alert">{error || editError}</p> : null}
          <footer className={styles.footer}>
            <button type="submit" disabled={!complete || busy}>{busy ? "正在提交" : modal ? "提交并继续" : "发送回答"}</button>
          </footer>
        </form>
      </section>
    </div>
  );
}
