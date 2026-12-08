(() => {
  const STORAGE_KEY = "fuen-atlas-admin:v1";
  const types = {
    goods: {
      label: "谷子",
      collection: "goods",
      file: "goods",
      list: "goods",
      title: item => item.name || "未命名谷子",
      id: item => item.id || "",
      search: item => [item.name, item.id, item.series, item.type, item.event, item.year, item.status]
    },
    ss: {
      label: "文章",
      collection: "ss",
      file: "ss",
      list: "entries",
      title: item => item.title || "未命名文章",
      id: item => item.id || "",
      search: item => [item.title, item.id, item.source]
    },
    series: {
      label: "系列",
      collection: "series",
      file: "series",
      list: "series",
      title: item => item.name || "未命名系列",
      id: item => item.slug || "",
      search: item => [item.name, item.slug, item.note]
    },
    news: {
      label: "News",
      collection: "news",
      file: "news",
      list: "entries",
      title: item => item.title || "未命名更新",
      id: item => `${item.date || ""}:${item.title || ""}`,
      search: item => [item.title, item.date, item.category, item.detail]
    }
  };

  const defaultState = {
    favorites: [],
    recentEdits: [],
    recentViews: [],
    positions: {},
    publish: null
  };

  function readState() {
    try {
      return { ...defaultState, ...JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}") };
    } catch {
      return { ...defaultState };
    }
  }

  let localState = readState();
  let contentPromise;
  let identityPromise;
  let adminIdentity;
  let failedAdminAvatar = "";
  let headerHeightFrame;
  let searchPage;
  let dashboardPage;
  let searchInput;
  let searchResults;
  let searchFilters;
  let searchState = { query: "", type: "all", series: "all", kind: "all", year: "all", status: "all", locked: "all" };
  let problemFilter = "all";
  let dirty = false;
  let previewFollow = true;
  let dashboardOnLogin = !window.location.hash || window.location.hash === "#/";

  const normalize = value => String(value ?? "").normalize("NFKC").toLocaleLowerCase().trim();
  const entryKey = (type, item, index) => `${type}:${types[type].id(item) || `index-${index}`}`;

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(localState));
    } catch {
      return;
    }
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function button(label, onClick, className = "") {
    const node = element("button", `fuen-admin-button ${className}`.trim(), label);
    node.type = "button";
    node.addEventListener("click", onClick);
    return node;
  }

  function loadContent(force = false) {
    if (!contentPromise || force) {
      contentPromise = Promise.all(
        Object.entries(types).map(async ([type, config]) => {
          const response = await fetch(`../data/${config.file}.json`, { cache: "no-cache" });
          if (!response.ok) throw new Error(`${config.label}数据加载失败（${response.status}）`);
          const data = await response.json();
          return [type, Array.isArray(data[config.list]) ? data[config.list] : []];
        })
      ).then(entries => Object.fromEntries(entries)).catch(error => {
        contentPromise = undefined;
        throw error;
      });
    }
    return contentPromise;
  }

  function loadAdminIdentity() {
    if (!identityPromise) {
      identityPromise = fetch("../data/site.json", { cache: "no-cache" })
        .then(response => {
          if (!response.ok) throw new Error("网站信息读取失败");
          return response.json();
        })
        .then(data => {
          failedAdminAvatar = "";
          adminIdentity = {
            id: String(data.adminId || "").trim(),
            avatar: String(data.adminAvatar || "").trim()
          };
          applyAdminIdentity();
        })
        .catch(() => {
          identityPromise = undefined;
        });
    }
    return identityPromise;
  }

  function syncHeaderHeight() {
    if (headerHeightFrame) return;
    headerHeightFrame = requestAnimationFrame(() => {
      headerHeightFrame = undefined;
      const header = document.querySelector("#nc-root header");
      if (header) document.documentElement.style.setProperty("--fuen-header-height", `${header.getBoundingClientRect().height}px`);
    });
  }

  function applyAdminIdentity() {
    if (!adminIdentity) return;
    const accounts = [...new Set([...document.querySelectorAll('[aria-label="Account options dropdown"], [title="Account options dropdown"]')]
      .map(marker => marker.closest("button") || marker))]
      .filter(node => node.getClientRects().length);
    const account = accounts.at(-1);
    const header = account?.closest("header");
    const root = document.getElementById("nc-root");
    const identityParent = header || root;
    if (!account || !identityParent) return;
    accounts.forEach(node => {
      if (node !== account) node.remove();
    });
    let identity = identityParent.querySelector(":scope > .fuen-admin-identity");
    if (!identity) {
      identity = element("div", "fuen-admin-identity");
      identityParent.append(identity);
    }
    let label = identity.querySelector(".fuen-admin-identity-id");
    if (!label) {
      label = element("span", "fuen-admin-identity-id");
      identity.append(label);
    }
    if (label.textContent !== adminIdentity.id) label.textContent = adminIdentity.id;
    label.hidden = !adminIdentity.id;
    const accountSource = account.parentElement;
    if (accountSource && accountSource !== identityParent && accountSource !== identity && !["BODY", "HTML"].includes(accountSource.tagName)) {
      accountSource.classList.add("fuen-admin-identity-source");
    }
    if (account.parentElement !== identity) identity.append(account);
    document.querySelectorAll(".fuen-admin-identity").forEach(node => {
      if (node !== identity) node.remove();
    });
    identity.querySelectorAll(".fuen-admin-identity-account").forEach(node => {
      if (node !== account) node.remove();
    });
    account.classList.add("fuen-admin-identity-account");
    syncHeaderHeight();
    let avatar = account.querySelector(":scope > .fuen-admin-identity-avatar");
    if (!adminIdentity.avatar || failedAdminAvatar === adminIdentity.avatar) {
      avatar?.remove();
      account.classList.remove("has-custom-avatar");
      return;
    }
    if (!avatar) {
      avatar = element("img", "fuen-admin-identity-avatar");
      avatar.alt = "";
      avatar.setAttribute("aria-hidden", "true");
      avatar.addEventListener("error", () => {
        failedAdminAvatar = adminIdentity.avatar;
        avatar.remove();
        account.classList.remove("has-custom-avatar");
      });
      account.prepend(avatar);
    }
    const source = adminIdentity.avatar;
    avatar.src = /^(https?:)?\/\//.test(source) || source.startsWith("data:") || source.startsWith("/") || source.startsWith("../")
      ? source
      : `../${source.replace(/^\.\//, "")}`;
    account.classList.add("has-custom-avatar");
  }

  function flattenContent(data) {
    return Object.entries(types).flatMap(([type, config]) =>
      (data[type] || []).map((item, index) => ({
        type,
        item,
        index,
        key: entryKey(type, item, index),
        title: config.title(item),
        id: config.id(item),
        searchText: config.search(item).flat().map(normalize).join(" ")
      }))
    );
  }

  function remember(listName, type, item, index) {
    const record = {
      type,
      id: types[type].id(item),
      index,
      title: types[type].title(item),
      at: Date.now()
    };
    localState[listName] = [record, ...(localState[listName] || []).filter(entry =>
      !(entry.type === type && (entry.id && entry.id === record.id || !entry.id && entry.index === index))
    )].slice(0, 12);
    persist();
  }

  function rememberEdit(type, item, index) {
    remember("recentEdits", type, item, index);
  }

  function rememberView(type, item, index) {
    remember("recentViews", type, item, index);
  }

  function removeRecentRecord(listName, record) {
    localState[listName] = (localState[listName] || []).filter(entry => !(entry.at === record.at && entry.type === record.type));
    persist();
  }

  function recentRecordRow(record, listName, onDelete) {
    const wrapper = element("div", "fuen-recent-row");
    wrapper.append(dashboardRecord(record));
    const remove = element("button", "fuen-remove-record", "×");
    remove.type = "button";
    remove.setAttribute("aria-label", "删除记录");
    remove.title = "仅删除此条记录，不删除对应内容";
    remove.addEventListener("click", () => {
      removeRecentRecord(listName, record);
      onDelete();
    });
    wrapper.append(remove);
    return wrapper;
  }

  function navigate(detail) {
    const config = types[detail.type];
    if (!config) return;
    closeOverlays();
    window.FuenAdmin.pendingAction = { ...detail, at: Date.now() };
    const hash = `#/collections/${config.collection}/entries/${config.file}`;
    if (window.location.hash === hash) {
      window.dispatchEvent(new CustomEvent("fuen-admin-navigate", { detail }));
    } else {
      window.location.hash = hash;
    }
  }

  function fuzzyScore(query, text) {
    if (!query) return 1;
    const exact = text.indexOf(query);
    if (exact >= 0) return 1000 - exact + query.length * 4;
    let position = 0;
    let gaps = 0;
    for (const character of query) {
      const found = text.indexOf(character, position);
      if (found < 0) return 0;
      gaps += found - position;
      position = found + 1;
    }
    return Math.max(1, 100 - gaps - text.length / 100);
  }

  function matchesFilters(entry) {
    const { item, type } = entry;
    if (searchState.type !== "all" && searchState.type !== type) return false;
    if (searchState.series !== "all" && (type !== "goods" || item.series !== searchState.series)) return false;
    if (searchState.kind !== "all" && (type !== "goods" || item.type !== searchState.kind)) return false;
    if (searchState.year !== "all" && (type !== "goods" || String(item.year || "") !== searchState.year)) return false;
    if (searchState.status !== "all" && (type !== "goods" || item.status !== searchState.status)) return false;
    if (searchState.locked !== "all" && (type !== "ss" || String(Boolean(item.locked)) !== searchState.locked)) return false;
    return true;
  }

  function filteredEntries(entries, approximate = false) {
    const tokens = normalize(searchState.query).split(/\s+/).filter(Boolean);
    return entries.filter(matchesFilters).map(entry => {
      if (!tokens.length) return { ...entry, score: 1 };
      let score = 0;
      for (const token of tokens) {
        const tokenScore = fuzzyScore(token, entry.searchText);
        if (!tokenScore) return { ...entry, score: 0 };
        score += tokenScore + fuzzyScore(token, normalize(entry.title)) * 2;
      }
      return { ...entry, score };
    }).filter(entry => entry.score > 0).sort((a, b) => b.score - a.score || a.title.localeCompare(b.title, "zh-CN"));
  }

  function appendHighlighted(parent, text, query) {
    const tokens = normalize(query).split(/\s+/).filter(Boolean);
    const source = String(text);
    let cursor = 0;
    while (cursor < source.length) {
      const lower = normalize(source.slice(cursor));
      let nearest = -1;
      let length = 0;
      for (const token of tokens) {
        const found = lower.indexOf(token);
        if (found >= 0 && (nearest < 0 || found < nearest)) {
          nearest = found;
          length = token.length;
        }
      }
      if (nearest < 0) {
        parent.append(document.createTextNode(source.slice(cursor)));
        break;
      }
      if (nearest > 0) parent.append(document.createTextNode(source.slice(cursor, cursor + nearest)));
      const mark = element("mark", "", source.slice(cursor + nearest, cursor + nearest + length));
      parent.append(mark);
      cursor += nearest + length;
    }
    if (!source) parent.append(document.createTextNode(""));
  }

  function openResult(entry) {
    rememberView(entry.type, entry.item, entry.index);
    navigate({ type: entry.type, id: entry.id, index: entry.index, action: "select" });
  }

  function resultButton(entry) {
    const row = element("button", "fuen-search-result");
    row.type = "button";
    const heading = element("span", "fuen-search-result-title");
    appendHighlighted(heading, entry.title, searchState.query);
    const meta = element("span", "fuen-search-result-meta", `${types[entry.type].label} · ${entry.id || `第 ${entry.index + 1} 项`}`);
    row.append(heading, meta);
    row.addEventListener("click", () => openResult(entry));
    return row;
  }

  function renderSearchResults(entries) {
    searchResults.replaceChildren();
    const hasQuery = Boolean(normalize(searchState.query));
    const activeFilters = Object.entries(searchState).some(([key, value]) => key !== "query" && value !== "all" && !(key === "type" && value === "all"));
    if (!hasQuery && !activeFilters) {
      const recent = [...(localState.recentEdits || []).map(item => ({ ...item, group: "最近编辑" })), ...(localState.recentViews || []).map(item => ({ ...item, group: "最近查看" }))];
      if (!recent.length) {
        searchResults.append(element("p", "fuen-admin-empty", "输入标题、制品名、ID、系列或来源开始搜索。"));
        return;
      }
      for (const group of ["最近编辑", "最近查看"]) {
        const records = recent.filter(item => item.group === group).slice(0, 6);
        if (!records.length) continue;
        searchResults.append(element("h3", "fuen-search-group", group));
        records.forEach(record => {
          const listName = group === "最近编辑" ? "recentEdits" : "recentViews";
          searchResults.append(recentRecordRow(record, listName, () => renderSearchResults(entries)));
        });
      }
      return;
    }
    const matches = filteredEntries(entries);
    const summary = element("div", "fuen-search-summary", `共找到 ${matches.length} 项`);
    const clear = button("清空筛选", () => {
      searchState = { query: "", type: "all", series: "all", kind: "all", year: "all", status: "all", locked: "all" };
      searchInput.value = "";
      renderSearchFilters(entries);
      renderSearchResults(entries);
    }, "fuen-admin-button-quiet");
    summary.append(clear);
    searchResults.append(summary);
    if (!matches.length) {
      searchResults.append(element("p", "fuen-admin-empty", "没有完全匹配的内容，试试减少关键词或清空筛选。"));
      const suggestions = entries.map(entry => {
        const query = normalize(searchState.query).replace(/\s+/g, "");
        const title = normalize(entry.title);
        const shared = [...new Set(query)].filter(character => title.includes(character)).length;
        return { ...entry, score: shared / Math.max(1, query.length) };
      }).filter(entry => entry.score > 0).sort((a, b) => b.score - a.score).slice(0, 5);
      if (suggestions.length) {
        searchResults.append(element("h3", "fuen-search-group", "相近内容"));
        suggestions.forEach(entry => searchResults.append(resultButton(entry)));
      }
      return;
    }
    for (const type of Object.keys(types)) {
      const group = matches.filter(entry => entry.type === type);
      if (!group.length) continue;
      searchResults.append(element("h3", "fuen-search-group", `${types[type].label}（${group.length}）`));
      group.forEach(entry => searchResults.append(resultButton(entry)));
    }
  }

  function selectFilter(label, key, values, entries, labels = {}) {
    const wrapper = element("label", "fuen-search-filter");
    wrapper.append(element("span", "", label));
    const select = element("select");
    select.append(new Option("全部", "all"));
    values.forEach(value => select.append(new Option(String(labels[value] || value), String(value))));
    select.value = searchState[key];
    select.addEventListener("change", () => {
      searchState[key] = select.value;
      renderSearchResults(entries);
    });
    wrapper.append(select);
    return wrapper;
  }

  function renderSearchFilters(entries) {
    searchFilters.replaceChildren();
    searchFilters.append(selectFilter("内容", "type", Object.keys(types), entries, Object.fromEntries(Object.entries(types).map(([key, config]) => [key, config.label]))));
    const goods = entries.filter(entry => entry.type === "goods").map(entry => entry.item);
    const seriesLabels = Object.fromEntries(entries.filter(entry => entry.type === "series").map(entry => [entry.item.slug, entry.item.name]));
    searchFilters.append(selectFilter("系列", "series", [...new Set(goods.map(item => item.series).filter(Boolean))].sort(), entries, seriesLabels));
    searchFilters.append(selectFilter("类型", "kind", [...new Set(goods.map(item => item.type).filter(Boolean))].sort(), entries));
    searchFilters.append(selectFilter("年份", "year", [...new Set(goods.map(item => item.year).filter(Boolean))].sort((a, b) => b - a), entries));
    searchFilters.append(selectFilter("状态", "status", [...new Set(goods.map(item => item.status).filter(Boolean))].sort(), entries));
    searchFilters.append(selectFilter("阅读锁", "locked", ["true", "false"], entries, { true: "需要密码", false: "公开" }));
  }

  function makePage(className, titleText) {
    const page = element("main", `fuen-admin-page ${className}`.trim());
    page.hidden = true;
    const panel = element("section", "fuen-admin-panel");
    const header = element("header", "fuen-admin-panel-header");
    header.append(element("h2", "", titleText));
    panel.append(header);
    page.append(panel);
    document.body.append(page);
    return { page, panel };
  }

  function openSearch() {
    if (window.location.hash !== "#/global-search") {
      window.location.hash = "#/global-search";
      return;
    }
    if (!searchPage) {
      const customPage = makePage("fuen-search-page", "搜索");
      searchPage = customPage.page;
      searchInput = element("input", "fuen-search-input");
      searchInput.type = "search";
      searchInput.placeholder = "搜索标题、制品名、ID、系列、来源……";
      searchInput.setAttribute("aria-label", "搜索内容");
      searchFilters = element("div", "fuen-search-filters");
      searchResults = element("div", "fuen-search-results");
      customPage.panel.append(searchInput, searchFilters, searchResults);
      searchInput.addEventListener("input", () => {
        searchState.query = searchInput.value;
        loadContent().then(data => renderSearchResults(flattenContent(data))).catch(showSearchError);
      });
    }
    dashboardPage && (dashboardPage.hidden = true);
    searchPage.hidden = false;
    document.body.classList.add("fuen-custom-route");
    searchInput.focus();
    loadContent().then(data => {
      const entries = flattenContent(data);
      renderSearchFilters(entries);
      renderSearchResults(entries);
    }).catch(showSearchError);
  }

  function showSearchError(error) {
    searchResults.replaceChildren(element("p", "fuen-admin-error", error.message));
  }

  function contentProblems(data) {
    const problems = [];
    const seen = new Set();
    const isMissing = value => value === undefined || value === null || value === "" || (Array.isArray(value) && !value.length);
    const seriesSlugs = new Set((data.series || []).map(item => item.slug));
    for (const [type, items] of Object.entries(data)) {
      items.forEach((item, index) => {
        const missing = [];
        if (type === "goods") {
          for (const [field, label] of [["name", "名称"], ["id", "唯一 ID"], ["series", "系列"], ["type", "类型"], ["platforms", "发售平台"], ["event", "event"], ["year", "发售年份"], ["date", "具体发售日"], ["price", "日元定价"], ["status", "当前状态"], ["release_type", "发售性质"], ["size", "尺寸"], ["material", "材质"], ["image", "制品图片"]]) {
            if (isMissing(item[field])) missing.push(label);
          }
          if (item.series && !seriesSlugs.has(item.series)) missing.push("有效系列");
          if (item.id) {
            const key = `goods:${item.id}`;
            if (seen.has(key)) missing.push("唯一 ID");
            seen.add(key);
          }
        } else if (type === "ss") {
          if (!item.title) missing.push("标题");
          if (!item.source) missing.push("来源");
          if (!Array.isArray(item.segments) || !item.segments.length) missing.push("对译段落");
          if (Array.isArray(item.segments) && item.segments.some(segment => !segment.ja || !segment.zh)) missing.push("完整对译");
        } else if (type === "series") {
          if (!item.name) missing.push("系列名");
          if (!item.slug) missing.push("URL 标识");
          if (!item.cover) missing.push("封面");
        } else if (type === "news") {
          if (!item.date) missing.push("日期");
          if (!item.title) missing.push("摘要");
        }
        if (missing.length) problems.push({ type, item, index, id: types[type].id(item), title: types[type].title(item), missing });
      });
    }
    return problems;
  }

  function dashboardSection(title) {
    const section = element("section", "fuen-dashboard-section");
    section.append(element("h3", "", title));
    return section;
  }

  function renderDashboard(data) {
    const content = dashboardPage.querySelector(".fuen-dashboard-content");
    content.replaceChildren();
    const counts = dashboardSection("内容数量概览");
    counts.classList.add("fuen-dashboard-counts");
    const countGrid = element("div", "fuen-dashboard-grid");
    Object.keys(types).forEach(type => {
      const count = element("div", "fuen-dashboard-count");
      count.append(
        element("span", "fuen-dashboard-count-label", types[type].label),
        element("strong", "fuen-dashboard-count-value", String(data[type].length))
      );
      countGrid.append(count);
    });
    counts.append(countGrid);
    const latest = [...data.news].map(item => item.date).filter(Boolean).sort().at(-1) || "暂无记录";
    counts.append(element("p", "fuen-dashboard-updated", `最近更新日期：${latest}`));

    const quick = dashboardSection("快速增加");
    quick.classList.add("fuen-dashboard-quick");
    const quickRow = element("div", "fuen-dashboard-actions");
    Object.keys(types).forEach(type => quickRow.append(button(`新增${types[type].label}`, () => navigate({ type, action: "add" }))));
    quick.append(quickRow);

    const recent = dashboardSection("最近编辑的内容");
    if (localState.recentEdits.length) {
      localState.recentEdits.slice(0, 8).forEach(record => recent.append(recentRecordRow(record, "recentEdits", () => renderDashboard(data))));
    } else recent.append(element("p", "fuen-admin-empty", "尚无编辑记录。"));

    const favorites = dashboardSection("常用条目收藏");
    if (localState.favorites.length) {
      localState.favorites.forEach(favorite => {
        const [type, id] = favorite.split(/:(.+)/);
        const index = data[type]?.findIndex((item, itemIndex) => entryKey(type, item, itemIndex) === favorite || types[type].id(item) === id);
        if (index >= 0) {
          const record = dashboardRecord({ type, id, index, title: types[type].title(data[type][index]) });
          const remove = button("取消收藏", event => {
            event.stopPropagation();
            localState.favorites = localState.favorites.filter(key => key !== favorite);
            persist();
            renderDashboard(data);
          }, "fuen-admin-button-quiet");
          record.append(remove);
          favorites.append(record);
        }
      });
    } else favorites.append(element("p", "fuen-admin-empty", "在条目编辑栏点击“收藏”后，会在这里显示。"));

    const incomplete = dashboardSection("待完善内容提示");
    incomplete.classList.add("fuen-dashboard-problems");
    const problems = contentProblems(data);
    const problemFields = [...new Set(problems.flatMap(problem => problem.missing))];
    if (problemFilter !== "all" && !problemFields.includes(problemFilter)) problemFilter = "all";
    const filterRow = element("div", "fuen-dashboard-problem-filters");
    filterRow.setAttribute("aria-label", "按待补内容筛选");
    for (const field of ["all", ...problemFields]) {
      const filter = element("button", `fuen-problem-filter${problemFilter === field ? " is-active" : ""}`, field === "all" ? "全部" : field);
      filter.type = "button";
      filter.setAttribute("aria-pressed", String(problemFilter === field));
      filter.addEventListener("click", () => {
        problemFilter = field;
        renderDashboard(data);
      });
      filterRow.append(filter);
    }
    incomplete.append(filterRow);
    const visibleProblems = problemFilter === "all" ? problems : problems.filter(problem => problem.missing.includes(problemFilter));
    const summary = `共 ${problems.length} 项待完善（包含选填资料）${problemFilter === "all" ? "" : ` · 当前显示 ${visibleProblems.length} 项`}`;
    incomplete.append(element("p", "fuen-dashboard-updated", summary));
    const problemList = element("div", "fuen-dashboard-problem-list");
    visibleProblems.forEach(problem => problemList.append(dashboardRecord({ ...problem, tags: problem.missing })));
    if (!problems.length) problemList.append(element("p", "fuen-admin-empty", "当前检查项均已完善。"));
    else if (!visibleProblems.length) problemList.append(element("p", "fuen-admin-empty", "没有符合当前筛选的内容。"));
    incomplete.append(problemList);

    content.append(counts, quick, recent, favorites, incomplete);
  }

  function dashboardRecord(record) {
    const row = element("button", "fuen-dashboard-record");
    row.type = "button";
    const content = element("span", "fuen-dashboard-record-content");
    content.append(element("span", "fuen-dashboard-record-title", record.title));
    const tags = element("span", "fuen-dashboard-record-tags");
    (record.tags || []).forEach(tag => tags.append(element("small", "fuen-status-tag", tag)));
    tags.append(element("small", "fuen-status-tag", types[record.type]?.label || record.type));
    row.append(content, tags);
    row.addEventListener("click", () => navigate({ type: record.type, id: record.id, index: record.index, action: "select" }));
    return row;
  }

  function openDashboard() {
    if (window.location.hash !== "#/dashboard") {
      window.location.hash = "#/dashboard";
      return;
    }
    if (!dashboardPage) {
      const customPage = makePage("fuen-dashboard-page", "仪表盘");
      dashboardPage = customPage.page;
      customPage.panel.append(element("div", "fuen-dashboard-content"));
    }
    searchPage && (searchPage.hidden = true);
    dashboardPage.hidden = false;
    document.body.classList.add("fuen-custom-route");
    const content = dashboardPage.querySelector(".fuen-dashboard-content");
    content.replaceChildren(element("p", "fuen-admin-empty", "正在读取内容……"));
    loadContent().then(renderDashboard).catch(error => content.replaceChildren(element("p", "fuen-admin-error", error.message)));
  }

  function closeOverlays() {
    if (searchPage) searchPage.hidden = true;
    if (dashboardPage) dashboardPage.hidden = true;
    document.body.classList.remove("fuen-custom-route");
  }

  function setDirty(value) {
    dirty = value;
  }

  function setPublish(state, label) {
    localState.publish = { state, label, at: Date.now() };
    persist();
  }

  function initializeEditorStatus() {
    document.addEventListener("input", event => {
      if (window.location.hash.includes("/entries/") && !event.target.closest(".fuen-admin-page") && !event.target.closest(".fuen-managed-nav")) {
        setDirty(true);
        if (window.FuenAdmin.activePosition) rememberEdit(...window.FuenAdmin.activePosition);
      }
    });
    document.addEventListener("change", event => {
      if (window.location.hash.includes("/entries/") && !event.target.closest(".fuen-admin-page")) setDirty(true);
    });
    window.addEventListener("beforeunload", event => {
      if (!dirty) return;
      event.preventDefault();
      event.returnValue = "";
    });
    const observer = new MutationObserver(records => {
      if (!dirty && localState.publish?.state !== "saving") return;
      const text = records.flatMap(record => [...record.addedNodes]).map(node => node.textContent || "").join(" ");
      if (/failed to persist|save failed|保存失败|发布失败|validation|correct.*field|检查.*字段|修正.*字段|必填/i.test(text)) setPublish("error", "发布失败");
    });
    observer.observe(document.body, { childList: true, subtree: true });
    let stateTimer;
    const stateObserver = new MutationObserver(() => {
      clearTimeout(stateTimer);
      stateTimer = setTimeout(() => {
        if (!window.location.hash.includes("/entries/")) return;
        const text = document.body.textContent || "";
        if (/含未保存的修改|Unsaved changes/i.test(text)) setDirty(true);
        else if (/修改已保存|Changes saved/i.test(text) && localState.publish?.state !== "saving") setDirty(false);
      }, 120);
    });
    stateObserver.observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  function postToPreview(message) {
    document.querySelectorAll("iframe").forEach(frame => frame.contentWindow?.postMessage({ source: "fuen-admin", ...message }, window.location.origin));
  }

  function syncPreview(detail) {
    if (!previewFollow && !detail.force) return;
    postToPreview({ action: "locate", ...detail });
  }

  function initializePreviewControls() {
    const markEditorPanes = () => {
      const frame = document.getElementById("preview-pane");
      const previewContainer = frame?.parentElement;
      const split = previewContainer?.parentElement;
      if (!frame || !previewContainer || !split) return;
      previewContainer.classList.add("fuen-preview-pane-container");
      split.classList.add("fuen-editor-split");
      [...split.children].forEach(child => {
        if (child !== previewContainer) child.classList.add("fuen-editor-main-pane");
      });
    };
    markEditorPanes();
    const paneObserver = new MutationObserver(markEditorPanes);
    paneObserver.observe(document.body, { childList: true, subtree: true });
    const update = () => {
      if (!window.location.hash.includes("/entries/") && localState.publish?.state === "saving") {
        dirty = false;
        setPublish("success", "保存与发布成功");
        contentPromise = undefined;
      }
    };
    window.addEventListener("hashchange", update);
    update();
    window.addEventListener("message", event => {
      if (event.origin !== window.location.origin || event.data?.source !== "fuen-preview") return;
      if (event.data.action === "select") navigate({ type: event.data.type, id: event.data.id, index: event.data.index, field: event.data.field, segment: event.data.segment, action: "select" });
    });
    let scheduled = false;
    window.addEventListener("scroll", () => {
      if (scheduled || !previewFollow || !window.FuenAdmin.activePreview) return;
      scheduled = true;
      requestAnimationFrame(() => {
        scheduled = false;
        syncPreview(window.FuenAdmin.activePreview);
      });
    }, true);
  }

  function updateTopNavActive() {
    document.querySelectorAll(".fuen-top-nav-link").forEach(link => {
      const active = link.getAttribute("href") === window.location.hash;
      link.classList.toggle("is-active", active);
      if (active) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
  }

  function markContentPage() {
    const contentRoute = window.location.hash.startsWith("#/collections/");
    document.body.classList.toggle("fuen-content-route", contentRoute);
    document.body.classList.toggle("fuen-editor-route", contentRoute && window.location.hash.includes("/entries/"));
    if (!contentRoute) return;
    const root = document.getElementById("nc-root");
    if (!root) return;
    const main = root.querySelector("main");
    main?.classList.remove("fuen-native-content");
    main?.parentElement?.classList.toggle("fuen-native-content", !window.location.hash.includes("/entries/"));
    const collectionName = window.location.hash.match(/^#\/collections\/([^/]+)/)?.[1];
    const collectionLink = [...root.querySelectorAll("a[href^='#/collections/']")].find(link => link.getAttribute("href") === `#/collections/${collectionName}`);
    let sidebar = collectionLink?.closest("li")?.parentElement;
    while (sidebar && sidebar !== root && !(sidebar.querySelector("input") && sidebar.querySelector("h1, h2"))) sidebar = sidebar.parentElement;
    if (sidebar && sidebar !== root) {
      sidebar.classList.add("fuen-native-collections");
      sidebar.nextElementSibling?.classList.add("fuen-native-collection-main");
    }
    const title = [...root.querySelectorAll("main h1, main h2")].find(heading =>
      !sidebar?.contains(heading) && heading.textContent.trim() === collectionLink?.textContent.trim()
    );
    title?.parentElement?.parentElement?.classList.add("fuen-native-collection-header");
    root.querySelectorAll("a[href*='/entries/']").forEach(link => {
      const card = link.closest("li") || link;
      card.classList.add("fuen-native-file-card");
      card.parentElement?.classList.add("fuen-native-file-list");
    });
    root.querySelectorAll(".fuen-managed-list").forEach(list => list.parentElement?.classList.add("fuen-native-managed-frame"));
  }

  function syncCustomRoute() {
    markContentPage();
    const hash = window.location.hash;
    if (hash !== "#/dashboard" && hash !== "#/global-search") {
      closeOverlays();
      updateTopNavActive();
      if (hash && hash !== "#/" || !document.querySelector(".fuen-top-nav-link")) return;
      window.location.hash = "#/dashboard";
      return;
    }
    if (!document.querySelector(".fuen-top-nav-link")) return;
    if (hash === "#/dashboard") openDashboard();
    else openSearch();
    updateTopNavActive();
  }

  function ensureTopNavigation() {
    const content = [...document.querySelectorAll("a")].find(link => normalize(link.textContent) === "内容" && !link.classList.contains("fuen-top-nav-link"));
    if (!content) return false;
    const header = content.closest("header");
    if (header) syncHeaderHeight();
    const contentItem = content.closest("li") || content;
    const siteLink = header?.querySelector('a[href^="https://fuenatlas.cn"]');
    if (siteLink && contentItem.tagName === "LI") {
      let siteItem = header.querySelector(".fuen-admin-site-nav-item");
      if (!siteItem) siteItem = element("li", "fuen-admin-site-nav-item");
      if (siteItem.parentNode !== contentItem.parentNode) contentItem.parentNode.append(siteItem);
      siteLink.classList.add("fuen-admin-site-link");
      if (siteLink.parentNode !== siteItem) siteItem.append(siteLink);
    }
    if (document.querySelector(".fuen-top-nav-link")) return false;
    const makeLink = (label, hash, iconPath) => {
      const link = content.cloneNode(true);
      link.classList.add("fuen-top-nav-link");
      link.href = hash;
      link.dataset.route = hash;
      link.removeAttribute("aria-current");
      const walker = document.createTreeWalker(link, NodeFilter.SHOW_TEXT);
      const textNodes = [];
      while (walker.nextNode()) textNodes.push(walker.currentNode);
      textNodes.forEach(node => {
        if (normalize(node.textContent) === "内容") node.textContent = label;
      });
      const originalIcon = link.querySelector("svg");
      if (originalIcon) {
        const icon = originalIcon.cloneNode(false);
        icon.setAttribute("viewBox", "0 0 24 24");
        const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
        path.setAttribute("d", iconPath);
        path.setAttribute("fill", "currentColor");
        icon.replaceChildren(path);
        originalIcon.replaceWith(icon);
      }
      if (contentItem.tagName !== "LI") return link;
      const item = contentItem.cloneNode(false);
      item.append(link);
      return item;
    };
    contentItem.parentNode.insertBefore(makeLink("仪表盘", "#/dashboard", "M3 13h8V3H3v10zm0 8h8v-6H3v6zm10 0h8V11h-8v10zm0-18v6h8V3h-8z"), contentItem);
    contentItem.parentNode.insertBefore(makeLink("搜索", "#/global-search", "M9.5 3a6.5 6.5 0 0 1 5.15 10.47l4.44 4.44-1.18 1.18-4.44-4.44A6.5 6.5 0 1 1 9.5 3zm0 2a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9z"), contentItem);
    return true;
  }

  function initializeShortcuts() {
    loadAdminIdentity();
    window.addEventListener("resize", syncHeaderHeight);
    const initializeNavigation = () => {
      markContentPage();
      applyAdminIdentity();
      if (!ensureTopNavigation()) return;
      if (dashboardOnLogin) {
        dashboardOnLogin = false;
        window.location.hash = "#/dashboard";
      } else syncCustomRoute();
    };
    initializeNavigation();
    const observer = new MutationObserver(initializeNavigation);
    observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("hashchange", syncCustomRoute);
    document.addEventListener("keydown", event => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLocaleLowerCase() === "k" && document.querySelector(".fuen-top-nav-link")) {
        event.preventDefault();
        openSearch();
      }
    });
  }

  window.FuenAdmin = {
    types,
    entryKey,
    loadContent,
    navigate,
    rememberEdit,
    rememberView,
    syncPreview,
    setDirty,
    setPublish,
    getState: () => localState,
    updateState: updater => {
      updater(localState);
      persist();
    },
    isFavorite: key => localState.favorites.includes(key),
    toggleFavorite: key => {
      localState.favorites = localState.favorites.includes(key) ? localState.favorites.filter(item => item !== key) : [...localState.favorites, key];
      persist();
      return localState.favorites.includes(key);
    },
    pendingAction: null,
    activePosition: null,
    activePreview: null
  };

  for (const name of ["preSave", "prePublish"]) {
    CMS.registerEventListener({
      name,
      handler: ({ entry }) => {
        setPublish("saving", "保存与发布中");
        return entry;
      }
    });
  }

  for (const name of ["postSave", "postPublish"]) {
    CMS.registerEventListener({
      name,
      handler: ({ entry }) => {
        setDirty(false);
        setPublish("success", "保存与发布成功");
        contentPromise = undefined;
        return entry;
      }
    });
  }

  initializeShortcuts();
  initializeEditorStatus();
  initializePreviewControls();
})();
