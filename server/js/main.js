window.main = {
  urls: {
    src: "server/img",
  },
  events: {},
  mac: null,
  token: null,
  state: null,
  timer: null,

  /* on init app */
  init: function () {
    loading.init();
    session.init();
    translate.init();
    main.events.login();
    main.preventClickMessage();
    mapper.imageFallback();

    // TODO: temporal config for LG
    tvKey.IS_KEY_BACK = function (keyCode) {
      return [10009, 27, 461].includes(keyCode) ? keyCode : -1;
    };
  },

  preventClickMessage: function () {
    var close = document.createElement("div");
    close.className = "no-cursor";
    close.innerHTML = `
    <div id="no-cursor-alert">
      <i class="fa-solid fa-computer-mouse"></i>
      <span></span>
    </div>`;

    close.addEventListener("click", function () {
      clearTimeout(main.timer);
      $("#no-cursor-alert").css("opacity", 1);
      $("#no-cursor-alert span").text(translate.go("generic.alert.cursor"));
      main.timer = setTimeout(() => {
        $("#no-cursor-alert").css("opacity", 0);
      }, 2000);
    });

    document.body.appendChild(close);
  },

  events: {
    logout: function () {
      if (document.getElementById(menu.id) != null) menu.destroy();

      // Screen ids do not always match their object names
      // ("profiles-screen" is profilesScreen), so look them up by id.
      var screens = [home, mylist, search, historyScreen, browse, settings, profilesScreen];
      var current = screens.filter(function (screen) {
        return screen.id === main.state;
      })[0];
      if (current && document.getElementById(current.id)) {
        current.destroy();
      }
      session.clear();
      screenCache.clear();
      login.init();
    },

    login: function () {
      session.valid({
        success: function () {
          session.load_account({
            success: function () {
              main.events.profiles();
            },
            error: function (error) {
              // Without account data the app cannot continue: sign in again.
              console.log("load_account", error);
              loading.destroy();
              login.init();
            },
          });
        },
        error: function (error) {
          console.log(error);
          loading.destroy();
          login.init();
        },
      });
    },

    profiles: function () {
      var profiles = session.storage.profiles || [];
      if (profiles.length === 1) {
        // A single profile: enter directly, keeping the loading screen.
        profilesScreen.enter(profiles[0].profile_id, function () {
          loading.destroy();
          profilesScreen.init();
          profilesScreen.error("profiles.error");
        });
        return;
      }
      loading.destroy();
      profilesScreen.init();
    }
  },

  /* on exit app */
  destroy: function () {
    player.destroy();
  },

  log: function (text) {
    $("#console").html($("#console").html() + `${text}<br/>`);
    $("#console").scrollTop(3000000);
  },

  /* on key press */
  keyDown: function (event) {
    //('#console').html($('#console').html() + `code: ${event.keyCode}<br/>`);
    //$('#console').scrollTop(3000000);
    if (loading.active) {
      if (tvKey.IS_KEY_BACK(event.keyCode)) {
        loading.end();
      }
    } else {
      if (event.keyCode == tvKey.KEY_EXIT && main.state != exit.id) {
        exit.init();
      } else {
        switch (main.state) {
          case changelog.id:
            changelog.keyDown(event);
            break;
          case loading.id:
            loading.keyDown(event);
            break;
          case exit.id:
            exit.keyDown(event);
            break;
          case confirmDialog.id:
            confirmDialog.keyDown(event);
            break;
          case simulcast.id:
            simulcast.keyDown(event);
            break;
          case login.id:
            login.keyDown(event);
            break;
          case keyboard.id:
            keyboard.keyDown(event);
            break;
          case menu.id:
            menu.keyDown(event);
            break;
          case mylist.id:
            mylist.keyDown(event);
            break;
          case search.id:
            search.keyDown(event);
            break;
          case historyScreen.id:
            historyScreen.keyDown(event);
            break;
          case profilesScreen.id:
            profilesScreen.keyDown(event);
            break;
          case browse.id:
            browse.keyDown(event);
            break;
          case home.id:
            home.keyDown(event);
            break;
          case home_details.id:
            home_details.keyDown(event);
            break;
          case home_episodes.id:
            home_episodes.keyDown(event);
            break;
          case video.id:
            video.keyDown(event);
            break;
          case settings.id:
            settings.keyDown(event);
            break;
          default:
            console.log(
              "keyboard action screen not defined.",
              main.state,
              event
            );
            break;
        }
      }
    }
  },
};
