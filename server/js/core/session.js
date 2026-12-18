window.session = {
  languages: {
    audios: {},
    subtitles: {},
  },
  storage: {
    version: NaN,
    language: NaN,
    quality: "auto",
    account: {
      username: NaN,
      avatar: "0001-cr-white-orange.png",
      premium: false,
      language: NaN,
      audio: NaN,
    },
    profiles: [],
    cookies: {
      bucket: NaN,
      policy: NaN,
      signature: NaN,
      key_pair_id: NaN,
      expires: NaN,
    },
    profile_id: NaN,
    id: NaN,
    country: NaN,
    token_type: NaN,
    access_token: NaN,
    expires_in: NaN,
    refresh_token: NaN,
  },

  init: function () {
    service.languages({
      data: { type: "audio" },
      success: function (response) {
        session.languages.audios = response;
        session.languages.audios["ja-JP"] = "Japanese";
      },
      error: function (error) {
        console.log(error);
      },
    });

    service.languages({
      data: { type: "subtitle" },
      success: function (response) {
        session.languages.subtitles = response;
        session.languages.subtitles["Disabled"] = "Disabled";
      },
      error: function (error) {
        console.log(error);
      },
    });

    var storage = localStorage.getItem("session");
    if (storage) {
      try {
        storage = JSON.parse(storage);
        session.storage = storage || session.storage;
      } catch (error) {
        console.log("error parse session.");
      }
    }

    // Versions before 1.3 stored the password; it was never needed.
    if (session.storage.account && "password" in session.storage.account) {
      delete session.storage.account.password;
    }

    session.update();
  },

  start: function (username, password, callback) {
    auth.passwordLogin(username, password, {
      success: function (token) {
        callback.success(session.saveToken(token, username));
      },
      error: function (error) {
        callback.error(error);
      },
    });
  },

  // Stores a token from any sign-in (password or device activation).
  saveToken: function (token, username) {
    session.storage.expires_in = Date.now() + (Number(token.expires_in) || 0) * 1000;
    session.storage.id = token.account_id;
    session.storage.country = token.country;
    session.storage.token_type = token.token_type;
    session.storage.access_token = token.access_token;
    session.storage.refresh_token = token.refresh_token;
    if (username) {
      session.storage.account.username = username;
    }
    return session.update();
  },

  refreshing: null, // callbacks waiting for the renewal in progress

  // Renews the access token when it has expired (it lasts 5 minutes).
  // Only one renewal runs at a time: the home asks for all its rows at once,
  // and Crunchyroll replaces the refresh token on every renewal, so parallel
  // renewals with the same token fail. Calls that arrive meanwhile wait for
  // the same result. A failed renewal keeps the stored tokens.
  refresh: function (callback) {
    if (!session.isExpired()) {
      callback.success(session.storage);
      return;
    }
    if (session.refreshing) {
      session.refreshing.push(callback);
      return;
    }
    session.refreshing = [callback];
    service.refresh({
      data: {
        refresh_token: session.storage.refresh_token,
      },
      success: function (response) {
        session.storage.expires_in = new Date().setSeconds(
          new Date().getSeconds() + response.expires_in
        );
        session.storage.id = response.account_id;
        session.storage.country = response.country;
        session.storage.token_type = response.token_type;
        session.storage.access_token = response.access_token;
        session.storage.refresh_token =
          response.refresh_token || session.storage.refresh_token;
        session.update();
        session.refreshed("success", session.storage);
      },
      error: function (error) {
        console.log("session refresh", error);
        session.refreshed("error", error);
      },
    });
  },

  // Answers every call waiting for the renewal. One failing callback does
  // not leave the others waiting.
  refreshed: function (result, value) {
    var callbacks = session.refreshing || [];
    session.refreshing = null;
    callbacks.forEach(function (callback) {
      try {
        if (callback[result]) {
          callback[result](value);
        }
      } catch (error) {
        console.log("session refresh callback", error);
      }
    });
  },

  cookies: function (callback) {
    if (session.isExpired(true)) {
      service.cookies({
        success: function (response) {
          session.storage.cookies.bucket = response.cms.bucket;
          session.storage.account.premium =
            session.storage.cookies.bucket.includes("crunchyroll");
          session.storage.cookies.policy = response.cms.policy;
          session.storage.cookies.signature = response.cms.signature;
          session.storage.cookies.key_pair_id = response.cms.key_pair_id;
          session.storage.cookies.expires = new Date(
            response.cms.expires
          ).getTime();

          callback.success(session.update());
        },
        error: function (error) {
          callback.error(error);
        },
      });
    } else {
      callback.success(session.storage);
    }
  },

  load_account: function (callback) {
    service.profile({
      success: function (response) {
        session.storage.account.audio =
          response.preferred_content_audio_language;
        session.storage.account.language =
          response.preferred_content_subtitle_language;
        session.storage.account.avatar = response.avatar;
        session.storage.account.mature = response.maturity_rating;
        session.storage.account.username = response.username;
        session.update();
        // load additional profiles
        session.load_profiles(callback);
      },
      error: callback.error,
    });

    session.cookies({
      success: function (response) {},
      error: function (error) {},
    });
  },

  load_profiles: function (callback) {
    try {
      service.profiles({
        success: function (response) {
          session.storage.profiles = response.profiles;
          session.update();
          callback && callback.success();
        }
      });

      session.cookies({
        success: function (response) {},
        error: function (error) {},
      });
    } catch (e) {
      console.error("load_profiles", e);
    }
  },

  switch_profile: function (callback, profile_id) {
    return service.switchProfile(
      {
        success: (json) => {
          screenCache.clear(); // another profile, other lists and history
          session.storage.expires_in = new Date().setSeconds(
            new Date().getSeconds() + json.expires_in
          );
          session.storage.id = json.account_id;
          session.storage.profile_id = json.profile_id;
          session.storage.country = json.country;
          session.storage.token_type = json.token_type;
          session.storage.access_token = json.access_token;
          session.storage.refresh_token = json.refresh_token;
          session.update();

          // refresh profiles to set correct is_selected status
          service.profiles({
            success: (response) => {
              session.storage.profiles = response.profiles;

              session.storage.profiles.forEach((profile) => {
                if (profile.is_selected) {
                  session.storage.account.audio =
                    profile.preferred_content_audio_language;
                  session.storage.account.language =
                    profile.preferred_content_subtitle_language;
                  session.storage.account.avatar = profile.avatar;
                }
              });

              session.update();

              return callback.success(json);
            },
            error: function (error) {
              // The switch itself worked; only the list refresh failed.
              console.log("profiles refresh", error);
              callback.success(json);
            },
          });
        },
        error: callback.error,
      },
      profile_id
    );
  },

  // return session token, if expires refresh, if doesn't exist returns undefined
  valid: function (callback) {
    if (session.storage && session.storage.access_token) {
      return session.refresh(callback);
    }
    return callback.error();
  },

  isExpired: function (coockie_type) {
    var expire_date = coockie_type
      ? session.storage.cookies.expires
      : session.storage.expires_in;
    return !(expire_date && expire_date >= new Date().getTime());
  },

  // The audio a series was last played in (chosen for an episode or changed
  // in the player), so its episodes keep it. With an audio it is saved; the
  // last 100 series are kept.
  seriesAudio: function (seriesId, audio) {
    var list = session.storage.seriesAudio || [];
    if (!seriesId) {
      return null;
    }
    if (audio === undefined) {
      for (var i = 0; i < list.length; i++) {
        if (list[i][0] === seriesId) {
          return list[i][1];
        }
      }
      return null;
    }
    list = list.filter(function (entry) {
      return entry[0] !== seriesId;
    });
    list.unshift([seriesId, audio]);
    session.storage.seriesAudio = list.slice(0, 100);
    session.update();
    return audio;
  },

  update: function () {
    localStorage.setItem("session", JSON.stringify(session.storage));
    return session.storage;
  },

  get_active_profile_name: function () {
    var profiles = session.storage.profiles;

    for (var i = 0; i < profiles.length; i++) {
      var is_selected = profiles[i].is_selected;
      var profile_name = profiles[i].profile_name;
      var username = profiles[i].username;

      if (is_selected) {
        return profile_name ? profile_name : username;
      }
    }

    return session.storage.account.username;
  },

  clear: function () {
    session.storage = {
      language: "en-US",
      quality: "auto",
      account: {
        username: NaN,
        mature: NaN,
        avatar: "0001-cr-white-orange.png",
        premium: false,
        language: "en-US",
        audio: "",
      },
      profiles: [],
      cookies: {
        bucket: NaN,
        policy: NaN,
        signature: NaN,
        key_pair_id: NaN,
        expires: NaN,
      },
      profile_id: NaN,
      id: NaN,
      country: NaN,
      token_type: NaN,
      access_token: NaN,
      expires_in: NaN,
      refresh_token: NaN,
    };
    session.update();
  },
};
