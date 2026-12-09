(() => {
  const Admin = window.FuenAdmin;
  const typeFields = {
    goods: ["name", "series", "type", "year", "date", "price", "price_currency", "sales_method", "price_unit", "price_note", "status", "release_type", "size", "material", "note", "image"],
    ss: ["title", "source", "image", "segments"],
    series: ["name", "slug", "cover", "note", "order"],
    news: ["date", "category", "title", "detail"]
  };

  function field(component, item, index, name, children) {
    const active = component.state.key === Admin.entryKey(component.entryType, item, index) && component.state.field === name;
    return h("div", {
      className: `fuen-preview-field${active ? " is-active" : ""}`,
      "data-fuen-field": name,
      onClick: event => {
        event.stopPropagation();
        component.select(item, index, name);
      }
    }, children);
  }

  function imageSource(component, value) {
    if (!value) return "";
    try {
      return component.props.getAsset(value)?.toString() || "";
    } catch {
      return "";
    }
  }

  function officialPrice(item) {
    if (item.price === null || item.price === undefined || item.price === "") return "未填写";
    const amount = Number(item.price);
    if (!Number.isFinite(amount)) return "未填写";
    const currency = item.price_currency || "JPY";
    const unit = String(item.price_unit || "每件").replace(/^每/, "");
    return `${currency} ${amount.toLocaleString("zh-CN", { maximumFractionDigits: 2 })}${unit ? `／${unit}` : ""}`;
  }

  function renderGoods(component, item, index) {
    const image = imageSource(component, item.image);
    return h("article", component.entryProps(item, index),
      field(component, item, index, "image", image ? h("img", { className: "fuen-preview-goods-image", src: image, alt: item.name || "制品图片" }) : h("div", { className: "fuen-preview-image-empty" }, "图片待补")),
      h("div", { className: "fuen-preview-goods-body" },
        field(component, item, index, "name", h("h2", {}, item.name || "未命名谷子")),
        h("p", { className: "fuen-preview-meta" },
          field(component, item, index, "series", h("span", {}, item.series || "未设置系列")),
          field(component, item, index, "type", h("span", {}, item.type || "未设置类型")),
          field(component, item, index, "year", h("span", {}, item.year || "未设置年份"))
        ),
        h("dl", { className: "fuen-preview-details" },
          h("dt", {}, "发售日"), field(component, item, index, "date", h("dd", {}, item.date || "未填写")),
          h("dt", {}, "官方定价"), field(component, item, index, "price", h("dd", {}, officialPrice(item))),
          h("dt", {}, "销售方式"), field(component, item, index, "sales_method", h("dd", {}, item.sales_method || "单领")),
          item.price_note ? h("dt", {}, "说明") : null,
          item.price_note ? field(component, item, index, "price_note", h("dd", {}, item.price_note)) : null,
          h("dt", {}, "状态"), field(component, item, index, "status", h("dd", {}, item.status || "未填写")),
          h("dt", {}, "发售性质"), field(component, item, index, "release_type", h("dd", {}, item.release_type || "未填写")),
          h("dt", {}, "尺寸"), field(component, item, index, "size", h("dd", {}, item.size || "未填写")),
          h("dt", {}, "材质"), field(component, item, index, "material", h("dd", {}, item.material || "未填写"))
        ),
        field(component, item, index, "note", h("p", { className: "fuen-preview-note" }, item.note || ""))
      )
    );
  }

  function renderArticle(component, item, index) {
    const image = imageSource(component, item.image);
    return h("article", component.entryProps(item, index),
      h("header", { className: "fuen-preview-article-header" },
        field(component, item, index, "title", h("h2", {}, item.title || "未命名文章")),
        field(component, item, index, "source", h("p", {}, item.source || "未设置来源")),
        image ? field(component, item, index, "image", h("img", { src: image, alt: item.title || "文章图片" })) : null
      ),
      h("div", { className: "fuen-preview-segments" }, (item.segments || []).map((segment, segmentIndex) => {
        const active = component.state.key === Admin.entryKey("ss", item, index) && component.state.segment === segmentIndex;
        return h("section", {
          key: segmentIndex,
          className: `fuen-preview-segment${active ? " is-active" : ""}`,
          "data-fuen-segment": segmentIndex,
          onClick: event => {
            event.stopPropagation();
            component.select(item, index, "segments", segmentIndex);
          }
        }, h("p", { lang: "ja" }, segment.ja || "日文待补"), h("p", { lang: "zh-CN" }, segment.zh || "中文待补"));
      }))
    );
  }

  function renderSeries(component, item, index) {
    const image = imageSource(component, item.cover);
    return h("article", component.entryProps(item, index),
      image ? field(component, item, index, "cover", h("img", { className: "fuen-preview-series-cover", src: image, alt: item.name || "系列封面" })) : null,
      field(component, item, index, "name", h("h2", {}, item.name || "未命名系列")),
      field(component, item, index, "slug", h("p", { className: "fuen-preview-meta" }, item.slug || "未设置 slug")),
      field(component, item, index, "order", h("p", {}, `排序：${item.order ?? "未设置"}`)),
      field(component, item, index, "note", h("p", {}, item.note || ""))
    );
  }

  function renderNews(component, item, index) {
    return h("article", component.entryProps(item, index),
      h("div", { className: "fuen-preview-meta" },
        field(component, item, index, "date", h("time", {}, item.date || "未设置日期")),
        field(component, item, index, "category", h("span", {}, item.category || "未分类"))
      ),
      field(component, item, index, "title", h("h2", {}, item.title || "未命名更新")),
      field(component, item, index, "detail", h("p", {}, item.detail || ""))
    );
  }

  function previewTemplate(type) {
    return createClass({
      entryType: type,

      getInitialState() {
        return { key: "", index: -1, field: "", segment: -1, token: 0, status: "实时预览", follow: true };
      },

      componentDidMount() {
        this.messageHandler = event => {
          if (event.origin !== window.location.origin || event.data?.source !== "fuen-admin") return;
          if (event.data.action === "mode") {
            this.setState({ follow: event.data.follow, status: event.data.follow ? "跟随编辑" : "自由滚动" });
            return;
          }
          if (event.data.action !== "locate" || event.data.type !== type) return;
          const items = this.items();
          const index = event.data.id ? items.findIndex(item => Admin.types[type].id(item) === event.data.id) : event.data.index;
          const resolved = index >= 0 ? index : event.data.index;
          const item = items[resolved];
          if (!item) return;
          this.setState({
            key: Admin.entryKey(type, item, resolved),
            index: resolved,
            field: event.data.field || "",
            segment: event.data.segment ?? -1,
            token: this.state.token + 1,
            status: "已定位到编辑内容"
          });
        };
        this.props.window.addEventListener("message", this.messageHandler);
      },

      componentWillUnmount() {
        this.props.window.removeEventListener("message", this.messageHandler);
      },

      componentDidUpdate(previousProps, previousState) {
        if (previousProps.entry !== this.props.entry && this.state.status !== "内容已更新") this.setState({ status: "内容已更新" });
        if (previousState.token === this.state.token) return;
        const root = this.props.document.querySelector(`[data-fuen-entry-key="${CSS.escape(this.state.key)}"]`);
        const target = this.state.segment >= 0 ? root?.querySelector(`[data-fuen-segment="${this.state.segment}"]`) : root;
        target?.scrollIntoView({ behavior: "smooth", block: "start" });
      },

      items() {
        const config = Admin.types[type];
        const value = this.props.entry.getIn(["data", config.list]);
        return value?.toJS ? value.toJS() : [];
      },

      select(item, index, fieldName, segment) {
        this.props.window.parent.postMessage({
          source: "fuen-preview",
          action: "select",
          type,
          id: Admin.types[type].id(item),
          index,
          field: fieldName,
          segment
        }, window.location.origin);
      },

      entryProps(item, index) {
        const key = Admin.entryKey(type, item, index);
        return {
          key,
          className: `fuen-preview-entry${this.state.key === key ? " is-active" : ""}`,
          "data-fuen-entry-key": key,
          onClick: () => this.select(item, index, "")
        };
      },

      render() {
        const items = this.items();
        const renderers = { goods: renderGoods, ss: renderArticle, series: renderSeries, news: renderNews };
        return h("main", { className: `fuen-preview fuen-preview-${type}` },
          h("div", { className: "fuen-preview-status" }, `${this.state.status} · 当前为编辑效果，发布后更新线上页面`),
          items.length ? items.map((item, index) => renderers[type](this, item, index)) : h("p", { className: "fuen-preview-empty" }, "暂无内容")
        );
      }
    });
  }

  CMS.registerPreviewStyle(new URL("./preview.css", window.location.href).href);
  Object.keys(typeFields).forEach(type => CMS.registerPreviewTemplate(type, previewTemplate(type)));
})();
