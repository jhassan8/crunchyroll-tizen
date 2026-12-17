/*
 * Confirmation dialog for actions that cannot be undone (removing from the
 * history...). Same look as the exit dialog. The focus starts on Cancel and
 * Back cancels, so a stray Enter never confirms.
 *
 *   confirmDialog.open({
 *     message: "Remove it?",
 *     yes: "Remove",          // the action
 *     no: "Cancel",           // leave out for a single OK button (notices)
 *     onYes: function () {},
 *     onNo: function () {},
 *   });
 */
window.confirmDialog = {
  id: "confirm-screen",
  previous: null,
  options: null,
  confirm: false, // true when the action button has the focus

  open: function (options) {
    confirmDialog.close();
    confirmDialog.options = options;
    var element = document.createElement("div");
    element.id = confirmDialog.id;
    element.className = "dialog-screen";
    element.innerHTML = `
      <div class="dialog">
        <div class="text"></div>
        <div class="buttons">
          <div class="button" id="confirm-screen-yes"></div>
          ${options.no ? '<div class="button" id="confirm-screen-no"></div>' : ""}
        </div>
      </div>`;
    element.querySelector(".text").textContent = options.message;
    element.querySelector("#confirm-screen-yes").textContent = options.yes;
    if (options.no) {
      element.querySelector("#confirm-screen-no").textContent = options.no;
    }
    document.body.appendChild(element);

    confirmDialog.previous = main.state;
    main.state = confirmDialog.id;
    confirmDialog.move(!options.no);
  },

  close: function () {
    var element = document.getElementById(confirmDialog.id);
    if (element) {
      document.body.removeChild(element);
      main.state = confirmDialog.previous;
    }
  },

  keyDown: function (event) {
    var options = confirmDialog.options;
    switch (event.keyCode) {
      case tvKey.IS_KEY_BACK(event.keyCode):
        confirmDialog.close();
        options.onNo && options.onNo();
        break;
      case tvKey.KEY_LEFT:
        confirmDialog.move(true);
        break;
      case tvKey.KEY_RIGHT:
        confirmDialog.move(!options.no);
        break;
      case tvKey.KEY_ENTER:
      case tvKey.KEY_PANEL_ENTER:
        var confirmed = confirmDialog.confirm;
        confirmDialog.close();
        if (confirmed) {
          options.onYes && options.onYes();
        } else {
          options.onNo && options.onNo();
        }
        break;
    }
  },

  move: function (confirm) {
    confirmDialog.confirm = confirm;
    var yes = document.getElementById(confirmDialog.id + "-yes");
    var no = document.getElementById(confirmDialog.id + "-no");
    yes.classList.toggle("selected", confirm);
    if (no) {
      no.classList.toggle("selected", !confirm);
    }
  },
};
