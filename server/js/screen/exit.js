/*
 * "Exit Crunchyroll?" dialog. Focus starts on Cancel; Back also cancels.
 * Signing out is not offered here: it lives in the menu.
 */
window.exit = {
  id: "exit-screen",
  previous: null,
  confirm: false, // true when "Exit" has the focus

  init: function () {
    var element = document.createElement("div");
    element.id = exit.id;
    element.className = "dialog-screen";
    element.innerHTML = `
      <div class="dialog">
        <div class="text">${translate.go("exit.message")}</div>
        <div class="buttons">
          <div class="button" id="exit-screen-yes">${translate.go("exit.yes")}</div>
          <div class="button" id="exit-screen-no">${translate.go("exit.no")}</div>
        </div>
      </div>`;
    document.body.appendChild(element);

    exit.previous = main.state;
    main.state = exit.id;
    exit.move(false);
  },

  destroy: function () {
    var element = document.getElementById(exit.id);
    if (element) {
      document.body.removeChild(element);
    }
    main.state = exit.previous;
  },

  keyDown: function (event) {
    switch (event.keyCode) {
      case tvKey.IS_KEY_BACK(event.keyCode):
      case tvKey.KEY_EXIT:
        exit.destroy();
        break;
      case tvKey.KEY_LEFT:
        exit.move(true);
        break;
      case tvKey.KEY_RIGHT:
        exit.move(false);
        break;
      case tvKey.KEY_ENTER:
      case tvKey.KEY_PANEL_ENTER:
        if (exit.confirm) {
          exit.quit();
        } else {
          exit.destroy();
        }
        break;
    }
  },

  move: function (confirm) {
    exit.confirm = confirm;
    document.getElementById(exit.id + "-yes").classList.toggle("selected", confirm);
    document.getElementById(exit.id + "-no").classList.toggle("selected", !confirm);
  },

  quit: function () {
    if (typeof electronUtilsRender !== "undefined") {
      electronUtilsRender.exitApp();
    } else if (typeof tizen !== "undefined") {
      tizen.application.getCurrentApplication().exit();
    } else {
      // webOS and browsers.
      window.close();
    }
  },
};
