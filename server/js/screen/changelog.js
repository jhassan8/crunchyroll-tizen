window.changelog = {
  id: "changelog-modal",
  data: {
    version: "v1.2.0",
    changes: ["subtitles", "subtitle_settings", "player", "fixes"],
    contributors: ["stationgithub"],
  },

  init: function () {
    if (session.storage.version === changelog.data.version) {
      return;
    }
    session.storage.version = changelog.data.version;
    session.update();

    var changelog_element = document.createElement("div");
    changelog_element.id = changelog.id;

    changelog_element.innerHTML = `
      <div class="content">
        <div class="header">${translate.go("changelog.title", {
          version: changelog.data.version,
        })}</div>
        <div class="body">
          <ul class="changes">${changelog.getChanges()}</ul>
          ${changelog.getThanks()}
        </div>
        <div class="footer">
          <div class="extra">${translate.go("changelog.github")}</div>
          <a class="button ${login.id}-option">OK</a>
        </div>
      </div>`;

    document.body.appendChild(changelog_element);
    main.state = changelog.id;
  },

  destroy: function () {
    main.state = home.id;
    document.body.removeChild(document.getElementById(changelog.id));
  },

  getChanges: function () {
    var content_changes = "";
    changelog.data.changes.forEach((element) => {
      content_changes += `
      <li>
        <div class="change-title">
          ${translate.go(`changelog.changes.${element}.title`)}
        </div>
        <div class="change-description">
          ${translate.go(`changelog.changes.${element}.description`)}
        </div>
      </li>`;
    });
    return content_changes;
  },

  getThanks: function () {
    var contributors = changelog.data.contributors || [];
    if (!contributors.length) {
      return "";
    }
    var names = contributors.map((name) => "@" + name).join(", ");
    return `<div class="thanks">${translate.go("changelog.thanks", {
      names: names,
    })}</div>`;
  },

  keyDown: function (event) {
    switch (event.keyCode) {
      case tvKey.KEY_PANEL_ENTER:
      case tvKey.KEY_ENTER:
      case tvKey.IS_KEY_BACK(event.keyCode):
        changelog.destroy();
        break;
    }
  },
};
