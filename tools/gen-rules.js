// Builds database.rules.json: run  node tools/gen-rules.js  after editing. Shared expressions are named once here.
const fs = require('fs');
const OUT = require('path').resolve(__dirname, '..', 'database.rules.json');

const ADMIN = "auth != null && root.child('admins').child(auth.uid).val() === true";
const ACCOUNT = "auth != null && auth.token.firebase.sign_in_provider !== 'anonymous'";
const NOT_BANNED = "!root.child('bans').child(auth.uid).exists()";
const COUNTER = "newData.isNumber() && newData.val() === (data.exists() ? data.val() : 0) + 1";
const ID = "/^[A-Za-z0-9_-]{1,40}$/";
// Watch codes: 8 characters from the room alphabet (no I, L, O, 0, 1). Room codes are 6.
const WC = "/^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{8}$/";
const ROOM_CODE = "/^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{6}$/";
// The room a watch code belongs to, looked up without revealing it to readers.
const ROOM_OF = (wc) => "root.child('rooms').child(root.child('watchRooms').child(" + wc + ").val())";
const HOST_OF = (wc) => ROOM_OF(wc) + ".child('meta').child('hostUid').val() === auth.uid";
// Broadcast field checks (what js/net/broadcast.js writes; nothing else is accepted).
const STR = (max) => ({ ".validate": "newData.isString() && newData.val().length <= " + max });
const NUM = { ".validate": "newData.isNumber()" };
const BOOL = { ".validate": "newData.isBoolean()" };
const NONE = { ".validate": false };
// Season 1 (smaller points, no award above 10): new rows say v: 2, and scores are capped at 1,000.
const V2 = "newData.child('v').val() === 2";
// Challenges: any game (points up to the leaderboard cap); quiz challenges also send how many were right.
const RESULT = "newData.hasChildren(['name', 'score', 't', 'v']) && " + V2 + " && newData.child('name').isString() && newData.child('name').val().length <= 40 && newData.child('score').isNumber() && newData.child('score').val() >= 0 && newData.child('score').val() <= 1000 && (!newData.child('correct').exists() || (newData.child('correct').isNumber() && newData.child('correct').val() >= 0 && newData.child('correct').val() <= 1000)) && (!newData.child('game').exists() || (newData.child('game').isString() && newData.child('game').val().length <= 40)) && (!newData.child('avatar').exists() || (newData.child('avatar').isString() && newData.child('avatar').val().length <= 60))";

// A score on a leaderboard (js/leaderboards.js). Scores are capped; points differ a lot between games.
const SCORE = "newData.child('name').isString() && newData.child('name').val().length <= 40 && newData.child('score').isNumber() && newData.child('score').val() >= 0 && newData.child('score').val() <= 1000 && newData.child('t').isNumber() && newData.child('t').val() <= now + 60000 && (!newData.child('avatar').exists() || (newData.child('avatar').isString() && newData.child('avatar').val().length <= 60))";
// The daily challenge: one game a day (dailyMeta/<day>/game), one result per player.
const DAILY_RESULT = "newData.hasChildren(['name', 'score', 't', 'game', 'v']) && " + V2 + " && " + SCORE + " && newData.child('game').val() === root.child('dailyMeta').child($day).child('game').val() && newData.child('game').val() !== 'wordShift' && (!newData.child('correct').exists() || (newData.child('correct').isNumber() && newData.child('correct').val() >= 0 && newData.child('correct').val() <= 1000)) && (!newData.child('ms').exists() || newData.child('ms').isNumber())";
// A player's best on a game board: only a higher score replaces it.
const BEST = {
  ".write": ACCOUNT + " && auth.uid === $uid && " + NOT_BANNED,
  ".validate": "newData.hasChildren(['name', 'score', 't']) && " + SCORE + " && (!data.exists() || newData.child('score').val() > data.child('score').val())",
  name: { ".validate": true }, score: { ".validate": true }, t: { ".validate": true }, avatar: { ".validate": true },
  "$other": { ".validate": false }
};
// Season 1 boards: the same, and the row says v: 2.
const BEST_V2 = Object.assign({}, BEST, {
  ".validate": "newData.hasChildren(['name', 'score', 't', 'v']) && " + V2 + " && " + SCORE + " && (!data.exists() || newData.child('score').val() > data.child('score').val())",
  v: { ".validate": true }
});
// The All games board (lbTotals): a player's bests in every game added up, so the cap is higher.
// Like a best, it only goes up.
const TOTAL = Object.assign({}, BEST_V2, {
  ".validate": "newData.hasChildren(['name', 'score', 't', 'v']) && " + V2 + " && " + SCORE.replace("newData.child('score').val() <= 1000", "newData.child('score').val() <= 100000") + " && (!data.exists() || newData.child('score').val() > data.child('score').val())"
});

const counterNode = (nameCheck) => ({
  ".write": "auth != null",
  ".validate": COUNTER + (nameCheck ? ' && ' + nameCheck : '')
});

const rules = {
  rules: {
    admins: {
      "$uid": { ".read": "auth != null && auth.uid === $uid" }
    },
    bans: {
      ".read": ADMIN,
      "$uid": {
        ".read": "auth != null && auth.uid === $uid",
        ".write": ADMIN,
        ".validate": "newData.hasChildren(['t']) && newData.child('t').isNumber()"
      }
    },
    config: {
      ".read": true,
      ".write": ADMIN,
      games: {
        "$id": {
          ".validate": "$id.matches(" + ID + ")",
          enabled: { ".validate": "newData.isBoolean()" },
          guest: { ".validate": "newData.isBoolean()" },
          tier: { ".validate": "newData.isString() && newData.val().matches(/^(free|limited|premium)$/)" },
          freePlays: { ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 100" },
          badge: { ".validate": "newData.isString() && newData.val().matches(/^(new|hot)$/)" },
          // false takes the game off the daily challenge and leaderboards.
          ranked: { ".validate": "newData.isBoolean()" },
          // The daily challenge may pick this game (FF.GameConfig DAILY_DEFAULT until set).
          daily: { ".validate": "newData.isBoolean()" },
          "$other": { ".validate": false }
        }
      },
      site: {
        maintenance: { ".validate": "newData.isBoolean()" },
        payments: { ".validate": "newData.isBoolean()" },
        announcement: { ".validate": "newData.isString() && newData.val().length <= 200" },
        guest: {
          "$feature": { ".validate": "newData.isBoolean() && $feature.matches(/^(online|daily|challenge|gameNight)$/)" }
        },
        // Online features switched on or off for everyone (FF.GameConfig.FEATURES).
        features: {
          "$feature": { ".validate": "newData.isBoolean() && $feature.matches(/^(rooms|liveMatch|celebrations|watch|daily|challenge|leaderboard)$/)" }
        },
        // Viewer limits for watching (phase 3): per room and across the site.
        watch: {
          room: { ".validate": "newData.isNumber() && newData.val() >= 1 && newData.val() <= 1000" },
          site: { ".validate": "newData.isNumber() && newData.val() >= 1 && newData.val() <= 100000" },
          "$other": { ".validate": false }
        },
        // Leaderboards: who gets the celebration (top N) and games shown first.
        leaderboard: {
          celebrateTop: { ".validate": "newData.isNumber() && newData.val() >= 3 && newData.val() <= 100" },
          pinned: { "$i": { ".validate": "$i.matches(/^[0-9]$/) && newData.isString() && newData.val().matches(" + ID + ")" } },
          placeholders: { ".validate": "newData.isBoolean()" },   // false: no placeholder scores (js/lbFill.js)
          "$other": { ".validate": false }
        },
        "$other": { ".validate": false }
      }
    },
    stats: {
      ".read": ADMIN,
      players: {
        ".read": true,
        ".write": ACCOUNT,
        ".validate": COUNTER
      },
      // Numbers guests (Guest001, ...). Read so a device can learn its number.
      guestSeq: {
        ".read": "auth != null",
        ".write": "auth != null",
        ".validate": COUNTER
      },
      totals: {
        "$counter": counterNode("$counter.matches(/^(plays|onlinePlays|guestPlays|signups|installs|rooms|watchers)$/)")
      },
      days: {
        ".indexOn": [],
        "$day": {
          ".validate": "$day.matches(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/)",
          games: { "$game": counterNode("$game.matches(" + ID + ")") },
          onlineGames: { "$game": counterNode("$game.matches(" + ID + ")") },
          active: {
            "$uid": {
              ".write": "auth != null && auth.uid === $uid",
              ".validate": "newData.isString() && newData.val().matches(/^(u|g)$/)"
            }
          },
          // One random id per device per day (js/visit.js); no sign-in needed, add once only.
          visitors: {
            "$vid": {
              ".write": "!data.exists()",
              ".validate": "$vid.matches(/^[a-f0-9]{24}$/) && newData.isString() && newData.val().matches(/^(l|a|p)$/)"
            }
          },
          "$counter": counterNode("$counter.matches(/^(plays|onlinePlays|guestPlays|signups|installs|rooms|watchers)$/)")
        }
      }
    },
    userIndex: {
      ".read": ADMIN,
      ".indexOn": ["lastSeen", "createdAt", "username", "plays"],
      "$uid": {
        ".read": "auth != null && auth.uid === $uid",
        // The owner keeps it current; admins fill in accounts from before the list existed.
        ".write": "(" + ACCOUNT + " && auth.uid === $uid) || (" + ADMIN + ")",
        ".validate": "newData.hasChildren(['displayName', 'lastSeen'])",
        username: { ".validate": "newData.isString() && newData.val().length <= 20" },
        displayName: { ".validate": "newData.isString() && newData.val().length <= 40" },
        avatar: { ".validate": "newData.isString() && newData.val().length <= 60" },
        createdAt: { ".validate": "newData.isNumber()" },
        lastSeen: { ".validate": "newData.isNumber() && newData.val() <= now + 60000" },
        plays: { ".validate": "newData.isNumber() && newData.val() >= 0" },
        installed: { ".validate": "newData.isBoolean()" },
        provider: { ".validate": "newData.isString() && newData.val().length <= 20" },
        "$other": { ".validate": false }
      }
    },
    guestIndex: {
      ".read": ADMIN,
      ".indexOn": ["lastSeen", "firstSeen", "plays"],
      "$uid": {
        ".read": "auth != null && auth.uid === $uid",
        ".write": "auth != null && auth.uid === $uid",
        ".validate": "newData.hasChildren(['name', 'lastSeen'])",
        name: { ".validate": "newData.isString() && newData.val().length <= 40" },
        number: { ".validate": "newData.isNumber() && newData.val() >= 1" },
        avatar: { ".validate": "newData.isString() && newData.val().length <= 60" },
        firstSeen: { ".validate": "newData.isNumber()" },
        lastSeen: { ".validate": "newData.isNumber() && newData.val() <= now + 60000" },
        plays: { ".validate": "newData.isNumber() && newData.val() >= 0" },
        installed: { ".validate": "newData.isBoolean()" },
        "$other": { ".validate": false }
      }
    },
    daily: {
      "$day": {
        ".read": ACCOUNT,
        ".indexOn": ["score"],
        ".validate": "$day.matches(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/)",
        "$uid": {
          ".write": ACCOUNT + " && auth.uid === $uid && " + NOT_BANNED + " && !data.exists()",
          ".validate": DAILY_RESULT
        }
      }
    },
    // The daily challenge's game for each day. The server picks it ahead (api/cron.php); if it
    // has not, the first player saves one, once. Admins can change it.
    dailyMeta: {
      ".read": true,
      "$day": {
        ".write": "(" + ACCOUNT + " && !data.exists()) || (" + ADMIN + ")",
        ".validate": "$day.matches(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/) && newData.hasChildren(['game'])",
        game: { ".validate": "newData.isString() && newData.val().matches(" + ID + ") && root.child('config').child('games').child(newData.val()).child('enabled').val() !== false" },
        by: { ".validate": "newData.isString() && newData.val().matches(/^(server|device|admin)$/)" },
        t: { ".validate": "newData.isNumber()" },
        "$other": { ".validate": false }
      }
    },
    // Per-game boards: each player's best this week, this month and all time. featured is written by the server.
    leaderboards: {
      featured: { ".read": true },
      "$game": {
        ".validate": "$game.matches(" + ID + ") && $game !== 'wordShift'",  // WordShift: server-written (api/lib/WordShift.php)
        // Season 1: the boards since the smaller points.
        s1: {
          week: {
            "$week": {
              ".read": ACCOUNT,
              ".indexOn": ["score"],
              ".validate": "$week.matches(/^[0-9]{4}-W[0-9]{2}$/)",
              "$uid": BEST_V2
            }
          },
          month: {
            "$month": {
              ".read": ACCOUNT,
              ".indexOn": ["score"],
              ".validate": "$month.matches(/^[0-9]{4}-[0-9]{2}$/)",
              "$uid": BEST_V2
            }
          },
          all: {
            ".read": ACCOUNT,
            ".indexOn": ["score"],
            "$uid": BEST_V2
          },
          "$other": { ".validate": false }
        },
        // Before season 1 (the old points): read-only.
        week: {
          "$week": {
            ".read": ACCOUNT,
            ".indexOn": ["score"]
          }
        },
        all: {
          ".read": ACCOUNT,
          ".indexOn": ["score"]
        },
        "$other": { ".validate": false }
      }
    },
    // All games: each player's bests this week, this month and all time, added up (js/leaderboards.js).
    lbTotals: {
      s1: {
        week: {
          "$week": {
            ".read": ACCOUNT,
            ".indexOn": ["score"],
            ".validate": "$week.matches(/^[0-9]{4}-W[0-9]{2}$/)",
            "$uid": TOTAL
          }
        },
        month: {
          "$month": {
            ".read": ACCOUNT,
            ".indexOn": ["score"],
            ".validate": "$month.matches(/^[0-9]{4}-[0-9]{2}$/)",
            "$uid": TOTAL
          }
        },
        all: {
          ".read": ACCOUNT,
          ".indexOn": ["score"],
          "$uid": TOTAL
        },
        "$other": { ".validate": false }
      },
      "$other": { ".validate": false }
    },
    // WordShift's own daily puzzle board, written by the server only.
    wordshiftDaily: {
      "$day": {
        ".read": ACCOUNT,
        ".indexOn": ["score"]
      }
    },
    challenges: {
      "$id": {
        ".read": ACCOUNT,
        ".validate": "$id.matches(/^[a-z0-9]{6,24}$/)",
        "$uid": {
          ".write": ACCOUNT + " && auth.uid === $uid && " + NOT_BANNED + " && !data.exists()",
          ".validate": RESULT
        }
      }
    },
    // Plus and owned games. Only the server (api/, signed in as the service account) writes here.
    entitlements: {
      "$uid": {
        ".read": "auth != null && (auth.uid === $uid || root.child('admins').child(auth.uid).val() === true)"
      }
    },
    users: {
      "$uid": {
        ".read": "auth != null && (auth.uid === $uid || root.child('admins').child(auth.uid).val() === true)",
        ".write": ACCOUNT + " && auth.uid === $uid && " + NOT_BANNED,
        profile: {
          ".validate": "newData.hasChildren(['username', 'displayName']) && newData.child('displayName').isString() && newData.child('displayName').val().length <= 40"
        },
        data: {
          "$key": {
            ".validate": "newData.hasChildren(['v', 't']) && newData.child('v').isString() && newData.child('v').val().length < 200000 && newData.child('t').isNumber()"
          }
        }
      }
    },
    usernames: {
      ".read": ADMIN,
      "$name": {
        ".read": true,
        ".write": ACCOUNT + " && (!data.exists() || data.child('uid').val() === auth.uid) && (!newData.exists() || newData.child('uid').val() === auth.uid)",
        ".validate": "$name.matches(/^[a-z0-9_.]{3,20}$/) && newData.hasChildren(['uid']) && (!newData.hasChild('email') || newData.child('email').val() === auth.token.email)"
      }
    },
    rooms: {
      ".read": ADMIN,
      "$code": {
        ".read": "auth != null",
        meta: {
          // The room's owner may take the host role back when they return.
          ".write": "auth != null && " + NOT_BANNED + " && (!data.exists() || data.child('hostUid').val() === auth.uid || data.child('ownerUid').val() === auth.uid || root.child('rooms').child($code).child('players').child(data.child('hostUid').val()).child('online').val() !== true)",
          ".validate": "newData.hasChildren(['seed', 'status', 'appVersion'])",
          name: { ".validate": "newData.isString() && newData.val().length <= 30" },
          // Public rooms are listed on Watch live, unless an admin removed the room.
          public: { ".validate": "newData.isBoolean() && (newData.val() !== true || root.child('rooms').child($code).child('admin').child('delisted').val() !== true)" },
          watching: { ".validate": "newData.isBoolean()" },
          watchCode: { ".validate": "newData.isString() && newData.val().matches(" + WC + ")" }
        },
        // Set by admins only: the room was taken off Watch live.
        admin: {
          ".write": ADMIN,
          delisted: { ".validate": "newData.isBoolean()" },
          "$other": { ".validate": false }
        },
        players: {
          "$uid": {
            ".write": "auth != null && $uid === auth.uid && " + NOT_BANNED,
            ".validate": "newData.hasChildren(['name'])"
          }
        },
        rounds: {
          ".write": "auth != null && !newData.exists() && root.child('rooms').child($code).child('meta').child('hostUid').val() === auth.uid",
          "$index": {
            startedAt: { ".write": "auth != null && !data.exists()" },
            winner: { ".write": "auth != null && !data.exists()", ".validate": "newData.isString()" },
            // Game clock: whether time ran out by the end of this round (written once).
            last: { ".write": "auth != null && !data.exists()", ".validate": "newData.isBoolean()" },
            answers: {
              "$uid": {
                ".write": "auth != null && $uid === auth.uid && !data.exists()",
                ".validate": "newData.hasChildren(['correct'])"
              }
            },
            // Progress while a round runs (Number Rush): { c: found, m: mistakes, x: out, f: finished }.
            live: {
              "$uid": {
                ".write": "auth != null && $uid === auth.uid",
                ".validate": "newData.hasChildren(['c']) && newData.child('c').isNumber()"
              }
            }
          }
        },
        voice: {
          "$uid": { ".write": "auth != null && $uid === auth.uid" }
        },
        signals: {
          "$to": {
            ".write": "auth != null && $to === auth.uid && !newData.exists()",
            "$from": {
              ".write": "auth != null && $from === auth.uid",
              "$id": {
                ".write": "auth != null && ($from === auth.uid || ($to === auth.uid && !newData.exists()))"
              }
            }
          }
        }
      }
    },
    /* ---------- Watching (phase 3) ----------
       A watch code points at a room; only admins can read which. The room's host
       maps a code (when creating and when deleting it) and publishes the broadcast. */
    watchRooms: {
      ".read": ADMIN,
      "$wc": {
        ".write": "auth != null && $wc.matches(" + WC + ") && (data.exists() ? root.child('rooms').child(data.val()).child('meta').child('hostUid').val() === auth.uid : root.child('rooms').child(newData.val()).child('meta').child('hostUid').val() === auth.uid)",
        ".validate": "newData.isString() && newData.val().matches(" + ROOM_CODE + ")"
      }
    },
    // What viewers see. Read one at a time (no read on the list, so private rooms cannot be found).
    broadcasts: {
      // /api/live asks only for broadcasts written in the last 45 seconds.
      ".indexOn": ["updatedAt"],
      "$wc": {
        ".read": "auth != null",
        ".write": "auth != null && " + HOST_OF('$wc'),
        ".validate": "newData.hasChildren(['v', 'status', 'updatedAt']) && newData.child('updatedAt').isNumber() && newData.child('updatedAt').val() <= now + 60000 && (newData.child('public').val() !== true || " + ROOM_OF('$wc') + ".child('admin').child('delisted').val() !== true)",
        v: NUM,
        name: STR(40),
        // Admins can take a room off Watch live straight away.
        public: { ".write": ADMIN + " && newData.val() === false", ".validate": "newData.isBoolean()" },
        status: { ".validate": "newData.isString() && newData.val().matches(/^(lobby|playing|ended)$/)" },
        mode: { ".validate": "newData.isString() && newData.val().matches(/^(players|teams)$/)" },
        startAt: NUM,
        updatedAt: NUM,
        game: { id: STR(40), name: STR(60), category: STR(20), "$other": NONE },
        round: {
          n: NUM, total: NUM, opensAt: NUM, timerMs: NUM, answer: NUM,
          screen: {
            kind: { ".validate": "newData.isString() && newData.val().matches(/^(choice|card)$/)" },
            text: STR(200),
            options: { "$i": STR(80) },
            image: { flag: STR(12), src: STR(200), emoji: STR(16), svg: STR(30000), "$other": NONE },
            "$other": NONE
          },
          "$other": NONE
        },
        players: {
          "$uid": {
            name: STR(40), avatar: STR(60), color: STR(20), score: NUM,
            answered: BOOL, correct: BOOL, talking: BOOL, online: BOOL, teamId: STR(20),
            "$other": NONE
          }
        },
        results: { "$i": { id: STR(64), name: STR(40), avatar: STR(60), score: NUM, "$other": NONE } },
        "$other": NONE
      }
    },
    // One entry per viewer (removed when they leave); the count is the number of entries.
    watchers: {
      "$wc": {
        ".read": "auth != null",
        "$uid": {
          ".write": "auth != null && $uid === auth.uid",
          // The time this viewer last checked in, for a watch code that exists.
          ".validate": "newData.isNumber() && newData.val() <= now + 60000 && $wc.matches(" + WC + ") && root.child('watchRooms').child($wc).exists()"
        }
      }
    }
  }
};

// .indexOn with an empty list is not allowed; drop it.
delete rules.rules.stats.days['.indexOn'];
if (require.main === module) {
  fs.writeFileSync(OUT, JSON.stringify(rules, null, 2) + '\n');
  console.log('wrote', OUT);
}
module.exports = rules;
