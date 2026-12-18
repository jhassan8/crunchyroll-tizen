/*
 * History: the episodes watched lately in a grid (grid.js), each card with
 * its series and episode below. The bar above has "Clear history" (up from
 * the first row); Enter on a card opens a small menu on it: watch (the
 * details) or remove it. Removing and clearing ask for a confirmation.
 */
window.historyScreen = {
  id: "history-screen",
  data: [],
  grid: null,
  focus: "grid", // "grid", "clear" (the bar button) or "menu" (on a card)
  menuIndex: 0, // option of the card menu with the focus

  init: function () {
    var element = document.createElement("div");
    element.id = historyScreen.id;
    element.className = "shelf-screen grid-screen";
    document.body.appendChild(element);
    // Fresh data (screenCache): at once and where it was.
    var cached = screenCache.get("history");
    if (cached) {
      historyScreen.data = cached;
      historyScreen.render(screenCache.state("history"));
      return;
    }
    loading.start();
    service.history({
      success: function (response) {
        if (!document.getElementById(historyScreen.id)) {
          return; // left while loading
        }
        historyScreen.data = mapper.history(response);
        screenCache.set("history", historyScreen.data);
        historyScreen.render();
        loading.end();
      },
      error: function (error) {
        console.log(error);
        if (document.getElementById(historyScreen.id)) {
          historyScreen.data = [];
          historyScreen.render();
        }
        loading.end();
      },
    });
  },

  destroy: function () {
    if (historyScreen.grid) {
      screenCache.saveState("history", { index: historyScreen.grid.index });
    }
    historyScreen.clearGrid();
    historyScreen.data = [];
    historyScreen.focus = "grid";
    var element = document.getElementById(historyScreen.id);
    if (element) {
      document.body.removeChild(element);
    }
  },

  clearGrid: function () {
    if (historyScreen.grid) {
      historyScreen.grid.destroy();
      historyScreen.grid = null;
    }
  },

  render: function (state) {
    var element = document.getElementById(historyScreen.id);
    var empty = !historyScreen.data.length;
    historyScreen.clearGrid();
    historyScreen.focus = "grid";
    element.classList.toggle("is-empty", empty);
    element.innerHTML = `
    <div class="content">
      <div class="topbar">
        <div class="page-title">${translate.go("menu.history")}</div>
        <a class="action" data-action="clear">
          <i class="fa-solid fa-trash"></i><span>${translate.go("history.clear")}</span>
        </a>
      </div>
      <div class="history-grid"></div>
      ${
        empty
          ? `<div class="empty">
              <img src="server/img/empty_data.png"/>
              <div class="text">${translate.go("history.empty")}</div>
            </div>`
          : ""
      }
      <div class="logo-fixed">
        <img src="server/img/logo-big.png"/>
      </div>
    </div>`;
    if (!empty) {
      historyScreen.grid = new Grid(element.querySelector(".history-grid"), historyScreen.data, {
        fill: true,
        caption: historyScreen.caption,
      });
      if (state && state.index > 0) {
        historyScreen.grid.focus(state.index);
      }
    }
  },

  // Series and episode under the card: "JUJUTSU KAISEN" and
  // "S5 E50 · 15 min left" (or "Watched").
  caption: function (item) {
    var meta = item.meta || {};
    var parts = [];
    if (meta.number) {
      parts.push(
        meta.season
          ? translate.go("home.meta.season", { season: meta.season, episode: meta.number })
          : translate.go("home.meta.episode", { episode: meta.number })
      );
    }
    if (item.watched) {
      parts.push(translate.go("home.episodes.watched"));
    } else if (item.playhead && item.duration) {
      parts.push(
        translate.go("home.meta.left", { minutes: Math.max(1, item.duration - item.playhead) })
      );
    }
    return `
      <div class="name">${Shelf.escape(item.title || "")}</div>
      <div class="sub">${Shelf.escape(parts.join(" · "))}</div>`;
  },

  /* ---------- keys ---------- */

  keyDown: function (event) {
    var key = event.keyCode;
    if (historyScreen.focus === "menu") {
      historyScreen.menuKey(key);
      return;
    }
    if (tvKey.IS_KEY_BACK(key) === key) {
      menu.open();
      return;
    }
    if (historyScreen.focus === "clear") {
      historyScreen.clearKey(key);
      return;
    }
    var grid = historyScreen.grid;
    if (!grid) {
      // Empty: nothing to clear, only the side menu is left.
      if (key === tvKey.KEY_LEFT) {
        menu.open();
      }
      return;
    }
    switch (key) {
      case tvKey.KEY_UP:
        if (grid.move(key) === "top") {
          historyScreen.focusClear(true);
        }
        break;
      case tvKey.KEY_DOWN:
      case tvKey.KEY_RIGHT:
        grid.move(key);
        break;
      case tvKey.KEY_LEFT:
        if (grid.move(key) === "start") {
          menu.open();
        }
        break;
      case tvKey.KEY_ENTER:
      case tvKey.KEY_PANEL_ENTER:
        historyScreen.openMenu();
        break;
    }
  },

  /* ---------- "clear history" in the bar ---------- */

  focusClear: function (on) {
    historyScreen.focus = on ? "clear" : "grid";
    document
      .querySelector("#" + historyScreen.id + " .topbar .action")
      .classList.toggle("selected", on);
    if (historyScreen.grid) {
      historyScreen.grid.activate(!on);
    }
  },

  clearKey: function (key) {
    switch (key) {
      case tvKey.KEY_DOWN:
        if (historyScreen.grid) {
          historyScreen.focusClear(false);
        }
        break;
      case tvKey.KEY_LEFT:
        menu.open();
        break;
      case tvKey.KEY_ENTER:
      case tvKey.KEY_PANEL_ENTER:
        confirmDialog.open({
          message: translate.go("history.confirm_clear"),
          yes: translate.go("history.yes_clear"),
          no: translate.go("history.cancel"),
          onYes: historyScreen.clear,
        });
        break;
    }
  },

  /* ---------- the menu on a card: watch or remove ---------- */

  openMenu: function () {
    var card = historyScreen.grid.card();
    var element = document.createElement("div");
    element.className = "card-menu";
    element.innerHTML = `
      <a data-action="watch"><i class="fa-solid fa-play"></i>${translate.go("history.watch")}</a>
      <a data-action="remove"><i class="fa-solid fa-xmark"></i>${translate.go("history.remove")}</a>`;
    card.appendChild(element);
    historyScreen.focus = "menu";
    historyScreen.selectMenu(0);
  },

  closeMenu: function () {
    var menuElement = document.querySelector("#" + historyScreen.id + " .card-menu");
    if (menuElement) {
      menuElement.parentNode.removeChild(menuElement);
    }
    historyScreen.focus = "grid";
  },

  selectMenu: function (index) {
    var options = document.querySelectorAll("#" + historyScreen.id + " .card-menu a");
    historyScreen.menuIndex = Math.max(0, Math.min(options.length - 1, index));
    for (var i = 0; i < options.length; i++) {
      options[i].classList.toggle("selected", i === historyScreen.menuIndex);
    }
  },

  menuKey: function (key) {
    if (tvKey.IS_KEY_BACK(key) === key) {
      historyScreen.closeMenu();
      return;
    }
    switch (key) {
      case tvKey.KEY_UP:
        historyScreen.selectMenu(historyScreen.menuIndex - 1);
        break;
      case tvKey.KEY_DOWN:
        historyScreen.selectMenu(historyScreen.menuIndex + 1);
        break;
      case tvKey.KEY_ENTER:
      case tvKey.KEY_PANEL_ENTER:
        var item = historyScreen.grid.item();
        var remove = historyScreen.menuIndex === 1;
        historyScreen.closeMenu();
        if (remove) {
          historyScreen.confirmRemove(item);
        } else {
          Shelf.openDetails(historyScreen.id, item);
        }
        break;
    }
  },

  /* ---------- remove ---------- */

  confirmRemove: function (item) {
    var meta = item.meta || {};
    var episode = "";
    if (meta.number) {
      episode =
        " " +
        translate.go(meta.season ? "home.meta.season" : "home.meta.episode", {
          season: meta.season,
          episode: meta.number,
        });
    }
    confirmDialog.open({
      message: translate.go("history.confirm_remove", { title: item.title + episode }),
      yes: translate.go("history.yes_remove"),
      no: translate.go("history.cancel"),
      onYes: function () {
        historyScreen.remove(item);
      },
    });
  },

  remove: function (item) {
    loading.start();
    service.deleteHistory({
      data: item.contentId,
      success: function () {
        loading.end();
        var grid = historyScreen.grid;
        if (!grid || grid.item() !== item) {
          return;
        }
        grid.remove();
        historyScreen.data = grid.items;
        // The history changed, and so may have "continue watching".
        screenCache.set("history", historyScreen.data);
        screenCache.invalidate("home");
        if (!grid.items.length) {
          historyScreen.render();
        }
      },
      error: historyScreen.failed,
    });
  },

  clear: function () {
    loading.start();
    service.deleteHistory({
      success: function () {
        loading.end();
        screenCache.set("history", []);
        screenCache.invalidate("home");
        if (document.getElementById(historyScreen.id)) {
          historyScreen.data = [];
          historyScreen.render();
        }
      },
      error: historyScreen.failed,
    });
  },

  failed: function (error) {
    console.log("history", error);
    loading.end();
    confirmDialog.open({
      message: translate.go("history.error"),
      yes: translate.go("history.ok"),
    });
  },
};
