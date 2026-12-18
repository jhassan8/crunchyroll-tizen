/*
 * Simulcast: the titles of a season (most popular first) in a grid of
 * posters (grid.js), opened from Browse. A switch next to the title changes
 * the season (left: older, right: newer); it starts on the current one.
 * Back returns to Browse.
 */
window.simulcast = {
  id: "simulcast-screen",
  tags: null, // [{ id, title }], newest first
  tagIndex: 0, // season shown
  seasons: {}, // tag id -> items (this session)
  grid: null,
  focus: "grid", // "grid" or "switch"
  request: 0,
  switchTimer: null,
  columns: 8,

  /* ---------- data (also used by Browse for its entry) ---------- */

  // The seasons and the current one ("fall-2026" in November), then done().
  prepare: function (done) {
    if (simulcast.tags) {
      done();
      return;
    }
    service.seasonalTags({
      success: function (response) {
        simulcast.tags = ((response && response.data) || []).map(function (tag) {
          return {
            id: tag.id,
            title: (tag.localization && tag.localization.title) || tag.id,
          };
        });
        simulcast.tagIndex = simulcast.currentIndex();
        done();
      },
      error: function (error) {
        console.log(error);
        done();
      },
    });
  },

  currentIndex: function () {
    var now = new Date();
    var name = ["winter", "spring", "summer", "fall"][Math.floor(now.getMonth() / 3)];
    var id = name + "-" + now.getFullYear();
    for (var i = 0; i < simulcast.tags.length; i++) {
      if (simulcast.tags[i].id === id) {
        return i;
      }
    }
    return 0;
  },

  current: function () {
    return simulcast.tags && simulcast.tags[simulcast.tagIndex];
  },

  // The titles of a season (kept for the session).
  load: function (tag, done) {
    if (simulcast.seasons[tag]) {
      done(simulcast.seasons[tag]);
      return;
    }
    service.season({
      data: { tag: tag },
      success: function (response) {
        var items = mapper.mapItems(response && response.data);
        simulcast.seasons[tag] = items;
        done(items);
      },
      error: function (error) {
        console.log(error);
        done([]);
      },
    });
  },

  /* ---------- screen ---------- */

  open: function () {
    var element = document.createElement("div");
    element.id = simulcast.id;
    element.className = "shelf-screen grid-screen";
    element.innerHTML = `
      <div class="content">
        <div class="topbar">
          <div class="page-title">${translate.go("browse.simulcast")}</div>
          <div class="season-switch">
            <i class="fa-solid fa-chevron-left"></i><span></span><i class="fa-solid fa-chevron-right"></i>
          </div>
        </div>
        <div class="simulcast-grid"></div>
        <div class="message"></div>
        <div class="logo-fixed">
          <img src="server/img/logo-big.png"/>
        </div>
      </div>`;
    document.body.appendChild(element);
    main.state = simulcast.id;
    simulcast.focus = "grid";
    loading.start();
    simulcast.prepare(function () {
      loading.end();
      if (!document.getElementById(simulcast.id)) {
        return;
      }
      if (!simulcast.tags || !simulcast.tags.length) {
        simulcast.element(".message").textContent = translate.go("browse.error");
        return;
      }
      simulcast.showSeason();
    });
  },

  destroy: function () {
    clearTimeout(simulcast.switchTimer);
    simulcast.request++;
    simulcast.clearGrid();
    var element = document.getElementById(simulcast.id);
    if (element) {
      document.body.removeChild(element);
    }
  },

  element: function (selector) {
    return document.querySelector("#" + simulcast.id + " " + selector);
  },

  clearGrid: function () {
    if (simulcast.grid) {
      simulcast.grid.destroy();
      simulcast.grid = null;
    }
  },

  // The switch shows the season; its titles load once it stops changing.
  showSwitch: function () {
    var tag = simulcast.current();
    simulcast.element(".season-switch span").textContent = tag ? tag.title : "";
    var item = simulcast.element(".season-switch");
    item.classList.toggle("selected", simulcast.focus === "switch");
    item.classList.toggle("first", simulcast.tagIndex >= simulcast.tags.length - 1);
    item.classList.toggle("last", simulcast.tagIndex <= 0);
  },

  showSeason: function () {
    simulcast.showSwitch();
    var tag = simulcast.current();
    var request = ++simulcast.request;
    simulcast.clearGrid();
    simulcast.element(".simulcast-grid").innerHTML = "";
    simulcast.element(".message").textContent = "";
    loading.start();
    simulcast.load(tag.id, function (items) {
      loading.end();
      if (request !== simulcast.request || !document.getElementById(simulcast.id)) {
        return;
      }
      if (!items.length) {
        simulcast.element(".message").textContent = translate.go("browse.simulcast_empty");
        if (simulcast.focus === "grid") {
          simulcast.focusSwitch(true);
        }
        return;
      }
      simulcast.grid = new Grid(simulcast.element(".simulcast-grid"), items, {
        columns: simulcast.columns,
        posters: true,
        fill: true,
        caption: simulcast.caption,
      });
      simulcast.grid.activate(simulcast.focus === "grid");
    });
  },

  // The title and its audio: "Sub | Dub".
  caption: function (item) {
    var meta = item.meta || {};
    var audio = [meta.sub && translate.go("home.meta.sub"), meta.dub && translate.go("home.meta.dub")]
      .filter(Boolean)
      .join(" | ");
    return `
      <div class="name">${Shelf.escape(item.title || "")}</div>
      <div class="sub">${Shelf.escape(audio)}</div>`;
  },

  focusSwitch: function (on) {
    simulcast.focus = on ? "switch" : "grid";
    if (simulcast.grid) {
      simulcast.grid.activate(!on);
    }
    simulcast.showSwitch();
  },

  // Left: an older season, right: a newer one.
  changeSeason: function (step) {
    var next = simulcast.tagIndex + step;
    if (next < 0 || next >= simulcast.tags.length) {
      return;
    }
    simulcast.tagIndex = next;
    simulcast.showSwitch();
    clearTimeout(simulcast.switchTimer);
    simulcast.switchTimer = setTimeout(simulcast.showSeason, 400);
  },

  back: function () {
    simulcast.destroy();
    browse.init(0);
  },

  /* ---------- keys ---------- */

  keyDown: function (event) {
    var key = event.keyCode;
    if (tvKey.IS_KEY_BACK(key) === key) {
      simulcast.back();
      return;
    }
    if (!simulcast.tags || !simulcast.tags.length) {
      return;
    }
    if (simulcast.focus === "switch") {
      switch (key) {
        case tvKey.KEY_LEFT:
          simulcast.changeSeason(1);
          break;
        case tvKey.KEY_RIGHT:
          simulcast.changeSeason(-1);
          break;
        case tvKey.KEY_DOWN:
        case tvKey.KEY_ENTER:
        case tvKey.KEY_PANEL_ENTER:
          if (simulcast.grid) {
            simulcast.focusSwitch(false);
          }
          break;
      }
      return;
    }
    var grid = simulcast.grid;
    if (!grid) {
      if (key === tvKey.KEY_UP) {
        simulcast.focusSwitch(true);
      }
      return;
    }
    switch (key) {
      case tvKey.KEY_UP:
        if (grid.move(key) === "top") {
          simulcast.focusSwitch(true);
        }
        break;
      case tvKey.KEY_DOWN:
      case tvKey.KEY_LEFT:
      case tvKey.KEY_RIGHT:
        grid.move(key);
        break;
      case tvKey.KEY_ENTER:
      case tvKey.KEY_PANEL_ENTER:
        Shelf.openDetails(simulcast.id, grid.item());
        break;
    }
  },
};
