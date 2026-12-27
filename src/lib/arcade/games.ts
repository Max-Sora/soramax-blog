// Public catalog only. The games use browser-local state or explicit files.
export const games = [
	{
		id: "last-light",
		title: "Last Light",
		cn: "最后一度电",
		genre: "Strategy",
		length: "8 hours / 3 nights",
		purpose:
			"Keep a repair shop running through a blackout. Split the last kilowatt-hour between four devices.",
		tags: [
			"Power",
			"Dispatch",
			"Level editor",
			"电网",
			"三夜守店",
			"关卡工作台",
		],
		steps: [
			"Choose one night, three nights or the level studio.",
			"Use 1 to 4 or the device buttons to allocate power. Q skips repair, E repairs and Enter commits.",
			"Export your log or campaign before leaving.",
		],
		save: "手动存档：单夜用「排班与日志」，三夜用「进度」，工作台用「导出 JSON」。离开前请先导出。",
		guide:
			"用 1 至 4 或设备按钮分配电力，Q 保留故障，E 修复，Enter 进入下一小时。单夜可导入 640 Wh 示例并单步回放。",
		href: "/games/last-light/",
	},
	{
		id: "pulse-run",
		title: "Pulse Run",
		cn: "脉冲逃生",
		genre: "Logic",
		length: "6 rooms",
		purpose:
			"Wire signals to gates, step through clock cycles and unlock six doors before the timing budget runs out.",
		tags: ["Gates", "FIFO", "Timing", "电路逃生", "接线", "逻辑"],
		steps: [
			"Choose a source, then an input pin.",
			"Step the clock or check your circuit.",
			"Correct the first mismatch to unlock the next room.",
		],
		save: "仅限本次游戏，刷新或离开会清空接线和进度。",
		guide:
			"点选信号和端口连线。按 Tab 和 Enter 也可以操作。用「下一拍」找出错误，再验证电路。",
		href: "/games/pulse-run/",
	},
	{
		id: "landing-club",
		title: "Landing Club",
		cn: "一拍入魂",
		genre: "Sports",
		length: "5 balls",
		purpose:
			"Adjust your racket and time a return. Replay the ball in slow motion to see where it landed.",
		tags: ["Table tennis", "Physics", "Replay", "乒乓球", "落点训练"],
		steps: [
			"Start with seed 2448. Adjust yaw and pitch with arrows or touch.",
			"Press Space or tap the court to serve and again to swing.",
			"Save one rally as JSON. Press S to replay or R to retry.",
		],
		save: "只保存最近一球，不保存整组分数。「保存轨迹」可导出单球 JSON。合成训练，未经实测校准。",
		guide:
			"方向键或滑块调拍，空格或轻触球场开球，再按一次挥拍。R 同球重试，S 慢放。试试种子 2448，方向 +8°，拍面 -20°。",
		href: "/games/landing-club/",
	},
	{
		id: "night-shift",
		title: "Night Shift",
		cn: "机房房东",
		genre: "Management",
		length: "8 shifts",
		purpose:
			"Price jobs, add rack capacity and manage heat while delivering orders over eight shifts.",
		tags: ["Hosting", "Scheduling", "Capacity", "机房", "资源调度"],
		steps: [
			"Start with seed 2068. Set rates and sign tenants.",
			"Watch projected penalties and settle each shift.",
			"Use Saves to download your actions or compare a second run.",
		],
		save: "仅为虚拟点数。自动进度和手动槽留在本机，跨浏览器请在「存档」下载 JSON。",
		guide:
			"点击或用 Tab 和 Enter 选报价、接单，再结算本班。试试扩容后用 125% 报价接前两单。读入文件后点「导入并继续」确认。",
		href: "/games/night-shift/",
	},
];

export const gameIds = new Set(games.map((game) => game.id));
