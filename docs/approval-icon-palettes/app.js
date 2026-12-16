/** 离线审批图标选色页。只读取同目录的配色和图标，收藏保存在浏览器中。 */
"use strict";

const storageKey = "approval-palette-v1";
const palettes = paletteGroups.flatMap((group) =>
  group.palettes.map(([id, name, ...colors]) => ({
    id,
    name,
    colors,
    group,
    solid: approvalIcons.every((_, i) => colors[2 * i] === colors[2 * i + 1]),
  })),
);
const favorites = readFavorites();
let currentGroup = paletteGroups[0];
let selected = palettes[1];

/** 当前页面的元素查询入口。 */
function element(selector) {
  return document.querySelector(selector);
}

/** 本地收藏的有效方案编号，浏览器限制文件存储时从空集合开始。 */
function readFavorites() {
  try {
    const ids = JSON.parse(localStorage.getItem(storageKey) || "[]");
    if (Array.isArray(ids))
      return new Set(
        palettes.filter((p) => ids.includes(p.id)).map((p) => p.id),
      );
  } catch {
    // 本地文件可能没有存储权限，仍可在当前页面收藏。
  }
  return new Set();
}

/** 单层图标。未指定颜色时沿用当前文字颜色。 */
function layer(path, color) {
  return `<svg aria-hidden="true" width="1em" height="1em" viewBox="0 0 20 20" fill="currentColor" ${color ? 'color="#' + color + '"' : ""}><path d="${path}"/></svg>`;
}

/** 单项审批图标。No 只显示 Regular，Yes 按配色决定是否在 Filled 上叠加轮廓。 */
function icon(index, palette) {
  const { filled, regular } = approvalIcons[index];
  if (!palette) return "<i>" + layer(regular) + "</i>";
  const fill = palette.colors[index * 2],
    outline = palette.colors[index * 2 + 1];
  return (
    "<i>" +
    layer(filled, fill) +
    (fill === outline ? "" : layer(regular, outline)) +
    "</i>"
  );
}

/** 一组三项审批的 24px 预览，可单独指定哪一项为 Yes。 */
function preview(palette, only) {
  return (
    "<article>" +
    approvalIcons
      .map((_, i) =>
        icon(i, only === undefined || only === i ? palette : undefined),
      )
      .join("") +
    "</article>"
  );
}

/** 复制内容按页面列顺序排列。浏览器拒绝写入剪贴板时选中文本，方便手动复制。 */
async function copyColors() {
  const { id, name, colors } = selected;
  const text = [
    id + " " + name,
    ...["DP", "Security", "Owner"].map(
      (n, j) => n + "  #" + colors[j * 2] + "  #" + colors[j * 2 + 1],
    ),
  ].join("\n");
  const button = element("#copy");
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = "已复制";
  } catch {
    const box = element("#copybox");
    box.value = text;
    box.hidden = false;
    box.select();
    if (document.execCommand?.("copy")) {
      box.hidden = true;
      button.textContent = "已复制";
    } else {
      button.textContent = "请手动复制";
      box.scrollIntoView({ block: "center" });
    }
  }
}

/** 当前选中的方案，同步更新高亮和底部的四种审批组合。 */
function selectPalette(palette) {
  selected = palette;
  document.querySelectorAll(".row").forEach((row) => {
    const active = row.id === palette.id;
    row.classList.toggle("active", active);
    row.querySelector(".pick").setAttribute("aria-pressed", String(active));
  });
  element("footer").innerHTML =
    `<span>${palette.id} · ${palette.name}<small>Yes / No 混排</small></span>${preview(palette)}${approvalIcons.map((_, i) => preview(palette, i)).join("")}<button id="copy">复制 HEX</button>`;
  element("#copybox").hidden = true;
  element("#copy").onclick = copyColors;
}

/** 一行可收藏的方案，左侧显示大图和色值，右侧按产品尺寸预览。 */
function paletteRow(palette) {
  const { id, name, colors } = palette;
  const saved = favorites.has(id);
  const samples = approvalIcons
    .map(
      (_, i) =>
        `<div>${icon(i, palette)}<code>#${colors[i * 2]}<br>#${colors[i * 2 + 1]}</code></div>`,
    )
    .join("");
  return `<div class="row" id="${id}">
 <div class="label"><button class="star ${saved ? "y" : ""}" aria-label="收藏 ${id}" aria-pressed="${saved}">${saved ? "★" : "☆"}</button><em>${id}</em>${name}</div>
 ${samples}${preview(palette)}
 <button class="pick" aria-label="预览 ${id} ${name}"></button></div>`;
}

/** 收藏操作按固定编号更新，切换风格不影响收藏。 */
function toggleFavorite(id) {
  if (favorites.has(id)) favorites.delete(id);
  else favorites.add(id);
  try {
    localStorage.setItem(storageKey, JSON.stringify([...favorites]));
  } catch {
    // 写入失败时保留内存中的收藏。
  }
  draw();
  element("#" + id + " .star")?.focus({ preventScroll: true });
}

/** 当前分组和配色类型对应的列表。筛选后优先保留仍可见的选中项。 */
function draw() {
  const filter = element("#filter").selectedIndex;
  const rows = palettes.filter((p) => {
    const visible =
      currentGroup === "all" ||
      currentGroup === p.group ||
      (currentGroup === "saved" && favorites.has(p.id));
    return visible && (!filter || p.solid === (filter === 2));
  });
  document.querySelectorAll("nav button").forEach((button, i) => {
    const active = paletteGroups[i] === currentGroup;
    button.classList.toggle("on", active);
    button.setAttribute("aria-pressed", String(active));
  });
  element("#caption").innerHTML = currentGroup.author
    ? `<strong>${currentGroup.author}</strong>　${currentGroup.description}`
    : (currentGroup === "all" ? "全部方案" : "我的收藏") +
      " · " +
      rows.length +
      " 套";
  element("#saved").textContent = "★ 收藏 " + favorites.size;
  element("#saved").classList.toggle("on", currentGroup === "saved");
  element("#all").textContent =
    currentGroup === "all" ? "返回分组" : "查看全部";
  element("main").innerHTML =
    rows.map(paletteRow).join("") ||
    "<p>" +
      (currentGroup === "saved" && !favorites.size
        ? "点击方案左侧的 ☆，即可在这里跨组比较。"
        : "没有匹配的方案，请切换配色类型。") +
      "</p>";
  for (const palette of rows) {
    element("#" + palette.id + " .pick").onclick = () => selectPalette(palette);
    element("#" + palette.id + " .star").onclick = () =>
      toggleFavorite(palette.id);
  }
  element("footer").style.display = rows.length ? "" : "none";
  element("#copybox").hidden = true;
  if (rows.length) selectPalette(rows.includes(selected) ? selected : rows[0]);
}

/** 分组切换入口。重置类型过滤，避免切换到全纯色分组时仍只看双色。 */
function showGroup(group) {
  currentGroup = group;
  element("#filter").selectedIndex = 0;
  draw();
}

// 所有素材随页面提供，导航色块取各组首套方案的三种填充色。
element("aside").innerHTML += approvalIcons.map((_, i) => icon(i)).join("");
for (const group of paletteGroups) {
  const button = document.createElement("button");
  const swatches = group.palettes[0].slice(2).filter((_, i) => i % 2 === 0);
  button.innerHTML = `<em>${group.letter}</em>${group.title}<u>${swatches.map((c) => '<span style="background:#' + c + '"></span>').join("")}</u>`;
  button.onclick = () => showGroup(group);
  element("nav").append(button);
}
element("#saved").onclick = () =>
  showGroup(currentGroup === "saved" ? selected.group : "saved");
element("#all").onclick = () =>
  showGroup(currentGroup === "all" ? selected.group : "all");
element("#filter").onchange = draw;
draw();
