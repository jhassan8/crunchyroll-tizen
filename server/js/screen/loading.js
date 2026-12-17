window.loading = {
  id: "loading-screen",
  active: false,

  start: function () {
    if(!document.getElementById(loading.id)) {
      loading.active = true;
      var loading_element = document.createElement("div");
      loading_element.id = loading.id;
      loading_element.className = "flat";
      loading_element.innerHTML = `
      <div class="content">
        <img class="logo breathe" src="server/img/logo.png" alt="">
      </div>`;
      document.body.appendChild(loading_element);
    }
    loading.active = true;
  },

  end: function () {
    document.getElementById(loading.id) &&
      document.body.removeChild(document.getElementById(this.id));
    loading.active = false;
  },

  init: function () {
    var loading_element = document.createElement("div");
    loading_element.id = loading.id;

    loading_element.innerHTML = `
    <div class="content">
      <img class="logo breathe" src="server/img/logo.png" alt="">
    </div>`;
    document.body.appendChild(loading_element);

    main.state = loading.id;
  },

  destroy: function () {
    document.body.removeChild(document.getElementById(this.id));
  },

  keyDown: function (event) {
    switch (event.keyCode) {
      case tvKey.IS_KEY_BACK(event.keyCode):
      case tvKey.KEY_EXIT:
        // Only leave the app: signing out stays in the menu, where it is
        // not one Back press away while something is loading.
        exit.init();
        break;
    }
  },
};
