import type { Draft } from "./followup";
import { useEffect, useRef, useState, type FormEvent } from "react";
import ReactMarkdown from "react-markdown";
import { ArrowUp, ArrowUpRight, Sparkles, X } from "lucide-react";
import "./personal.css";
type Usage = {
  inputTokens?: number | null;
  outputTokens?: number | null;
  cost?: number | null;
};
type Task = {
  id: string;
  text: string;
  status: string;
  stage?: string;
  routineId?: string;
  runId?: string;
  createdAt: string;
  answer?: string;
  error?: string;
  usage?: Usage;
  planningUsage?: Usage;
  sources?: { id: string; url: string; title: string }[];
  prototype?: { title: string; version: number };
};
type Space = {
  pendingApproval?: Draft;
  drafts?: Draft[];
  tasks: Task[];
  goals: { id: string; text: string; done: boolean }[];
  routines: {
    id: string;
    title: string;
    enabled: boolean;
    executions: number;
    maxExecutions: number;
    nextAt?: string;
    intervalMinutes: number;
  }[];
};
type Props = {
  project: {
    id: string;
    name: string;
    memory: { id: string; text: string; status?: string }[];
  };
  api: (path: string, options?: RequestInit) => Promise<any>;
  openRun: (id: string) => void;
  openProject: () => void;
  refresh: () => Promise<void>;
  runtime?: { installed?: boolean; foundryAvailable?: boolean };
  cloud?: boolean;
  demo?: boolean;
};
const final = (t: Task) =>
  ["completed", "failed", "cancelled"].includes(t.status);
const status: Record<string, string> = {
  queued: "已接下任务",
  planning: "正在理解任务",
  starting: "准备执行",
  running: "正在执行",
  completed: "已完成",
  failed: "未完成",
  cancelled: "已取消",
};
export default function PersonalHome({
  project,
  api,
  openRun,
  openProject,
  refresh,
  runtime,
  cloud,
  demo,
}: Props) {
  const [space, setSpace] = useState<Space | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [text, setText] = useState(""),
    [context, setContext] = useState(false);
  const thread = useRef<HTMLDivElement>(null),
    follow = useRef(true);
  const base = `/agent/personal/${encodeURIComponent(project.id)}`;
  useEffect(() => {
    let alive = true;
    setSpace(null);
    setError("");
    const load = async () => {
      try {
        const next = await api(base);
        if (alive) setSpace(next);
      } catch (e) {
        if (alive) setError((e as Error).message);
      }
    };
    void load();
    const timer = setInterval(() => void load(), 2500);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [project.id]);
  useEffect(() => {
    if (follow.current && thread.current)
      thread.current.scrollTop = thread.current.scrollHeight;
  }, [space]);
  async function act(
    message: string,
    target?: string,
    routine?: string,
    enabled = false,
    skipAt?: string,
  ) {
    if (busy || cloud) return;
    setBusy(true);
    setError("");
    try {
      await api(base + (routine ? "/routines/" + routine : "/chat"), {
        method: routine ? "PATCH" : "POST",
        body: JSON.stringify(
          routine
            ? { enabled, skipAt }
            : {
                text: message,
                target,
                expected: space?.pendingApproval?.taskId ?? null,
              },
        ),
      });
      if (!routine) {
        follow.current = true;
        setContext(false);
      }
      setSpace(await api(base));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || !text.trim() || cloud) return;
    setBusy(true);
    setError("");
    try {
      await api(base + "/chat", {
        method: "POST",
        body: JSON.stringify({
          text: text.trim(),
          expected: space?.pendingApproval?.taskId ?? null,
        }),
      });
      setText("");
      follow.current = true;
      setSpace(await api(base));
      void refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function cancel(t: Task) {
    setBusy(true);
    setError("");
    try {
      await api(base + `/tasks/${t.id}`, {
        method: "PATCH",
        body: JSON.stringify({ cancel: true }),
      });
      setSpace(await api(base));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const pending = space?.pendingApproval;
  const expired = pending && Date.parse(pending.expiresAt) <= Date.now();
  const active = space?.tasks.filter((t) => !final(t)).length || 0;
  return (
    <div className="pa-home pa-chat-first">
      <header className="pa-head">
        <div>
          <span className="pa-kicker">YIBAN · YOUR PERSONAL AGENT</span>
          <h1>今天，想让我帮你跟进什么？</h1>
          <p>{project.name} · 进展、结果和下一步，都在这段对话里。</p>
        </div>
        <button
          className="pa-context-toggle"
          aria-expanded={context}
          onClick={() => setContext(!context)}
        >
          {context ? "收起" : "背景与记录"}
          {!context &&
            !!space?.drafts?.length &&
            " · " + space.drafts.length + " 份草稿"}
        </button>
      </header>
      <div className={`pa-layout ${context ? "with-context" : ""}`}>
        <section className="pa-main" aria-label="与亦伴对话">
          <div className="pa-chat-status">
            <span className="pa-presence">
              <span />
              {demo
                ? "公开示例 · 不调用模型"
                : cloud
                  ? "需要本机服务"
                  : "本机运行"}
            </span>
            <span>
              {active ? `${active} 件事正在推进` : "准备好接下你的下一件事"}
            </span>
          </div>
          <div
            className="pa-thread"
            ref={thread}
            onScroll={() => {
              const el = thread.current;
              if (el)
                follow.current =
                  el.scrollHeight - el.scrollTop - el.clientHeight < 70;
            }}
            aria-live="polite"
            aria-relevant="additions text"
          >
            {!space && !error && <p>正在接上你的对话…</p>}
            {space && !space.tasks.length && (
              <div className="pa-empty">
                <Sparkles size={30} />
                <h2>不必先设计工作流。</h2>
                <p>
                  直接告诉我任务。我会读取项目背景，选择已有能力；缺少关键信息时，再问你。
                </p>
                <div className="pa-examples">
                  <p>
                    “研究这个竞品，判断对我的项目有什么价值，写一份需求草稿。”
                  </p>
                  <p>“记住我的目标：把产品研究做成可检查的作品。”</p>
                  <button
                    className="pa-try"
                    onClick={() => setText("每天回顾项目进展，最多三次")}
                  >
                    试试定期跟进 ↗
                  </button>
                </div>
              </div>
            )}
            {space?.tasks.slice(-50).map((t) => (
              <article className="pa-exchange" key={t.id}>
                <div className="pa-user">
                  <small>你</small>
                  <p>{t.text}</p>
                </div>
                <div className="pa-reply">
                  <div className="pa-reply-head">
                    <span className="pa-avatar">亦</span>
                    <strong>亦伴</strong>
                    <span className={`pa-state ${t.status}`}>
                      {status[t.status] || t.status}
                    </span>
                  </div>
                  {t.error ? (
                    <p className="pa-task-error">{t.error}</p>
                  ) : t.answer ? (
                    <ReactMarkdown>{t.answer}</ReactMarkdown>
                  ) : (
                    <p className="pa-muted">
                      {t.stage ||
                        (t.status === "queued"
                          ? "我接下了，正在准备下一步。"
                          : t.status === "cancelled"
                            ? "已取消这件事。"
                            : "正在处理，结果会回到这里。")}
                    </p>
                  )}
                  {!final(t) && t.answer && (
                    <p className="pa-muted">{t.stage || "正在推进…"}</p>
                  )}
                  {!!t.sources?.length && (
                    <details className="pa-inline-details">
                      <summary>依据 · {t.sources.length} 个来源</summary>
                      {t.sources.map((s) => (
                        <p key={s.id}>
                          <a href={s.url} target="_blank" rel="noreferrer">
                            {s.title || s.url}
                          </a>
                        </p>
                      ))}
                    </details>
                  )}
                  {t.prototype && (
                    <p>
                      已保存原型：{t.prototype.title} · 第 {t.prototype.version}{" "}
                      版
                    </p>
                  )}
                  {(t.usage || t.planningUsage || t.runId || !final(t)) && (
                    <details className="pa-inline-details">
                      <summary>执行记录{!final(t) ? "与取消" : ""}</summary>
                      {t.planningUsage && (
                        <p>
                          任务理解：输入 {t.planningUsage.inputTokens ?? "未知"}{" "}
                          / 输出 {t.planningUsage.outputTokens ?? "未知"} tokens
                          · 费用 {t.planningUsage.cost ?? "未报告"}
                        </p>
                      )}
                      {t.usage && (
                        <p>
                          任务执行：输入 {t.usage.inputTokens ?? "未知"} / 输出{" "}
                          {t.usage.outputTokens ?? "未知"} tokens · 费用{" "}
                          {t.usage.cost ?? "未报告"}
                        </p>
                      )}
                      {t.runId && (
                        <button onClick={() => openRun(t.runId!)}>
                          查看完整交付与原型 <ArrowUpRight size={14} />
                        </button>
                      )}
                      {!t.runId && !final(t) && (
                        <button disabled={busy} onClick={() => void cancel(t)}>
                          <X size={14} />
                          取消这件事
                        </button>
                      )}
                    </details>
                  )}
                </div>
              </article>
            ))}
            {pending && (
              <section className="pa-plan" key={pending.taskId}>
                <strong>
                  {expired ? "已过期 · 尚未启用" : "等你确认 · 尚未启用"}
                </strong>
                <div>{pending.input.prompt}</div>每{" "}
                {pending.input.intervalMinutes / 60} 小时 · 最多{" "}
                {pending.input.maxExecutions} 次
                <div>
                  {!expired && (
                    <>
                      <button disabled={busy} onClick={() => act("确认跟进")}>
                        {demo ? "确认示例" : "确认跟进"}
                      </button>
                      <button disabled={busy} onClick={() => act("次数怎么算")}>
                        次数怎么算
                      </button>
                    </>
                  )}
                  <button disabled={busy} onClick={() => act("先放一放")}>
                    先放一放
                  </button>
                  <button disabled={busy} onClick={() => act("取消跟进")}>
                    放弃
                  </button>
                </div>
                {expired
                  ? "先保存，再从背景与记录找回。"
                  : "可以直接说「改成五次」。换话题会自动保存草稿。"}
              </section>
            )}
          </div>
          {error && (
            <div className="pa-error" role="alert">
              {error}
            </div>
          )}
          <form className="pa-composer" onSubmit={submit}>
            <label htmlFor="pa-message">告诉亦伴</label>
            <textarea
              id="pa-message"
              value={text}
              maxLength={8000}
              onChange={(e) => setText(e.target.value)}
              placeholder="帮我做什么？也可以接着上一件事说。"
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing
                ) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
            />
            <div>
              <span>
                {busy ? "正在提交…" : "Enter 发送 · Shift + Enter 换行"}
              </span>
              <button
                disabled={busy || cloud || !text.trim()}
                type="submit"
                aria-label="发送给亦伴"
              >
                <ArrowUp size={20} />
              </button>
            </div>
          </form>
          <p className="pa-footnote">
            {demo
              ? "这是交互示例；真实研究与后台跟进需要本机版本。"
              : "研究与原型可调用；邮件、日历和电脑操作尚未接入。关闭页面可继续，关机或停服务后停止。"}
          </p>
        </section>
        {context && (
          <aside className="pa-side">
            {!!space?.drafts?.length && (
              <section className="pa-card">
                <h2>跟进草稿 · 未启用</h2>
                {space.drafts.map((d) => (
                  <div className="pa-plan" key={d.taskId}>
                    <strong>{d.input.prompt}</strong>
                    <div>
                      每 {d.input.intervalMinutes / 60} 小时 · 最多{" "}
                      {d.input.maxExecutions} 次
                    </div>
                    <button
                      disabled={busy}
                      onClick={() => act("继续草稿", d.taskId)}
                    >
                      继续编辑
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => act("删除草稿", d.taskId)}
                    >
                      删除草稿
                    </button>
                  </div>
                ))}
              </section>
            )}
            <section className="pa-card">
              <h2>正在记住的方向</h2>
              {space?.goals
                .filter((g) => !g.done)
                .map((g) => (
                  <p className="pa-memory" key={g.id}>
                    {g.text}
                  </p>
                ))}
              <p>直接说“记住我的目标：…”即可添加。</p>
            </section>
            <section className="pa-card">
              <h2>正在跟进</h2>
              {space?.routines.map((r) => {
                const last = space.tasks
                  .filter((t) => t.routineId === r.id)
                  .at(-1);
                const full = r.executions >= r.maxExecutions;
                return (
                  <div className="pa-plan" key={r.id}>
                    <strong>{r.title}</strong>
                    <div>
                      已排队 {r.executions}/{r.maxExecutions} 次 · 每{" "}
                      {r.intervalMinutes / 60} 小时
                    </div>
                    <div>
                      {full
                        ? "已达上限"
                        : r.enabled
                          ? (demo ? "模拟下次 " : "下次 ") +
                            new Date(r.nextAt!).toLocaleString()
                          : "已暂停"}
                    </div>
                    {last && (
                      <div>
                        最近一次 · {status[last.status]}{" "}
                        {new Date(last.createdAt).toLocaleString()}
                      </div>
                    )}
                    {r.enabled && r.nextAt && (
                      <button
                        disabled={busy}
                        onClick={() => act("", undefined, r.id, true, r.nextAt)}
                      >
                        跳过下次
                      </button>
                    )}
                    {(!full || (last && !final(last) && !last.runId)) && (
                      <button
                        disabled={busy}
                        onClick={() =>
                          act("", undefined, r.id, !r.enabled && !full)
                        }
                      >
                        {r.enabled || full ? "暂停后续" : "恢复跟进"}
                      </button>
                    )}
                  </div>
                );
              })}
              <p>
                跳过下次不扣次数。暂停会停止后续排队并取消尚未启动的委托。已启动的执行需在详情中单独取消。
              </p>
            </section>
            <section className="pa-card">
              <h2>项目背景与确认记忆</h2>
              {project.memory
                .filter((m) => !m.status || m.status === "active")
                .slice(0, 4)
                .map((m) => (
                  <p className="pa-memory" key={m.id}>
                    {m.text}
                  </p>
                ))}
              <button onClick={openProject}>
                查看、更正项目资料 <ArrowUpRight size={14} />
              </button>
            </section>
            <section className="pa-card">
              <h2>可用能力</h2>
              <p>
                {demo
                  ? "公开页面使用标注示例"
                  : runtime?.installed
                    ? "nanobot 已就绪"
                    : "nanobot 未就绪"}
              </p>
              <p>
                {runtime?.foundryAvailable
                  ? "造物已连接"
                  : "造物状态见本机设置"}
              </p>
              <p>
                定期跟进有次数上限，授权可在对话中撤回；新跟进先说明范围和消耗。
              </p>
            </section>
          </aside>
        )}
      </div>
    </div>
  );
}
