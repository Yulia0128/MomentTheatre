import { clone, id } from './model.js';

export function branchesOf(stories, source) {
  if (!source.branch) return [source];
  return stories.filter(item => item.branch?.group === source.branch.group)
    .sort((a, b) => Number(!!a.branch.through) - Number(!!b.branch.through) || a.createdAt - b.createdAt);
}

export function branchTitle(family, source) {
  const base = source.title.replace(/ · 分支 \d+$/, '').slice(0, 100);
  const titles = new Set(family.map(item => item.title));
  let n = 1;
  while (titles.has(`${base} · 分支 ${n}`)) n++;
  return `${base} · 分支 ${n}`;
}

// A group is only a navigation aid. Reading and continuing never resolve a parent.
export function forkStory(stories, source, index, name) {
  const chapter = source.chapters[index];
  if (!stories.includes(source) || !Number.isInteger(index) || !chapter) throw Error('原章节已变化，请重新选择。');
  if (source.mode === 'html' || !chapter.complete) throw Error('只能从已完成的正文或小手机章节创建分支。');
  if (stories.length >= 10000) throw Error('番外数量已达上限，请先整理故事。');
  const title = name.trim();
  if (!title || title.length > 120) throw Error('请填写 1 到 120 字的分支标题。');
  if (branchesOf(stories, source).some(item => item.title === title)) throw Error('这条路线已有同名作品，请换一个标题。');

  const group = source.branch?.group || id(), through = index + 1, now = Date.now();
  const original = { ...source, saved: true, branch: source.branch || { group, through: 0 } };
  const fork = clone({
    ...source, id: id(), title, branch: { group, through }, saved: true, syncConflict: false,
    chapters: source.chapters.slice(0, through),
    summaries: source.summaries.filter(summary => summary.through <= through),
    continuationDraft: '', continuationMode: chapter.mode || source.mode,
    createdAt: now, updatedAt: now,
  });
  for (const item of fork.chapters) item.id = id();
  return [fork, ...stories.map(item => item === source ? original : item)];
}
