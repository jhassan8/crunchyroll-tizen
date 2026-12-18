/*
 * Search: a bar with the search field and filters (type, dubbed in the
 * user's language), then a grid of posters (grid.js). Before typing it shows
 * the most popular titles; while typing the results update once the typing
 * pauses. The filters work on the results already loaded, without asking
 * again.
 */
window.search = {
  id: "search-screen",
  grid: null,
  items: [], // popular titles or the results of the query
  mode: "popular", // "popular" or "results"
  query: "", // query of the results shown
  type: "all", // "all", "series" or "movie_listing"
  dub: false, // only titles with audio in the user's language
  focus: "bar", // "bar" or "grid"
  barIndex: 0, // 0 the field, then the filters
  request: 0, // id of the latest request: older answers are ignored
  typingTimer: null,
  toGrid: false, // move to the results when they arrive (after "done")
  more: false, // more popular titles to load
  loadingMore: false,
  columns: 8,

  init: function () {
    var element = document.createElement("div");
    element.id = search.id;
    element.className = "shelf-screen";
    var t = function (key, params) {
      return translate.go("search." + key, params);
    };
    element.innerHTML = `
      <div class="content">
        <div class="search-bar">
          <div class="field" data-bar>
            <i class="fa-solid fa-magnifying-glass"></i><span class="text"></span>
          </div>
          <div class="filters">
            <a class="chip" data-bar data-type="all">${t("all")}</a>
            <a class="chip" data-bar data-type="series">${t("series")}</a>
            <a class="chip" data-bar data-type="movie_listing">${t("movies")}</a>
            <a class="chip toggle" data-bar data-dub>
              <i class="fa-solid fa-check"></i>${Shelf.escape(
                t("dub", { language: search.languageName() })
              )}
            </a>
          </div>
        </div>
        <div class="results-title"></div>
        <div class="search-grid"></div>
        <div class="message"></div>
        <input type="text" tabindex="-1">
        <div class="logo-fixed">
          <img src="server/img/logo-big.png"/>
        </div>
      </div>`;
    document.body.appendChild(element);

    search.items = [];
    search.mode = "popular";
    search.query = "";
    search.type = "all";
    search.dub = false;
    search.focus = "bar";
    search.barIndex = 0;
    search.more = false;
    // Back to the search as it was (screenCache): its results, text,
    // filters and position.
    var saved = screenCache.get("search");
    if (saved) {
      search.restore(saved);
      return;
    }
    search.showField();
    search.showFilters();
    search.selectBar(0);
    search.loadPopular();
  },

  restore: function (saved) {
    search.items = saved.items;
    search.mode = saved.mode;
    search.query = saved.query;
    search.type = saved.type;
    search.dub = saved.dub;
    search.more = saved.more;
    search.barIndex = saved.barIndex;
    search.focus = saved.focus;
    search.input().value = saved.value;
    search.showField();
    search.showFilters();
    search.render();
    if (search.grid && saved.index > 0) {
      search.grid.focus(saved.index);
    }
    if (search.focus === "grid" && search.grid) {
      search.focusGrid();
    } else {
      search.focusBar();
    }
  },

  destroy: function () {
    clearTimeout(search.typingTimer);
    search.request++;
    if (search.items.length) {
      screenCache.update("search", {
        items: search.items,
        mode: search.mode,
        query: search.query,
        type: search.type,
        dub: search.dub,
        more: search.more,
        barIndex: search.barIndex,
        focus: search.focus,
        value: search.input() ? search.input().value : "",
        index: search.grid ? search.grid.index : 0,
      });
    }
    search.clearGrid();
    var element = document.getElementById(search.id);
    if (element) {
      document.body.removeChild(element);
    }
  },

  element: function (selector) {
    return document.querySelector("#" + search.id + " " + selector);
  },

  input: function () {
    return search.element("input");
  },

  // "Español (América Latina)" for es-419: the audio of the dub filter is
  // the language chosen in the settings.
  languageName: function () {
    var code = session.storage.language;
    return (session.languages.audios && session.languages.audios[code]) || code;
  },

  /* ---------- loading ---------- */

  loadPopular: function () {
    var request = ++search.request;
    search.loadingMore = false;
    loading.start();
    service.popular({
      success: function (response) {
        if (request !== search.request) {
          return;
        }
        loading.end();
        search.more = search.hasMore(response, 0);
        search.show("popular", "", mapper.mapItems(response && response.data));
      },
      error: function (error) {
        console.log(error);
        if (request === search.request) {
          loading.end();
          search.show("popular", "", []);
        }
      },
    });
  },

  hasMore: function (response, start) {
    var count = ((response && response.data) || []).length;
    return count > 0 && start + count < ((response && response.total) || 0);
  },

  // The next page of popular titles, once the focus is on the last two rows.
  // It goes through the filters like the rest.
  loadMore: function () {
    var grid = search.grid;
    if (
      search.mode !== "popular" ||
      !search.more ||
      search.loadingMore ||
      !grid ||
      grid.index < grid.items.length - search.columns * 2
    ) {
      return;
    }
    var request = search.request;
    var start = search.items.length;
    search.loadingMore = true;
    service.popular({
      data: { start: start },
      success: function (response) {
        search.loadingMore = false;
        if (request !== search.request || !search.grid) {
          return;
        }
        var items = mapper.mapItems(response && response.data);
        search.more = search.hasMore(response, start);
        search.items = search.items.concat(items);
        search.grid.add(search.filter(items));
      },
      error: function (error) {
        console.log(error);
        search.loadingMore = false;
      },
    });
  },

  // Fewer than two letters show the popular titles again.
  run: function (query) {
    query = query.trim();
    if (query.length < 2) {
      if (search.mode !== "popular") {
        search.loadPopular();
      }
      return;
    }
    if (query === search.query && search.mode === "results") {
      search.goToResults();
      return;
    }
    var request = ++search.request;
    loading.start();
    service.search({
      data: { query: query },
      success: function (response) {
        if (request !== search.request) {
          return;
        }
        loading.end();
        search.show("results", query, mapper.search(response));
      },
      error: function (error) {
        console.log(error);
        if (request === search.request) {
          loading.end();
          search.show("results", query, []);
        }
      },
    });
  },

  show: function (mode, query, items) {
    if (!document.getElementById(search.id)) {
      return;
    }
    search.mode = mode;
    search.query = query;
    search.items = items;
    // New data: its age starts now (screenCache).
    screenCache.set("search", null);
    search.render();
    search.goToResults();
  },

  /* ---------- results ---------- */

  filtered: function () {
    return search.filter(search.items);
  },

  filter: function (items) {
    var language = session.storage.language;
    return items.filter(function (item) {
      if (search.type !== "all" && item.type !== search.type) {
        return false;
      }
      return !search.dub || ((item.meta && item.meta.audio) || []).indexOf(language) >= 0;
    });
  },

  clearGrid: function () {
    if (search.grid) {
      search.grid.destroy();
      search.grid = null;
    }
  },

  render: function () {
    var list = search.filtered();
    var t = function (key, params) {
      return translate.go("search." + key, params);
    };
    search.clearGrid();
    search.element(".results-title").textContent =
      search.mode === "popular" ? t("popular") : t("results", { query: search.query });

    var message = "";
    if (!list.length && search.items.length) {
      message = t("none_filtered");
    } else if (!list.length && search.mode === "results") {
      message = t("none", { query: search.query });
    }
    search.element(".message").textContent = message;
    search.element(".search-grid").innerHTML = "";

    if (list.length) {
      search.grid = new Grid(search.element(".search-grid"), list, {
        columns: search.columns,
        posters: true,
        fill: true,
        caption: search.caption,
      });
      search.grid.activate(search.focus === "grid");
    } else if (search.focus === "grid") {
      search.focusBar();
    }
  },

  // After "done" on the keyboard the focus goes to the first result.
  goToResults: function () {
    if (search.toGrid && search.grid) {
      search.focusGrid();
    }
    search.toGrid = false;
  },

  // Title and "2019 · Series" under the poster.
  caption: function (item) {
    var meta = item.meta || {};
    var parts = [];
    if (meta.year) {
      parts.push(meta.year);
    }
    parts.push(translate.go(item.type === "movie_listing" ? "search.movie" : "search.serie"));
    return `
      <div class="name">${Shelf.escape(item.title || "")}</div>
      <div class="sub">${Shelf.escape(parts.join(" · "))}</div>`;
  },

  /* ---------- the bar: field and filters ---------- */

  showField: function () {
    var value = search.input().value;
    var text = search.element(".field .text");
    text.textContent = value || translate.go("search.placeholder");
    search.element(".field").classList.toggle("empty", !value);
  },

  showFilters: function () {
    var chips = document.querySelectorAll("#" + search.id + " .chip[data-type]");
    for (var i = 0; i < chips.length; i++) {
      chips[i].classList.toggle("active", chips[i].getAttribute("data-type") === search.type);
    }
    search.element(".chip[data-dub]").classList.toggle("active", search.dub);
  },

  bar: function () {
    return Array.prototype.slice.call(document.querySelectorAll("#" + search.id + " [data-bar]"));
  },

  selectBar: function (index) {
    var items = search.bar();
    search.barIndex = Math.max(0, Math.min(items.length - 1, index));
    items.forEach(function (item, i) {
      item.classList.toggle("selected", search.focus === "bar" && i === search.barIndex);
    });
  },

  focusBar: function () {
    search.focus = "bar";
    if (search.grid) {
      search.grid.activate(false);
    }
    search.selectBar(search.barIndex);
  },

  focusGrid: function () {
    if (!search.grid) {
      return;
    }
    search.focus = "grid";
    search.selectBar(search.barIndex);
    search.grid.activate(true);
  },

  openKeyboard: function () {
    keyboard.init(
      search.input(),
      function () {
        clearTimeout(search.typingTimer);
        search.showField();
        search.toGrid = true;
        search.run(search.input().value);
      },
      function () {
        // Search once the typing pauses.
        search.showField();
        clearTimeout(search.typingTimer);
        search.typingTimer = setTimeout(function () {
          search.run(search.input().value);
        }, 700);
      }
    );
  },

  pressBar: function () {
    var item = search.bar()[search.barIndex];
    if (item.classList.contains("field")) {
      search.openKeyboard();
    } else if (item.hasAttribute("data-dub")) {
      search.dub = !search.dub;
      search.showFilters();
      search.render();
    } else {
      search.type = item.getAttribute("data-type");
      search.showFilters();
      search.render();
    }
  },

  /* ---------- keys ---------- */

  keyDown: function (event) {
    var key = event.keyCode;
    if (search.focus === "grid") {
      search.gridKey(key);
      return;
    }
    if (tvKey.IS_KEY_BACK(key) === key) {
      menu.open();
      return;
    }
    switch (key) {
      case tvKey.KEY_LEFT:
        if (search.barIndex === 0) {
          menu.open();
        } else {
          search.selectBar(search.barIndex - 1);
        }
        break;
      case tvKey.KEY_RIGHT:
        search.selectBar(search.barIndex + 1);
        break;
      case tvKey.KEY_DOWN:
        search.focusGrid();
        break;
      case tvKey.KEY_ENTER:
      case tvKey.KEY_PANEL_ENTER:
        search.pressBar();
        break;
    }
  },

  gridKey: function (key) {
    var grid = search.grid;
    if (tvKey.IS_KEY_BACK(key) === key) {
      search.focusBar();
      return;
    }
    switch (key) {
      case tvKey.KEY_UP:
        if (grid.move(key) === "top") {
          search.focusBar();
        }
        break;
      case tvKey.KEY_DOWN:
      case tvKey.KEY_RIGHT:
        grid.move(key);
        search.loadMore();
        break;
      case tvKey.KEY_LEFT:
        if (grid.move(key) === "start") {
          menu.open();
        }
        break;
      case tvKey.KEY_ENTER:
      case tvKey.KEY_PANEL_ENTER:
        Shelf.openDetails(search.id, grid.item());
        break;
    }
  },
};
