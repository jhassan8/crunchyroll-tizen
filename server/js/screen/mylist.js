/*
 * My List: the watchlist and the user's custom lists, one row each (Shelf,
 * see shelf.js), with the focused item in the header.
 */
window.mylist = {
  id: "mylist-screen",
  data: {
    lists: [],
  },
  shelf: null,

  init: function () {
    var element = document.createElement("div");
    element.id = mylist.id;
    element.className = "shelf-screen";
    document.body.appendChild(element);
    // Fresh data (screenCache): at once and where it was.
    var cached = screenCache.get("mylist");
    if (cached) {
      mylist.data.lists = cached;
      mylist.render(element, screenCache.state("mylist"));
      return;
    }
    loading.start();
    mylist.loadLists(function (lists) {
      if (!document.getElementById(mylist.id)) {
        return; // left while loading
      }
      screenCache.set("mylist", lists);
      mylist.data.lists = lists;
      mylist.render(element);
      loading.end();
    });
  },

  render: function (element, state) {
    var empty = !mylist.data.lists.length;
    element.innerHTML = `
    <div class="content">
      ${Shelf.headerHtml()}
      <div class="shelf"></div>
      ${
        empty
          ? `<div class="empty">
              <img src="server/img/empty_data.png"/>
              <div class="text">${translate.go("lists.nothing")}</div>
            </div>`
          : ""
      }
      <div class="logo-fixed">
        <img src="server/img/logo-big.png"/>
      </div>
    </div>`;
    element.classList.toggle("is-empty", empty);
    if (empty) {
      return;
    }
    var details = element.querySelector(".details");
    mylist.shelf = new Shelf(element.querySelector(".shelf"), mylist.data.lists, {
      onFocus: function (item) {
        Shelf.showItem(details, item);
      },
    });
    mylist.shelf.focus(0);
    mylist.shelf.restore(state);
    Shelf.showItem(details, mylist.shelf.item());
  },

  destroy: function () {
    if (mylist.shelf) {
      screenCache.saveState("mylist", mylist.shelf.state());
      mylist.shelf.destroy();
      mylist.shelf = null;
    }
    mylist.data.lists = [];
    var element = document.getElementById(mylist.id);
    if (element) {
      document.body.removeChild(element);
    }
  },

  keyDown: function (event) {
    var shelf = mylist.shelf;
    switch (event.keyCode) {
      case tvKey.IS_KEY_BACK(event.keyCode):
        menu.open();
        break;
      case tvKey.KEY_UP:
      case tvKey.KEY_DOWN:
      case tvKey.KEY_RIGHT:
        if (shelf) {
          shelf.move(event.keyCode);
        }
        break;
      case tvKey.KEY_LEFT:
        if (!shelf || shelf.move(event.keyCode) === "start") {
          menu.open();
        }
        break;
      case tvKey.KEY_ENTER:
      case tvKey.KEY_PANEL_ENTER:
        if (shelf && shelf.item()) {
          Shelf.openDetails(mylist.id, shelf.item());
        }
        break;
    }
  },

  // The watchlist first, then the custom lists in their order. Lists that
  // fail or are empty are left out; the screen opens with the others.
  loadLists: function (done) {
    var lists = [];
    var pending = 0;
    var finish = function () {
      if (--pending === 0) {
        done(
          lists
            .filter(function (list) {
              return list && list.items.length;
            })
            .sort(function (a, b) {
              return a.order - b.order;
            })
        );
      }
    };
    // Every list with wide cards, as My List always had.
    var load = function (order, title, method, data) {
      pending++;
      service[method]({
        data: data,
        success: function (response) {
          lists.push({
            order: order,
            title: title,
            wide: true,
            items: mapper.mapItems(response && response.data),
          });
          finish();
        },
        error: function (error) {
          console.log(error);
          finish();
        },
      });
    };

    pending++; // until the custom lists are known
    load(0, translate.go("lists.watchlist"), "getWatchList");
    service.getCustomLists({
      success: function (response) {
        ((response && response.data) || []).forEach(function (list, index) {
          load(index + 1, list.title, "getCustomListItems", list.list_id);
        });
        finish();
      },
      error: function (error) {
        console.log(error);
        finish();
      },
    });
  },

  // Every watchlist change goes through here: My List is asked again.
  toggleStatus: function (id, status, callback) {
    var action = status ? "addWatchlist" : "removeWatchlist";
    service[action]({
      data: {
        content_id: id,
      },
      success: function (response) {
        screenCache.invalidate("mylist");
        callback.success(response);
      },
      error: callback.error,
    });
  },
};
