/*
 * Browse: the categories in a list on the left, each with its icon, and the
 * focused one's image as the background. The focused category stays at the
 * same height and the list moves (translateY to its measured position); it
 * shows its description. Enter opens the category as a home of its own (one
 * row per subcategory); back there returns here, on the same category.
 * Browse is a screen of its own: no side menu, back returns to the home.
 * The first entry is the simulcast of the season (simulcast.js); the
 * categories follow it.
 */
window.browse = {
  id: "browse-screen",
  data: {
    categories: [],
  },
  index: 0,
  backgroundTimer: null,

  init: function (selected) {
    var element = document.createElement("div");
    element.id = browse.id;
    element.innerHTML = `
      <div class="content">
        <div class="background"><img></div>
        <div class="list">
          <div class="track"></div>
        </div>
        <div class="message"></div>
        <div class="logo-fixed">
          <img src="server/img/logo-big.png"/>
        </div>
      </div>`;
    document.body.appendChild(element);
    main.state = browse.id;

    // From the menu: on the last category focused.
    if (selected === undefined) {
      var state = screenCache.state("browse");
      selected = state ? state.index : 0;
    }
    var cached = screenCache.get("browse");
    if (cached) {
      browse.data.categories = cached;
      browse.render(selected);
      menu.destroy();
      return;
    }
    loading.start();
    service.categories({
      success: function (response) {
        loading.end();
        if (!document.getElementById(browse.id)) {
          return; // left while loading
        }
        browse.data.categories = (response && response.items) || [];
        if (browse.data.categories.length) {
          screenCache.set("browse", browse.data.categories);
        }
        browse.render(selected || 0);
        menu.destroy();
      },
      error: function (error) {
        console.log(error);
        loading.end();
        if (document.getElementById(browse.id)) {
          browse.data.categories = [];
          browse.render(0);
          menu.destroy();
        }
      },
    });
  },

  // Leaving Browse from the menu also closes a category open from it.
  destroy: function () {
    clearTimeout(browse.backgroundTimer);
    screenCache.saveState("browse", { index: browse.index });
    if (home.fromCategory.state) {
      home.destroy();
      home.fromCategory.state = false;
    }
    var element = document.getElementById(browse.id);
    if (element) {
      document.body.removeChild(element);
    }
  },

  element: function (selector) {
    return document.querySelector("#" + browse.id + " " + selector);
  },

  render: function (selected) {
    var categories = browse.data.categories;
    browse.element(".message").textContent = categories.length ? "" : translate.go("browse.error");
    browse.element(".track").innerHTML =
      `
          <div class="item simulcast">
            <i class="icon fa-solid fa-calendar-days"></i>
            <div class="text">
              <div class="name">${Shelf.escape(translate.go("browse.simulcast"))}</div>
              <div class="description"></div>
            </div>
          </div>` +
      categories
      .map(function (category) {
        return `
          <div class="item">
            <img class="icon" src="${browse.image(category.images.low, 96)}">
            <div class="text">
              <div class="name">${Shelf.escape(category.localization.title)}</div>
              <div class="description">${Shelf.escape(
                category.localization.description || ""
              )}</div>
            </div>
          </div>`;
      })
      .join("");
    browse.index = -1;
    browse.focus(Math.min(selected, categories.length), true);
    // The season and its most popular title, for the simulcast entry.
    simulcast.prepare(function () {
      var tag = simulcast.current();
      if (!tag || !document.getElementById(browse.id)) {
        return;
      }
      browse.element(".item.simulcast .description").textContent = translate.go(
        "browse.simulcast_description",
        { season: tag.title }
      );
      simulcast.load(tag.id, function (items) {
        browse.simulcastImage = items[0] ? mapper.image(items[0].background, 1200) : "";
        if (browse.index === 0 && document.getElementById(browse.id)) {
          browse.element(".background img").setAttribute("src", browse.simulcastImage);
        }
      });
    });
  },

  simulcastImage: "",

  // The source of the smallest image at least this wide (or the largest).
  image: function (images, width) {
    images = images || [];
    var image =
      images.filter(function (image) {
        return image.width >= width;
      })[0] || images[images.length - 1];
    return (image && image.source) || "";
  },

  items: function () {
    return document.querySelectorAll("#" + browse.id + " .list .item");
  },

  // The focused category stays at the same height: the track moves to its
  // measured position. Its background changes once the focus settles.
  focus: function (index, now) {
    var items = browse.items();
    if (index < 0 || index >= items.length || index === browse.index) {
      return;
    }
    if (items[browse.index]) {
      items[browse.index].classList.remove("focus");
    }
    browse.index = index;
    var item = items[index];
    item.classList.add("focus");
    var list = browse.element(".list");
    var top = item.offsetTop - list.offsetHeight * 0.38 + item.offsetHeight / 2;
    browse.element(".track").style.transform = "translateY(" + -Math.round(top) + "px)";

    clearTimeout(browse.backgroundTimer);
    var show = function () {
      var category = browse.data.categories[browse.index - 1];
      browse
        .element(".background img")
        .setAttribute(
          "src",
          category ? browse.image(category.images.background, 1200) : browse.simulcastImage
        );
    };
    if (now) {
      show();
    } else {
      browse.backgroundTimer = setTimeout(show, 250);
    }
  },

  keyDown: function (event) {
    var key = event.keyCode;
    if (tvKey.IS_KEY_BACK(key) === key) {
      // Back to the home, with the side menu again.
      browse.destroy();
      menu.init();
      home.restart();
      return;
    }
    switch (key) {
      case tvKey.KEY_UP:
        browse.focus(browse.index - 1);
        break;
      case tvKey.KEY_DOWN:
        browse.focus(browse.index + 1);
        break;
      case tvKey.KEY_ENTER:
      case tvKey.KEY_PANEL_ENTER:
        if (browse.index === 0) {
          // The simulcast: Browse closes (without leaving), back returns.
          clearTimeout(browse.backgroundTimer);
          document.body.removeChild(document.getElementById(browse.id));
          simulcast.open();
        } else {
          browse.open(browse.index);
        }
        break;
    }
  },

  // Opens a category (its entry: index, after the simulcast one) as a home
  // with a row per subcategory.
  open: function (index) {
    var category = browse.data.categories[index - 1];
    loading.start();
    home.data.main = null;
    mapper.listByCategories(category.tenant_category, category.sub_categories, {
      success: function () {
        loading.end();
        var element = document.getElementById(browse.id);
        if (!element) {
          return;
        }
        home.fromCategory.state = true;
        home.fromCategory.index = index;
        home.fromCategory.title = category.localization.title;
        // Only the screen: the category stays open (home.fromCategory).
        clearTimeout(browse.backgroundTimer);
        document.body.removeChild(element);
        home.init();
      },
      error: function () {
        loading.end();
        confirmDialog.open({
          message: translate.go("browse.empty"),
          yes: translate.go("history.ok"),
        });
      },
    });
  },
};
