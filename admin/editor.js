(() => {
  const Admin = window.FuenAdmin;
  const ObjectControl = CMS.getWidget("object").control;
  const listPreview = CMS.getWidget("list").preview;
  const goodsGroups = [
    { name: "basic", label: "基本信息", fields: ["name", "series", "type", "image"], open: true },
    { name: "release", label: "发售信息", fields: ["platforms", "event", "year", "date", "price", "price_currency", "sales_method", "price_unit", "price_note", "status", "release_type"], open: true },
    { name: "specification", label: "规格信息", fields: ["size", "material"], open: true },
    { name: "other", label: "其他信息", fields: ["note", "id", "character"], open: false }
  ];

  const normalize = value => String(value ?? "").normalize("NFKC").toLocaleLowerCase();
  const itemValues = value => value?.toJS ? value.toJS() : Array.isArray(value) ? value : [];

  function listValue(component) {
    if (component.props.value) return component.props.value;
    const fields = component.props.field.get("fields");
    return fields ? fields.clear() : [];
  }

  function fuzzyMatch(query, value) {
    const text = normalize(value);
    if (!query) return true;
    return normalize(query).split(/\s+/).filter(Boolean).every(token => {
      if (text.includes(token)) return true;
      let position = 0;
      for (const character of token) {
        position = text.indexOf(character, position);
        if (position < 0) return false;
        position += 1;
      }
      return true;
    });
  }

  function managerType(component) {
    return component.props.field.get("manager") || "items";
  }

  function positionKey(component) {
    return managerType(component) === "segments" ? `segments:${component.props.forID}` : managerType(component);
  }

  function savePosition(component, index) {
    const items = itemValues(listValue(component));
    const item = items[index];
    if (!item) return;
    const type = managerType(component);
    const id = type === "segments" ? String(index) : Admin.types[type]?.id(item) || String(index);
    Admin.updateState(state => {
      const key = positionKey(component);
      state.positions[key] = { ...state.positions[key], id, index, at: Date.now() };
    });
  }

  function restoreScroll(component) {
    const saved = Admin.getState().positions[positionKey(component)];
    if (!saved?.scrollTop) return;
    let scroller = component.root?.parentElement;
    while (scroller && scroller.scrollHeight <= scroller.clientHeight) scroller = scroller.parentElement;
    if (scroller) scroller.scrollTop = Math.min(saved.scrollTop, scroller.scrollHeight - scroller.clientHeight);
  }

  function restorePosition(component) {
    const items = itemValues(listValue(component));
    if (!items.length) return 0;
    const saved = Admin.getState().positions[positionKey(component)];
    if (!saved) return 0;
    const type = managerType(component);
    const found = items.findIndex((item, index) => type === "segments" ? index === saved.index : (Admin.types[type]?.id(item) || String(index)) === saved.id);
    return found >= 0 ? found : Math.min(saved.index || 0, items.length - 1);
  }

  function restoreEditorPosition(component) {
    if (!listValue(component).size) return;
    const type = managerType(component);
    const saved = Admin.getState().positions[positionKey(component)];
    const index = restorePosition(component);
    component.setState({
      selectedIndex: index,
      currentIndex: index,
      expanded: type === "segments" && saved ? { [index]: true } : {}
    }, () => setTimeout(() => restoreScroll(component), type === "segments" ? 320 : 180));
    savePosition(component, index);
    if (type !== "segments" || saved) activate(component, index);
  }

  function inferField(component, target) {
    const fields = component.props.field.get("fields") || [];
    const identifier = normalize(`${target.id || ""} ${target.name || ""}`);
    let match = "";
    fields.forEach(field => {
      const name = field.get("name");
      if (identifier.includes(`.${name}`) || identifier.includes(`-${name}`) || identifier.endsWith(name)) match = name;
    });
    return match;
  }

  function activate(component, index, field = "", segment) {
    Admin.activeManager = component;
    const type = managerType(component);
    const items = itemValues(listValue(component));
    const item = items[index];
    if (!item) return;
    if (type === "segments") {
      const parent = Admin.activePreview?.type === "ss" ? Admin.activePreview : { type: "ss", index: Number(component.props.forID.match(/entries\.(\d+)/)?.[1] || 0) };
      Admin.activePreview = { ...parent, segment: index, field };
      Admin.syncPreview(Admin.activePreview);
      return;
    }
    if (!Admin.types[type]) return;
    const id = Admin.types[type].id(item);
    Admin.activePosition = [type, item, index];
    Admin.activePreview = { type, id, index, key: Admin.entryKey(type, item, index), field };
    Admin.rememberView(type, item, index);
    Admin.syncPreview(Admin.activePreview);
  }

  function focusField(component, field) {
    if (!field || !component.root) return;
    const controls = [...component.root.querySelectorAll("input, textarea, select, [contenteditable='true']")];
    const target = controls.find(control => normalize(`${control.id} ${control.name}`).includes(field));
    if (target) {
      target.scrollIntoView({ block: "center", behavior: "smooth" });
      target.focus({ preventScroll: true });
    } else if (component.root) {
      component.root.scrollIntoView({ block: "start", behavior: "smooth" });
    }
  }

  function renderNativeGroup(component, item, index, group, fields) {
    const selectedFields = fields.filter(field => group.fields.includes(field.get("name")));
    if (!selectedFields.size) return null;
    const singleItemField = component.props.field.set("fields", selectedFields);
    const control = h(ObjectControl, {
      ...component.props,
      key: `${group.name}-${index}`,
      value: listValue(component).get(index),
      field: singleItemField,
      forID: `${component.props.forID}.${index}.${group.name}`,
      classNameWrapper: "fuen-native-object",
      forList: true,
      collapsed: false,
      onChangeObject: (changedField, newValue) => {
        const changedItem = listValue(component).get(index).set(changedField.get("name"), newValue);
        component.props.onChange(listValue(component).set(index, changedItem));
        Admin.setDirty(true);
        if (Admin.types[managerType(component)]) Admin.rememberEdit(managerType(component), changedItem.toJS(), index);
      }
    });
    if (managerType(component) === "segments") return h("div", { className: "fuen-segment-fields" }, control);
    return h("details", {
      className: `fuen-field-group fuen-field-group-${group.name}`,
      open: group.open,
      onFocusCapture: event => {
        if (event.target.closest(".fuen-segment-list")) return;
        activate(component, index, inferField(component, event.target));
      }
    }, h("summary", {}, group.label), control);
  }

  function blankItem(component, copy = false) {
    const items = listValue(component);
    const source = items.get(component.state.selectedIndex);
    let item = copy && source ? source : (source ? source.clear() : component.props.field.clear());
    const fields = component.props.field.get("fields") || [];
    if (!copy) fields.forEach(field => {
      if (field.has("default")) item = item.set(field.get("name"), field.get("default"));
    });
    if (copy) {
      if (item.has("id")) item = item.delete("id");
      if (item.has("slug")) item = item.delete("slug");
      if (item.has("name")) item = item.set("name", `${item.get("name") || ""} 副本`);
      if (item.has("title")) item = item.set("title", `${item.get("title") || ""} 副本`);
    }
    return item;
  }

  function changeSelection(component, index, field) {
    const items = itemValues(listValue(component));
    if (!items.length) return;
    const nextIndex = Math.max(0, Math.min(index, items.length - 1));
    component.setState({ selectedIndex: nextIndex, currentIndex: nextIndex }, () => {
      savePosition(component, nextIndex);
      activate(component, nextIndex, field);
      if (field) setTimeout(() => focusField(component, field), 80);
    });
  }

  function addItem(component) {
    const items = listValue(component);
    const item = blankItem(component);
    const atTop = managerType(component) !== "segments" && Boolean(component.props.field.get("add_to_top"));
    const next = atTop ? items.unshift(item) : items.push(item);
    const index = atTop ? 0 : next.size - 1;
    component.props.onChange(next);
    Admin.setDirty(true);
    if (managerType(component) === "segments") {
      component.setState({ currentIndex: index, expanded: { [index]: true } }, () => {
        savePosition(component, index);
        activate(component, index);
      });
    } else {
      component.setState({ selectedIndex: index }, () => {
        savePosition(component, index);
        activate(component, index);
      });
    }
  }

  function copyItem(component) {
    if (!listValue(component).size) return addItem(component);
    const item = blankItem(component, true);
    const index = component.state.selectedIndex + 1;
    const next = listValue(component).insert(index, item);
    component.props.onChange(next);
    Admin.setDirty(true);
    component.setState({ selectedIndex: index }, () => {
      savePosition(component, index);
      activate(component, index);
    });
  }

  function removeItem(component, targetIndex = component.state.selectedIndex) {
    const items = listValue(component);
    if (!items.size) return;
    const type = managerType(component);
    const label = type === "segments" ? `第 ${targetIndex + 1} 段` : Admin.types[type]?.title(items.get(targetIndex).toJS()) || "当前条目";
    if (!window.confirm(`确定删除“${label}”吗？保存后才会提交此更改。`)) return;
    const next = items.delete(targetIndex);
    component.props.onChange(next);
    Admin.setDirty(true);
    const index = Math.max(0, Math.min(targetIndex, next.size - 1));
    component.setState({ selectedIndex: index, currentIndex: index, expanded: { [index]: true } }, () => {
      if (next.size) {
        savePosition(component, index);
        activate(component, index);
      }
    });
  }

  function moveItem(component, offset, targetIndex = component.state.selectedIndex) {
    const items = listValue(component);
    const destination = targetIndex + offset;
    if (destination < 0 || destination >= items.size) return;
    const item = items.get(targetIndex);
    const next = items.delete(targetIndex).insert(destination, item);
    component.props.onChange(next);
    Admin.setDirty(true);
    component.setState({ selectedIndex: destination, currentIndex: destination, expanded: { [destination]: true } }, () => {
      savePosition(component, destination);
      activate(component, destination);
    });
  }

  function reorderItem(component, source, destination) {
    const items = listValue(component);
    if (!Number.isInteger(source) || source === destination || source < 0 || destination < 0 || source >= items.size || destination >= items.size) return;
    const item = items.get(source);
    const next = items.delete(source).insert(destination, item);
    component.props.onChange(next);
    Admin.setDirty(true);
    component.setState({ selectedIndex: destination, currentIndex: destination, draggedIndex: null, dragOverIndex: null }, () => {
      savePosition(component, destination);
      activate(component, destination);
    });
    const type = managerType(component);
    if (Admin.types[type]) Admin.rememberEdit(type, item.toJS(), destination);
  }

  function handleNavigation(component, detail) {
    if (managerType(component) === "segments" || detail.type !== managerType(component)) return;
    if (detail.action === "add") {
      Admin.pendingAction = null;
      addItem(component);
      return;
    }
    const items = itemValues(listValue(component));
    let index = detail.id ? items.findIndex(item => Admin.types[detail.type].id(item) === detail.id) : detail.index;
    if (index === undefined || index < 0) index = detail.index || 0;
    Admin.pendingAction = null;
    changeSelection(component, index, detail.field);
    if (detail.segment !== undefined && detail.segment >= 0) {
      setTimeout(() => window.dispatchEvent(new CustomEvent("fuen-admin-segment", { detail: { segment: detail.segment } })), 180);
    }
  }

  function itemMeta(component, item) {
    const type = managerType(component);
    if (type === "goods") {
      const series = component.state.seriesNames[item.series] || item.series || "未设置系列";
      return [series, item.type || "未设置类型", item.year || "未设置年份"];
    }
    if (type === "ss") return [item.source || "未设置来源", item.locked ? "需要密码" : "公开", `${item.segments?.length || 0} 段`];
    if (type === "series") return [item.slug || "未设置 slug", `排序 ${item.order ?? "未设置"}`];
    if (type === "news") return [item.date || "未设置日期", item.category || "未分类"];
    return [];
  }

  function renderNavigation(component) {
    const type = managerType(component);
    const items = itemValues(listValue(component));
    const query = component.state.query;
    const matches = items.map((item, index) => ({ item, index })).filter(({ item }) => {
      if (!fuzzyMatch(query, Admin.types[type].search(item).flat().join(" "))) return false;
      if (type === "goods") {
        if (component.state.series !== "all" && item.series !== component.state.series) return false;
        if (component.state.kind !== "all" && item.type !== component.state.kind) return false;
      }
      if (type === "ss" && component.state.locked !== "all" && String(Boolean(item.locked)) !== component.state.locked) return false;
      return true;
    });
    const children = [
      h("input", {
        key: "search",
        className: "fuen-managed-search",
        type: "search",
        value: query,
        placeholder: `搜索${Admin.types[type].label}……`,
        onChange: event => component.setState({ query: event.target.value })
      })
    ];
    if (type === "goods") {
      const filters = [
        ["series", "全部系列", [...new Set(items.map(item => item.series).filter(Boolean))]],
        ["kind", "全部类型", [...new Set(items.map(item => item.type).filter(Boolean))]]
      ];
      filters.forEach(([key, label, options]) => children.push(h("select", {
        key,
        className: "fuen-managed-filter",
        value: component.state[key],
        onChange: event => component.setState({ [key]: event.target.value })
      }, h("option", { value: "all" }, label), options.map(option => h("option", { key: option, value: option }, key === "series" ? component.state.seriesNames[option] || option : option)))));
    }
    if (type === "ss") children.push(h("select", {
      className: "fuen-managed-filter",
      value: component.state.locked,
      onChange: event => component.setState({ locked: event.target.value })
    }, h("option", { value: "all" }, "全部文章"), h("option", { value: "false" }, "公开"), h("option", { value: "true" }, "需要密码")));
    children.push(h("div", { key: "count", className: "fuen-managed-count" }, `${matches.length} / ${items.length} 项`));
    const list = matches.length ? matches.map(({ item, index }) => h("div", {
      key: Admin.entryKey(type, item, index),
      className: `fuen-managed-item-row${component.state.draggedIndex === index ? " is-dragging" : ""}${component.state.dragOverIndex === index ? " is-drag-over" : ""}`,
      draggable: true,
      onDragStart: event => {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", String(index));
        component.setState({ draggedIndex: index });
      },
      onDragOver: event => {
        if (component.state.draggedIndex === null) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        if (component.state.dragOverIndex !== index) component.setState({ dragOverIndex: index });
      },
      onDrop: event => {
        event.preventDefault();
        const source = component.state.draggedIndex ?? Number(event.dataTransfer.getData("text/plain"));
        reorderItem(component, source, index);
      },
      onDragEnd: () => component.setState({ draggedIndex: null, dragOverIndex: null })
    }, h("span", { className: "fuen-drag-handle", title: "拖动调整顺序", "aria-hidden": "true" }, "⋮⋮"), h("button", {
      type: "button",
      className: `fuen-managed-item${index === component.state.selectedIndex ? " is-active" : ""}`,
      onClick: () => changeSelection(component, index)
    }, h("span", { className: "fuen-managed-item-title" }, Admin.types[type].title(item)), h("span", { className: "fuen-managed-item-meta" }, itemMeta(component, item).join(" · "))))) : [h("p", { className: "fuen-admin-empty" }, "没有匹配条目。")];
    children.push(h("div", { key: "items", className: "fuen-managed-items" }, list));
    return h("aside", { className: "fuen-managed-nav" }, children);
  }

  function renderEditor(component) {
    const type = managerType(component);
    const items = listValue(component);
    const item = items.get(component.state.selectedIndex);
    if (!item) return h("div", { className: "fuen-managed-empty" }, h("p", {}, "暂无条目。"), h("button", { type: "button", className: "fuen-admin-button", onClick: () => addItem(component) }, `新增${Admin.types[type].label}`));
    const plain = item.toJS();
    const key = Admin.entryKey(type, plain, component.state.selectedIndex);
    const favorite = Admin.isFavorite(key);
    const fields = component.props.field.get("fields") || [];
    const groups = type === "goods" ? goodsGroups : [{ name: "all", label: Admin.types[type].label, fields: fields.map(field => field.get("name")).toArray(), open: true }];
    const toolbar = h("div", { className: "fuen-managed-toolbar" },
      h("button", { type: "button", className: "fuen-admin-button", onClick: () => addItem(component) }, `新增${Admin.types[type].label}`),
      h("button", { type: "button", className: "fuen-admin-button fuen-admin-button-quiet", onClick: () => copyItem(component) }, "复制新建"),
      h("button", {
        type: "button",
        className: "fuen-admin-button fuen-admin-button-quiet",
        onClick: () => {
          Admin.toggleFavorite(key);
          component.forceUpdate();
        }
      }, favorite ? "取消收藏" : "收藏"),
      h("button", { type: "button", className: "fuen-admin-button fuen-admin-button-quiet", disabled: component.state.selectedIndex === 0, onClick: () => changeSelection(component, component.state.selectedIndex - 1) }, "上一项"),
      h("button", { type: "button", className: "fuen-admin-button fuen-admin-button-quiet", disabled: component.state.selectedIndex === items.size - 1, onClick: () => changeSelection(component, component.state.selectedIndex + 1) }, "下一项"),
      h("span", { className: "fuen-managed-toolbar-spacer" }),
      h("button", { type: "button", className: "fuen-admin-button fuen-admin-button-quiet", disabled: component.state.selectedIndex === 0, onClick: () => moveItem(component, -1) }, "上移"),
      h("button", { type: "button", className: "fuen-admin-button fuen-admin-button-quiet", disabled: component.state.selectedIndex === items.size - 1, onClick: () => moveItem(component, 1) }, "下移"),
      h("button", { type: "button", className: "fuen-admin-button fuen-admin-danger", onClick: () => removeItem(component) }, "删除")
    );
    return h("section", { className: "fuen-managed-editor" }, toolbar, h("h3", { className: "fuen-managed-editor-title" }, Admin.types[type].title(plain)), groups.map(group => renderNativeGroup(component, item, component.state.selectedIndex, group, fields)));
  }

  function openSegment(component, index) {
    const size = listValue(component).size;
    if (!size) return;
    const next = Math.max(0, Math.min(index, size - 1));
    component.setState({ currentIndex: next, expanded: { ...component.state.expanded, [next]: true } }, () => {
      savePosition(component, next);
      activate(component, next);
      const section = component.root?.querySelector(`[data-fuen-segment="${next}"]`);
      section?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  function renderSegments(component) {
    const items = listValue(component);
    const fields = component.props.field.get("fields") || [];
    const values = itemValues(items);
    const toolbar = h("div", { className: "fuen-segment-toolbar" },
      h("button", { type: "button", className: "fuen-admin-button fuen-admin-button-quiet", onClick: () => component.setState({ expanded: Object.fromEntries(values.map((item, index) => [index, true])) }) }, "全部展开"),
      h("button", { type: "button", className: "fuen-admin-button fuen-admin-button-quiet", onClick: () => component.setState({ expanded: {} }) }, "全部折叠"),
      h("button", { type: "button", className: "fuen-admin-button fuen-admin-button-quiet", disabled: !items.size, onClick: () => openSegment(component, component.state.currentIndex - 1) }, "上一段"),
      h("button", { type: "button", className: "fuen-admin-button fuen-admin-button-quiet", disabled: !items.size, onClick: () => openSegment(component, component.state.currentIndex + 1) }, "下一段"),
      h("button", { type: "button", className: "fuen-admin-button", onClick: () => addItem(component) }, "新增段落")
    );
    const outline = h("nav", { className: "fuen-segment-outline", "aria-label": "段落目录" }, values.map((item, index) => h("button", {
      type: "button",
      key: index,
      className: index === component.state.currentIndex ? "is-active" : "",
      onClick: () => openSegment(component, index)
    }, `${index + 1}. ${item.ja || item.zh || "空白段落"}`)));
    const sections = values.map((item, index) => {
      const expanded = Boolean(component.state.expanded[index]);
      return h("article", {
        key: index,
        className: `fuen-segment${index === component.state.currentIndex ? " is-active" : ""}`,
        "data-fuen-segment": index,
        onFocusCapture: event => {
          component.setState({ currentIndex: index });
          savePosition(component, index);
          activate(component, index, inferField(component, event.target));
        }
      }, h("header", { className: "fuen-segment-header" },
        h("button", {
          type: "button",
          className: "fuen-segment-toggle",
          "aria-expanded": expanded,
          onClick: () => {
            component.setState({ currentIndex: index, expanded: { ...component.state.expanded, [index]: !expanded } });
            savePosition(component, index);
            activate(component, index);
          }
        }, `${expanded ? "折叠" : "展开"} ${index + 1}. ${item.ja || item.zh || "空白段落"}`),
        h("span", { className: "fuen-segment-actions" },
          h("button", { type: "button", disabled: index === 0, onClick: () => moveItem(component, -1, index) }, "上移"),
          h("button", { type: "button", disabled: index === items.size - 1, onClick: () => moveItem(component, 1, index) }, "下移"),
          h("button", { type: "button", onClick: () => removeItem(component, index) }, "删除")
        )
      ), expanded ? renderNativeGroup(component, items.get(index), index, { name: "segment", fields: ["ja", "zh"] }, fields) : null);
    });
    return h("div", { className: "fuen-segment-list" }, toolbar, h("div", { className: "fuen-segment-layout" }, outline, h("div", { className: "fuen-segment-sections" }, sections)));
  }

  const ManagedListControl = createClass({
    getInitialState() {
      return {
        selectedIndex: 0,
        currentIndex: 0,
        expanded: {},
        query: "",
        series: "all",
        kind: "all",
        locked: "all",
        draggedIndex: null,
        dragOverIndex: null,
        seriesNames: {}
      };
    },

    componentDidMount() {
      this.navigationHandler = event => handleNavigation(this, event.detail);
      this.segmentNavigationHandler = event => {
        if (managerType(this) !== "segments") return;
        openSegment(this, event.detail.segment);
        setTimeout(() => this.root?.querySelector(`[data-fuen-segment="${event.detail.segment}"] textarea`)?.focus({ preventScroll: true }), 220);
      };
      this.scrollHandler = event => {
        if (Admin.activeManager !== this) return;
        const scroller = event.target === document ? document.scrollingElement : event.target;
        if (!scroller?.contains || !this.root || !scroller.contains(this.root)) return;
        clearTimeout(this.scrollTimer);
        this.scrollTimer = setTimeout(() => {
          Admin.updateState(state => {
            const key = positionKey(this);
            state.positions[key] = { ...state.positions[key], scrollTop: scroller.scrollTop };
          });
        }, 120);
      };
      window.addEventListener("fuen-admin-navigate", this.navigationHandler);
      window.addEventListener("fuen-admin-segment", this.segmentNavigationHandler);
      window.addEventListener("scroll", this.scrollHandler, true);
      const type = managerType(this);
      restoreEditorPosition(this);
      Admin.loadContent().then(data => {
        if (type !== "goods") return;
        const seriesNames = Object.fromEntries((data.series || []).map(item => [item.slug, item.name]));
        this.setState({ seriesNames });
      }).catch(() => undefined);
      const pending = Admin.pendingAction;
      if (pending && pending.type === type && Date.now() - pending.at < 10000) setTimeout(() => handleNavigation(this, pending), 60);
      else if (pending && pending.type === type) Admin.pendingAction = null;
    },

    componentWillUnmount() {
      window.removeEventListener("fuen-admin-navigate", this.navigationHandler);
      window.removeEventListener("fuen-admin-segment", this.segmentNavigationHandler);
      window.removeEventListener("scroll", this.scrollHandler, true);
      clearTimeout(this.scrollTimer);
      if (Admin.activeManager === this) Admin.activeManager = null;
    },

    componentDidUpdate(previousProps) {
      const previousSize = previousProps.value?.size || 0;
      const size = this.props.value?.size || 0;
      if (!previousSize && size) restoreEditorPosition(this);
      if (size && this.state.selectedIndex >= size) this.setState({ selectedIndex: size - 1 });
      if (size && this.state.currentIndex >= size) this.setState({ currentIndex: size - 1 });
      if (previousProps.value !== this.props.value && managerType(this) !== "segments") {
        const items = itemValues(this.props.value);
        const item = items[this.state.selectedIndex];
        if (item) Admin.activePreview = { type: managerType(this), id: Admin.types[managerType(this)].id(item), index: this.state.selectedIndex, key: Admin.entryKey(managerType(this), item, this.state.selectedIndex) };
      }
    },

    render() {
      const type = managerType(this);
      return h("div", {
        className: `${this.props.classNameWrapper || ""} fuen-managed-list fuen-managed-${type}`,
        ref: node => { this.root = node; }
      }, type === "segments" ? renderSegments(this) : h("div", { className: "fuen-managed-layout" }, renderNavigation(this), renderEditor(this)));
    }
  });

  CMS.registerWidget("managed_list", ManagedListControl, listPreview);
})();
