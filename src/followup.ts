export type Draft = {
  taskId: string;
  expiresAt: string;
  input: {
    title: string;
    prompt: string;
    intervalMinutes: number;
    maxExecutions: number;
  };
};
type Space = { pendingApproval?: Draft | null; drafts?: Draft[] };
export function park(s: Space) {
  const p = s.pendingApproval;
  if (p) {
    (s.drafts ??= []).unshift(p);
    delete s.pendingApproval;
  }
}
export function describe(p: Draft) {
  const i = p.input;
  return `每 ${i.intervalMinutes / 60} 小时一次，最多 ${i.maxExecutions} 次。首次在一个间隔后排队。\n\n${i.prompt}\n\n本机服务需保持运行，每次可能消耗模型额度。10 分钟内回复“确认跟进”启用，或说“先放一放”。`;
}
export function control(
  s: Space,
  raw: string,
  now: number,
  id: string,
  enable: (input: Draft["input"]) => void,
  expected?: string | null,
  target?: string,
) {
  const text = raw.replace(/[。！？!?]$/, "");
  if (/^(我来吧|我来接手|我自己来)$/.test(text)) {
    park(s);
    return "请在「背景与记录」选具体跟进。只处理下一次，选「跳过下次」；以后都自己处理，选「暂停后续」。目前没有暂停任何跟进。";
  }
  const p = s.pendingApproval;
  const drafts = s.drafts ?? [];
  const restore =
    /^(?:继续|恢复|找回|查看)(?:之前的|刚才的|上次的)?(?:跟进)?草稿$/.test(
      text,
    );
  if (restore || text === "删除草稿") {
    const d = target
      ? drafts.find((x) => x.taskId === target)
      : drafts.length === 1
        ? drafts[0]
        : null;
    if (!d)
      return drafts.length
        ? "请在「背景与记录」中选中具体草稿。"
        : "还没有暂存的跟进草稿。";
    s.drafts = drafts.filter((x) => x !== d);
    if (!restore) return "已删除这份草稿，其他跟进不变。";
    park(s);
    s.pendingApproval = {
      ...d,
      taskId: id,
      expiresAt: new Date(now + 600000).toISOString(),
    };
    return "已找回草稿，还没有启用。\n\n" + describe(s.pendingApproval);
  }
  const yes = /^(确认跟进|确认|同意|可以|好|yes)$/i.test(text);
  const no = /^(取消跟进|取消|算了|no)$/i.test(text);
  const change = text.match(
    /^(?:把次数)?(?:最多|改成|改为|改到|改|调整为)(?:最多)?\s*(\d+|[一二两三四五六七八九十])\s*次$/,
  );
  const frequency = text.match(
    /^(?:改成|改为|调整为)每(天|周|\d+小时)(?:一次)?$/,
  );
  const ask =
    /^(?:这|那)?[零一二两三四五六七八九十\d]*次(?:数)?(?:是)?怎么(?:计)?算(?:的)?$/.test(
      text,
    ) || text === "怎么算次数";
  if (!p) {
    if (
      (yes || no || frequency || ask || (change && !text.startsWith("最多"))) &&
      (drafts.length || expected || text === "确认跟进")
    )
      return (
        "当前没有待确认的计划。没有更改任何跟进。" +
        (drafts.length ? "可在「背景与记录」找回草稿。" : "")
      );
    return;
  }
  if (
    expected !== undefined &&
    expected !== p.taskId &&
    (yes || no || change || frequency || ask || text === "先放一放")
  )
    return "计划已变化，请核对最新内容。此次没有执行。";
  if (no) {
    delete s.pendingApproval;
    return "已放弃本次计划，没有新增跟进。";
  }
  if (text === "先放一放") {
    park(s);
    return "已存入「背景与记录」。说“继续草稿”可以找回。";
  }
  if (!yes && !change && !frequency && !ask) {
    park(s);
    return;
  }
  if (Date.parse(p.expiresAt) <= now) {
    park(s);
    return "确认已过期，计划仍在草稿里。请先找回草稿再确认。";
  }
  if (ask)
    return (
      "每排队一次就计一次，执行失败也计入上限。追问不计次数，也不会开始执行。\n\n" +
      describe(p).split("本机服务")[0] +
      "原确认期限不变。"
    );
  if (frequency) {
    const hours =
      frequency[1] === "天"
        ? 24
        : frequency[1] === "周"
          ? 168
          : parseInt(frequency[1]);
    if (hours < 1 || hours > 168) return "间隔限 1–168 小时，原计划未变。";
    s.pendingApproval = {
      ...p,
      taskId: id,
      input: { ...p.input, intervalMinutes: hours * 60 },
      expiresAt: new Date(now + 600000).toISOString(),
    };
    return (
      `间隔从 ${p.input.intervalMinutes / 60} 小时改为 ${hours} 小时，请重新确认。\n\n` +
      describe(s.pendingApproval)
    );
  }
  if (change) {
    const n =
      change[1] === "两"
        ? 2
        : Number(change[1]) || "零一二三四五六七八九十".indexOf(change[1]);
    if (n < 1 || n > 10) return "次数限 1–10 次，原计划未变。";
    const before = p.input.maxExecutions;
    s.pendingApproval = {
      ...p,
      taskId: id,
      input: { ...p.input, maxExecutions: n },
      expiresAt: new Date(now + 600000).toISOString(),
    };
    return (
      `次数从 ${before} 次改为 ${n} 次，请重新确认。\n\n` +
      describe(s.pendingApproval)
    );
  }
  if (!/^确认跟进$/.test(text))
    return "还没有启用。请说“确认跟进”，或点击计划上的确认按钮。";
  enable(p.input);
  delete s.pendingApproval;
  return `已启用跟进：每 ${p.input.intervalMinutes / 60} 小时一次，最多 ${p.input.maxExecutions} 次。可随时在「背景与记录」接手。`;
}
