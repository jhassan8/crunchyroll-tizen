/*
 * Profile selection (GET /accounts/v1/me/multiprofile).
 *
 * The focused profile grows and the others dim; the profile in use carries a
 * small "Current" label. Accounts with a single profile skip this screen
 * (see main.events.profiles).
 */
window.profilesScreen = {
  id: "profiles-screen",
  focused: 0,
  busy: false,
  avatarUrl: "https://static.crunchyroll.com/assets/avatar/510x510/",

  init: function () {
    var profiles = session.storage.profiles || [];
    menu.destroy();

    var element = document.createElement("div");
    element.id = profilesScreen.id;
    element.innerHTML = `
    <div class="content">
      <div class="legend">${translate.go("profiles.label")}</div>
      <ul class="profiles">${profilesScreen.items(profiles)}</ul>
      <div class="error" id="profiles-error"></div>
    </div>`;
    document.body.appendChild(element);

    var current = -1;
    profiles.forEach(function (profile, index) {
      if (profile.is_selected) current = index;
    });
    profilesScreen.busy = false;
    profilesScreen.focus(Math.max(0, current));
    main.state = profilesScreen.id;
  },

  destroy: function () {
    var element = document.getElementById(profilesScreen.id);
    if (element) {
      document.body.removeChild(element);
    }
  },

  items: function (profiles) {
    return profiles
      .map(function (profile) {
        var avatar = profile.avatar || "0001-cr-white-orange.png";
        return `
        <li data-id="${profilesScreen.escape(profile.profile_id)}">
          <img src="${profilesScreen.avatarUrl + encodeURIComponent(avatar)}" alt="">
          <span class="name">${profilesScreen.escape(String(profile.profile_name || "").trim())}</span>
          <span class="current">${profile.is_selected ? translate.go("profiles.current") : ""}</span>
        </li>`;
      })
      .join("");
  },

  escape: function (text) {
    return String(text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  },

  // Only the previous and the new item change.
  focus: function (index) {
    var items = document.querySelectorAll("#" + profilesScreen.id + " .profiles li");
    if (!items.length) {
      return;
    }
    if (items[profilesScreen.focused]) {
      items[profilesScreen.focused].classList.remove("focus");
    }
    profilesScreen.focused = Math.max(0, Math.min(items.length - 1, index));
    items[profilesScreen.focused].classList.add("focus");
  },

  keyDown: function (event) {
    switch (event.keyCode) {
      case tvKey.IS_KEY_BACK(event.keyCode):
        exit.init();
        break;
      case tvKey.KEY_LEFT:
        profilesScreen.focus(profilesScreen.focused - 1);
        break;
      case tvKey.KEY_RIGHT:
        profilesScreen.focus(profilesScreen.focused + 1);
        break;
      case tvKey.KEY_ENTER:
      case tvKey.KEY_PANEL_ENTER:
        profilesScreen.select();
        break;
    }
  },

  select: function () {
    var profile = (session.storage.profiles || [])[profilesScreen.focused];
    if (!profile || profilesScreen.busy) {
      return;
    }
    profilesScreen.busy = true;
    profilesScreen.error(null);
    loading.start();
    profilesScreen.enter(profile.profile_id, function () {
      profilesScreen.busy = false;
      loading.end();
      profilesScreen.error("profiles.error");
    });
  },

  // Switches to a profile and opens Home; onError if the switch fails.
  enter: function (profileId, onError) {
    session.switch_profile(
      {
        success: function () {
          profilesScreen.destroy();
          menu.init();
          home.restart();
        },
        error: function (error) {
          console.log("switch profile", error);
          onError();
        },
      },
      profileId
    );
  },

  error: function (key) {
    var element = document.getElementById("profiles-error");
    if (element) {
      element.textContent = key ? translate.go(key) : "";
    }
  },
};
