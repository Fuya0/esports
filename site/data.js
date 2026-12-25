(() => {
  // Public profile snapshots. The check date is distinct from a match date.
  const snapshot = "2026-12-25";
  const cs = {name:"CS2Settings", url:id => "https://cs2settings.com/players/" + id};
  const net = {name:"ProSettings.net", url:id => "https://prosettings.net/players/" + id + "/"};
  const gg = {name:"ProSettings.gg", url:id => "https://www.prosettings.gg/players/" + id + "/"};

  function profile(game, data, settings, equipment = settings) {
    return {
      game, snapshot,
      source: settings.url(data.id), sourceName: settings.name,
      gearSource: equipment.url(data.id), gearSourceName: equipment.name, gearDate: snapshot,
      binds: [], crosshair: "", color: null,
      edpi: game === "lol" ? null : Math.round(data.dpi * data.sens),
      ...data
    };
  }

  const cs2 = data => profile("cs2", data, cs);
  const valorant = data => profile("valorant", data, net);
  function league(data, settings = gg, equipment = settings) {
    return profile("lol", {country:"韩国", ...data}, settings, equipment);
  }

  const leagueBinds = [
    ["技能一", "Q"], ["技能二", "W"], ["技能三", "E"], ["终极技能", "R"],
    ["召唤师技能一", "D"], ["召唤师技能二", "F"], ["饰品", "4"],
    ["装备栏一", "1"], ["装备栏二", "2"], ["装备栏三", "3"],
    ["装备栏四", "5"], ["装备栏五", "6"], ["装备栏六", "7"]
  ];
  const showmakerBinds = [
    ["快速施法一", "Q"], ["快速施法二", "W"], ["快速施法三", "E"], ["终极技能", "R"],
    ["召唤师技能一", "D"], ["召唤师技能二", "F"], ["饰品", "4"],
    ["普通施法", "Shift + 技能键"], ["对自己施法", "Alt + 技能键"], ["升级技能", "Ctrl + 技能键"],
    ["攻击移动", "A"], ["快捷攻击移动", "Shift + 鼠标右键"], ["仅以英雄为目标", "X"], ["镜头回到自己", "空格"]
  ];
  const rekklesBinds = [
    ...leagueBinds.slice(0, 6), ["饰品", ";"],
    ["装备栏一", "1"], ["装备栏二", "2"], ["装备栏三", "3"],
    ["装备栏四", "4"], ["装备栏五", "5"], ["装备栏六", "6"],
    ["普通施法", "Alt + 技能键"], ["对自己施法", "Shift + 技能键"], ["升级技能", "Ctrl + 技能键"],
    ["攻击移动", "A"], ["仅以英雄为目标", "鼠标侧键 5"], ["镜头回到自己", "空格"]
  ];

  window.PLAYERS = [
    cs2({
      id: "s1mple", name: "s1mple", team: "BC.Game", role: "狙击手", country: "乌克兰",
      dpi: 400, sens: 3.09, hz: 1000, zoom: 1,
      crosshair: "CStd7kL4NHNKO3VZkL8XbqadmXZpquWuDZFP62PuXb8pqj", color: "#00ffff",
      reticle: {length: 2, thickness: 2, gap: 1, dot: false, outline: false},
      gear: {mouse: "Logitech G Pro X2 SUPERSTRIKE", monitor: "ZOWIE XL2586X+", keyboard: "Logitech G715", headset: "Logitech G PRO X 2 LIGHTSPEED White", mousepad: "SteelSeries QcK Performance Speed"},
      video: {resolution: "1280×960", aspect: "4:3", displayMode: "全屏拉伸"},
      note: "2026-12-20 对阵 TYLOO 的比赛配置。"
    }),
    valorant({
      id: "tenz", name: "TenZ", team: "T1", role: "职业选手", country: "加拿大",
      dpi: 1600, sens: 0.275, hz: 2000, zoom: 1, ads: 1,
      crosshair: "0;s;1;P;c;5;o;0;0l;4;0o;0;0a;1;0f;0;1b;0;S;c;5;s;0.7;o;1", color: "#00ffff",
      reticle: {length: 4, thickness: 2, gap: 0, dot: false, outline: true, outlineOpacity: 0, outlineThickness: 1},
      binds: [["跳跃", "滚轮下"], ["互动", "E"], ["技能一", "C"], ["技能二", "鼠标侧键 4"], ["技能三", "鼠标侧键 5"], ["终极技能", "F"],
        ["装备爆能器", "5"], ["静步", "左 Shift"], ["下蹲", "左 Ctrl"], ["主武器", "1"], ["副武器", "2"], ["近战武器", "3"]],
      gear: {monitor: "SONY INZONE M10S II", mouse: "Pulsar TenZ Signature Edition 2.0", keyboard: "Wooting 80HE TenZ Edition", headset: "SONY INZONE H9 II Black", mousepad: "Artisan Ninja FX Zero TenZ"},
      video: {resolution: "1920×1440", displayMode: "无边框全屏"},
      note: "青色十字，内线长度 4，偏移 0。"
    }),
    league({
      id: "faker", name: "Faker", team: "T1", role: "中单",
      dpi: 1600, sens: 65,
      binds: leagueBinds,
      gear: {monitor: "ASUS TUF VG279QM", mouse: "Razer DeathAdder V3 Pro Faker Edition", keyboard: "Razer Huntsman V3 Pro", headset: "Razer BlackShark V2 Pro Black", mousepad: "Razer Gigantus V2"},
      video: {resolution: "1920×1080"},
      note: "饰品键 4，装备栏跳过数字键 4。"
    }, gg, net),
    cs2({
      id: "donk", name: "donk", team: "Team Spirit", role: "步枪手", country: "俄罗斯",
      dpi: 800, sens: 1.25, hz: 1000, zoom: 1,
      crosshair: "CSGNEeqn4GjWExbuYBxJPx5DsYYqONGV7S3jWGvCB6zeGG", color: "#ffff00",
      reticle: {length: 2, thickness: 2, gap: 1, dot: false, outline: false},
      gear: {mouse: "ZOWIE x donk Mouse", monitor: "ZOWIE XL2586X+", keyboard: "Logitech G Pro X", headset: "HyperX Cloud II", mousepad: "SteelSeries QcK+"},
      video: {resolution: "1280×960", aspect: "4:3", displayMode: "全屏拉伸"},
      note: "2026-12-11 对阵 FURIA 的比赛配置。"
    }),
    cs2({
      id: "zywoo", name: "ZywOo", team: "Team Vitality", role: "狙击手", country: "法国",
      dpi: 400, sens: 2, hz: 1000, zoom: 1,
      crosshair: "CS2Rt4R9q329wNbsO5xJAcn9kNyNmtMAYwd9f3xsmsM8NN", color: "#daea7b",
      reticle: {length: 2, thickness: 2, gap: 2, dot: false, outline: false, opacity: 0.863},
      gear: {mouse: "Pulsar ZywOo The Chosen", monitor: "ZOWIE XL2566K", keyboard: "ASUS ROG Falchion Ace HFX ZywOo Edition", headset: "ASUS ROG Pelta", mousepad: "Pulsar ZywOo The Chosen Mousepad"},
      video: {resolution: "1280×960", aspect: "4:3", displayMode: "全屏拉伸"},
      note: "2026-12-11 对阵 1win 的比赛配置。"
    }),
    cs2({
      id: "niko", name: "NiKo", team: "Falcons", role: "步枪手", country: "波黑",
      dpi: 800, sens: 0.85, hz: 1000, zoom: 1,
      crosshair: "CSwXddhGqBrC2XxYXWX3zbDnCz8e3MnDOyhaN7XKRe3Wab", color: "#00ff91",
      reticle: {length: 2, thickness: 3, gap: 2, dot: false, outline: false},
      gear: {mouse: "Razer DeathAdder V4 Pro NiKo Edition", monitor: "ZOWIE XL2586X+", keyboard: "Razer Huntsman V3 Pro TKL 8KHz NiKo Edition", headset: "Razer BlackShark V3 Pro NiKo Edition", mousepad: "Razer Gigantus V2 Pro NiKo Edition"},
      video: {resolution: "1280×960", aspect: "4:3", displayMode: "全屏拉伸"},
      note: "2026-12-05 对阵 Aurora 的比赛配置。"
    }),
    cs2({
      id: "m0nesy", name: "m0NESY", team: "Falcons", role: "狙击手", country: "俄罗斯",
      dpi: 400, sens: 2.3, hz: 2000, zoom: 1,
      crosshair: "CSAEKdatyxyWi78fN5TjTKEMyJ3P59VHNqrVAW7yuKT4PF", color: "#00ffff",
      reticle: {length: 2, thickness: 1, gap: 1, dot: false, outline: false},
      gear: {mouse: "Logitech G Pro X2 SUPERSTRIKE", monitor: "ZOWIE XL2586X+", keyboard: "Logitech G Pro X TKL RAPID White", headset: "Logitech G Pro X Headset", mousepad: "SteelSeries QcK Heavy"},
      video: {resolution: "1280×960", aspect: "4:3", displayMode: "全屏拉伸"},
      note: "2026-12-05 对阵 Aurora 的比赛配置。"
    }),
    valorant({
      id: "aspas", name: "aspas", team: "FUT Esports", role: "职业选手", country: "巴西",
      dpi: 800, sens: 0.4, hz: 1000, zoom: 1, ads: 1,
      crosshair: "0;P;h;0;0l;4;0o;0;0a;1;0f;0;1b;0", color: "#ffffff",
      reticle: {length: 4, thickness: 2, gap: 0, dot: false, outline: false},
      binds: [["跳跃", "空格 / 滚轮下"], ["互动", "F"], ["技能一", "C"], ["技能二", "Q"], ["技能三", "E"], ["终极技能", "X"],
        ["装备爆能器", "4"], ["静步", "左 Shift"], ["下蹲", "左 Ctrl"], ["主武器", "1"], ["副武器", "2"], ["近战武器", "3"]],
      gear: {monitor: "ZOWIE XL2586X", mouse: "Logitech G Pro X Superlight 2 Black", keyboard: "ATK RS6 Ultra Aspas Edition", headset: "HyperX Cloud III Black", mousepad: "SteelSeries QcK Large Black"},
      video: {resolution: "1920×1080", aspect: "16:9", displayMode: "全屏"},
      note: "白色十字，内线偏移 0。"
    }),
    valorant({
      id: "zmjjkk", name: "ZmjjKK", team: "XLG Esports", role: "职业选手", country: "中国",
      dpi: 800, sens: 0.395, hz: 4000, zoom: 1.3, ads: 0.9,
      crosshair: "0;P;h;0;d;1;f;0;0l;2;0v;2;0g;1;0o;1;0f;0;1b;0", color: "#ffffff",
      reticle: {length: 2, thickness: 2, gap: 1, dot: true, outline: false, dotSize: 2, opacity: 0.8},
      binds: [["跳跃", "空格 / 滚轮下"], ["互动", "E"], ["技能一", "C"], ["技能二", "鼠标侧键 5"], ["技能三", "V"], ["终极技能", "X"],
        ["装备爆能器", "4"], ["静步", "左 Shift"], ["下蹲", "左 Ctrl"], ["主武器", "1"], ["副武器", "2"], ["近战武器", "3"]],
      gear: {monitor: "ZOWIE XL2566X+", mouse: "VAXEE NP-01S V3 Pink", keyboard: "Wooting 60HE+", headset: "HyperX Cloud III Wireless", mousepad: "Artisan Type-99 Gray"},
      video: {resolution: "1280×960", aspect: "4:3", displayMode: "全屏"},
      note: "白色十字带中心点，内线透明度 80%。"
    }),
    valorant({
      id: "zekken", name: "zekken", team: "NRG", role: "职业选手", country: "美国",
      dpi: 1600, sens: 0.175, hz: 1000, zoom: 0.8, ads: 1,
      crosshair: "0;s;1;P;c;1;t;2;o;1;d;1;0b;0;1b;0;S;b;1;c;8;s;0.823", color: "#00ff00",
      reticle: {length: 0, thickness: 0, gap: 0, dot: true, outline: true, dotSize: 2, outlineOpacity: 1, outlineThickness: 2},
      binds: [["跳跃", "空格"], ["互动", "F"], ["技能一", "C"], ["技能二", "Q"], ["技能三", "E"], ["终极技能", "X"],
        ["装备爆能器", "4"], ["静步", "左 Shift"], ["下蹲", "左 Ctrl"], ["主武器", "1"], ["副武器", "2"], ["近战武器", "3"]],
      gear: {monitor: "ZOWIE XL2586X+", mouse: "Logitech G Pro X2 SUPERSTRIKE Lunar Eclipse", keyboard: "MelGeek MADE68 Ultra V2", headset: "Razer BlackShark V3 Pro Black", mousepad: "Artisan Ninja FX Zero Soft Black"},
      video: {resolution: "1920×1080", aspect: "16:9", displayMode: "全屏"},
      note: "绿色中心点带黑色描边。"
    }),
    league({
      id: "showmaker", name: "ShowMaker", team: "Dplus KIA", role: "中单",
      dpi: 2500, sens: 60,
      binds: showmakerBinds,
      gear: {monitor: "ASUS TUF VG259QM", mouse: "Logitech G Pro X2 SUPERSTRIKE Lunar Eclipse", keyboard: "Logitech G715", headset: "Logitech G733 Black", mousepad: "Logitech G840"},
      video: {resolution: "1920×1080"},
      note: "Shift 普通施法，Alt 对自己施法。"
    }, gg, net),
    league({
      id: "doran", name: "Doran", team: "T1", role: "上单",
      dpi: 1600, sens: 50,
      binds: leagueBinds,
      gear: {mouse: "Logitech G PRO X Superlight 2 Wireless", mousepad: "Razer Pro Glide Soft", keyboard: "Corsair K68", headset: "SteelSeries Arctis Nova 7 Wireless"},
      video: {resolution: "1920×1080", displayMode: "无边框"},
      note: "D、F 召唤师技能，4 使用饰品。"
    }),
    cs2({
      id: "ropz", name: "ropz", team: "Team Vitality", role: "步枪手", country: "爱沙尼亚", avatar: false,
      dpi: 400, sens: 1.77, hz: 2000, zoom: 1,
      crosshair: "CSUxjvBKxbaTKG5sfdufqzDvzeAiaTuveQmT6XFOvWmvAc", color: "#00ff00",
      reticle: {length: 4, thickness: 1, gap: 2, dot: false, outline: false},
      gear: {mouse: "Razer DeathAdder V3 HyperSpeed", monitor: "ZOWIE XL2566K", keyboard: "ASUS ROG Falchion Ace 75 HE White", headset: "SteelSeries Arctis Nova Pro Wireless", mousepad: "VAXEE PA Black"},
      video: {resolution: "1920×1080", aspect: "16:9", displayMode: "全屏原生"},
      note: "2026-12-11 对阵 1win 的比赛配置。"
    }),
    valorant({
      id: "jinggg", name: "Jinggg", team: "All Gamers", role: "职业选手", country: "新加坡", avatar: false,
      dpi: 1600, sens: 0.175, hz: 2000, zoom: 1, ads: 1,
      crosshair: "0;s;1;P;c;5;o;1;f;0;m;1;0t;3;0l;0;0v;1;0g;1;0o;0;0a;1;0f;0;1t;1;1l;4;1g;1;1o;0;1a;1;1m;0;1f;0;S;c;5;o;1", color: "#00ffff",
      reticle: {length: 4, thickness: 1, gap: 0, dot: false, outline: true, outlineOpacity: 1, outlineThickness: 1},
      binds: [["跳跃", "空格 / 滚轮下"], ["互动", "F"], ["技能一", "C"], ["技能二", "Q"], ["技能三", "E"], ["终极技能", "X"],
        ["装备爆能器", "4"], ["静步", "左 Shift"], ["下蹲", "左 Ctrl"], ["主武器", "1"], ["副武器", "2"], ["近战武器", "3"]],
      gear: {monitor: "ZOWIE XL2566K", mouse: "Pulsar Jinggg-x", keyboard: "Wooting 60HE v2 Silver", headset: "HyperX Cloud III Wireless", mousepad: "Artisan Ninja FX Zero Soft Black"},
      video: {resolution: "1280×960", aspect: "4:3", displayMode: "全屏"},
      note: "青色外线十字，内线长度为 0。"
    }),
    league({
      id: "keria", name: "Keria", team: "T1", role: "辅助", avatar: false,
      dpi: 800, sens: 40,
      binds: [],
      gear: {mouse: "Logitech G Pro X2 SUPERSTRIKE Lunar Eclipse", keyboard: "SteelSeries Apex Pro TKL (2023)", mousepad: "Razer Goliathus Speed Cosmic"},
      video: {resolution: "1920×1080"},
      note: "鼠标移动镜头速度 40。"
    }, net),
    cs2({
      id: "xantares", name: "XANTARES", team: "Aurora", role: "步枪手", country: "土耳其", avatar: false,
      dpi: 400, sens: 2.3, hz: 1000, zoom: 1.1,
      crosshair: "CSbTEaGDR5GhNAifhXfx8dnavVdRCvsLSCeTDvSS8ndJQE", color: "#32fa32",
      reticle: {length: 5, thickness: 1, gap: 5, dot: false, outline: false},
      gear: {mouse: "ZOWIE FK1-C", monitor: "ZOWIE XL2586X", keyboard: "Corsair K70 RGB TKL", headset: "HyperX Cloud III Wireless", mousepad: "Logitech G640 Original"},
      video: {resolution: "1024×768", aspect: "4:3", displayMode: "全屏拉伸"},
      note: "2026-12-06 对阵 Natus Vincere 的比赛配置。"
    }),
    valorant({
      id: "something", name: "something", team: "Paper Rex", role: "职业选手", country: "俄罗斯", avatar: false,
      dpi: 800, sens: 0.58, hz: 4000, zoom: 1, ads: 1,
      crosshair: "0;s;1;P;h;0;0l;2;0o;1;0a;1;0f;0;1b;0;S;c;0;s;0.713;o;1", color: "#ffffff",
      reticle: {length: 2, thickness: 2, gap: 1, dot: false, outline: false},
      binds: [["跳跃", "空格 / 滚轮下"], ["互动", "F"], ["技能一", "C"], ["技能二", "Q"], ["技能三", "E"], ["终极技能", "X"],
        ["装备爆能器", "4"], ["静步", "左 Shift"], ["下蹲", "左 Ctrl"], ["主武器", "1"], ["副武器", "2"], ["近战武器", "3"]],
      gear: {monitor: "ZOWIE XL2586X", mouse: "Logitech G Pro X2 SUPERSTRIKE Lunar Eclipse", keyboard: "Pulsar PCMK 3", headset: "HyperX Cloud III", mousepad: "Pulsar eS Saturn Pro Red"},
      video: {resolution: "1920×1080", aspect: "16:9", displayMode: "全屏"},
      note: "白色短十字，内线间距 1。"
    }),
    league({
      id: "gumayusi", name: "Gumayusi", team: "Hanwha Life Esports", role: "下路", avatar: false,
      dpi: 900, sens: 30,
      binds: [],
      gear: {mouse: "Corsair Sabre V2 Pro CF", keyboard: "Corsair Vanguard Pro 96", headset: "Razer BlackShark V3 Pro Black", mousepad: "Corsair MM PRO"},
      video: {resolution: "1920×1080"},
      note: "鼠标移动镜头速度 30。"
    }, net),
    cs2({
      id: "b1t", name: "b1t", team: "Natus Vincere", role: "突破手", country: "乌克兰", avatar: false,
      dpi: 800, sens: 0.825, hz: 2000, zoom: 1,
      crosshair: "CSqvLJtn4UrvzStpGJP9PjwVCYhsA44tkbwDWbeiLZKGhF", color: "#00ff00",
      reticle: {length: 2, thickness: 2, gap: 1, dot: false, outline: false},
      gear: {mouse: "Logitech G Pro X Superlight 2 Black", monitor: "ZOWIE XL2566K", keyboard: "Logitech G Pro X TKL RAPID Black", headset: "Logitech G PRO X 2 Headset Magenta", mousepad: "ZOWIE G-TR"},
      video: {resolution: "1280×960", aspect: "4:3", displayMode: "全屏拉伸"},
      note: "2026-12-13 对阵 FURIA 的比赛配置。"
    }),
    valorant({
      id: "chichoo", name: "CHICHOO", team: "Trace Esports", role: "职业选手", country: "中国", avatar: false,
      dpi: 800, sens: 0.2, hz: 1000, zoom: 1, ads: 1,
      crosshair: "0;s;1;P;c;5;h;0;f;0;s;0;0l;3;0o;0;0a;1;0f;0;1b;0", color: "#00ffff",
      reticle: {length: 3, thickness: 2, gap: 0, dot: false, outline: false},
      binds: [],
      gear: {monitor: "ZOWIE XL2566X+", mouse: "Logitech G Pro X2 SUPERSTRIKE Lunar Eclipse", keyboard: "Wooting 60HE+", headset: "HyperX Cloud II Pink", mousepad: "Artisan Ninja FX Zero Mid Orange"},
      video: {resolution: "1280×960", aspect: "4:3", displayMode: "全屏"},
      note: "青色十字，内线长度 3。"
    }),
    league({
      id: "rekkles", name: "Rekkles", team: "Los Ratones（存档）", role: "辅助", country: "瑞典", avatar: false,
      dpi: 1600, sens: 50,
      binds: rekklesBinds,
      gear: {mouse: "Logitech G PRO X Superlight 2 Wireless", mousepad: "T1 Logo Desk Mat", keyboard: "Logitech PRO X 60", headset: "Logitech G Astro A50 X Wireless", monitor: "Alienware AW2521H"},
      video: {resolution: "1920×1080", displayMode: "无边框"},
      note: "Los Ratones 时期的辅助键位。"
    })
  ];
})();
