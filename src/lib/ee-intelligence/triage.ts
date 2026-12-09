import {
	type FailureModeId,
	failureModes,
	type HardwareModuleId,
	hardwareCases,
	type SymptomId,
} from "./hardware";

const moduleTerms: Record<HardwareModuleId, RegExp> = {
	gpu: /\b(?:gpus?|graphics (?:cards?|processors?)|video cards?|geforce|radeon|rtx\s?\d{4}|rx\s?\d{4})\b|显卡/gi,
	cpu: /\b(?:cpus?|processors?|ryzen|core i[3579])\b|处理器/gi,
	ram: /\b(?:ram|dimms?|memory sticks?|ddr[345]|memory)\b|内存/gi,
	storage:
		/\b(?:ssds?|nvme|m\.2|hard drives?|storage drives?)\b|固态硬盘|硬盘/gi,
	fans: /\b(?:(?:case|chassis|intake|exhaust) fans?|fans?)\b|机箱风扇|风扇/gi,
	psu: /\b(?:psus?|power suppl(?:y|ies))\b|电源/gi,
	motherboard: /\b(?:motherboards?|mainboards?|mobos?)\b|主板/gi,
	cooling: /\b(?:cpu coolers?|heatsinks?|aio|cpu fans?)\b|散热器/gi,
	display:
		/\b(?:monitors?|displayport|hdmi|display (?:outputs?|cables?|ports?))\b|显示器/gi,
};

const symptomTerms: Record<SymptomId, RegExp> = {
	"black-screen":
		/\b(?:black[ -]?screens?|blank screens?|screen (?:goes|went|turns?) (?:black|blank))\b|黑屏/gi,
	"no-display-signal":
		/\bno (?:display signal|video signal|signal|display|video|picture)\b|无信号|无显示/gi,
	"low-fps":
		/\b(?:low fps|fps drops?|frame drops?|low frame rates?)\b|掉帧|帧率低/gi,
	stuttering: /\b(?:stutter\w*|hitching|microstutters?)\b|卡顿/gi,
	"random-reboot":
		/\b(?:reboot\w*|restart(?:s|ed|ing)|power cycl(?:es|ing))\b|自动重启|随机重启/gi,
	bsod: /\b(?:bsods?|blue screens?|bugchecks?|memory_management|irql_not_less_or_equal)\b|蓝屏/gi,
	overheating:
		/\b(?:overheat\w*|high (?:cpu |gpu )?temperatures?|runs? (?:very )?hot|thermal throttl\w*)\b|过热|温度太高/gi,
	"boot-failure":
		/\b(?:(?:won['’]?t|can['’]?t|cannot|doesn['’]?t) (?:boot|post)|boot loops?|fails? to (?:boot|post)|no post|stuck at post)\b|无法开机|无法启动|开机循环/gi,
	"disk-slowness":
		/\b(?:slow (?:ssd|disk|reads?|writes?|storage)|(?:ssd|disk|storage) (?:is )?slow|slow (?:app|application) launches?|read latency)\b|硬盘很慢|硬盘变慢/gi,
	"application-crash":
		/\b(?:(?:app(?:lication)?|game)s? crash\w*|crash(?:es|ed) to desktop)\b|闪退|游戏崩溃/gi,
	"display-artifacts":
		/\b(?:artifact\w*|screen corruption|visual glitches)\b|花屏/gi,
	"excessive-fan-noise":
		/\b(?:noisy fans?|(?:loud|rattling|grinding) (?:case )?fans?|fan (?:noise|rattle|surge)\w*)\b|风扇异响|风扇噪音/gi,
};

const contextTerms = {
	"hardware-changed":
		/\b(?:(?:swap(?:p(?:ing|ed))?|replac(?:e[ds]?|ing)|upgrad(?:e[ds]?|ing)|install(?:ed|ing))\s+(?:(?:my|the|a|an|new)\s+)*(?:gpu|graphics card|video card|cpu|processor|ram|memory|dimm|ssd|nvme|psu|power supply|motherboard|case fans?)|(?:gpu|graphics card|video card|cpu|ram|memory|dimm|ssd|nvme|psu|power supply|motherboard|case fans?)\s+(?:swap(?:ped)?|changed|replac(?:ed|ement)|upgrade)|hardware (?:change[ds]?|swap))\b|更换(?:了)?(?:显卡|主板|电源|硬盘|内存)|换(?:了)?(?:显卡|主板|电源|硬盘|内存)/gi,
	"under-load":
		/\b(?:under (?:heavy |gpu |cpu )?load|(?:gpu|cpu) load (?:changes?|rises?)|while gaming|during (?:a )?(?:game|stress test|benchmark)|sustained load|load transition)\b|满载|高负载|打游戏时/gi,
	"driver-change":
		/\b(?:(?:driver|drivers) (?:update[ds]?|install(?:ation|ed)?|rollback)|(?:updated?|installed?|rolled back) (?:the |my |a |new )?drivers?)\b|更新驱动|驱动更新/gi,
	"at-startup":
		/\b(?:on (?:boot|startup)|at (?:boot|startup)|during (?:boot|startup|post)|before (?:windows|the os) (?:loads?|starts?)|memory training)\b|开机时|启动时/gi,
} satisfies Record<string, RegExp>;

type Cue = keyof typeof contextTerms;
type Match<T extends string> = { id: T; phrase: string };
type Criteria = {
	module?: HardwareModuleId;
	symptom?: SymptomId;
	fault?: FailureModeId;
};

export const cueLabels: Record<Cue, string> = {
	"hardware-changed": "Hardware changed",
	"under-load": "Under load",
	"driver-change": "Driver change",
	"at-startup": "At startup",
};

function matches<T extends string>(
	input: string,
	terms: Record<T, RegExp>,
): Match<T>[] {
	return (Object.entries(terms) as [T, RegExp][]).flatMap(([id, pattern]) => {
		const match = [...input.matchAll(pattern)].find(({ index }) => {
			const before = input.slice(Math.max(0, index - 24), index);
			if (
				/\b(?:no|not|without|never)\s+(?:(?:any|a|the|getting|seeing)\s+)*$/i.test(
					before,
				)
			)
				return false;
			// “CPU fan” already maps to the CPU cooler, while “case fan” maps to chassis airflow.
			return id !== "fans" || !/\bcpu\s+$/i.test(before);
		});
		return match ? [{ id, phrase: match[0] }] : [];
	});
}

const caseCues: Record<string, readonly Cue[]> = {
	"case-01": ["hardware-changed"],
	"case-02": ["under-load"],
	"case-03": ["under-load"],
	"case-06": ["at-startup"],
	"case-07": ["under-load"],
};

const relatedCues: Partial<Record<FailureModeId, readonly Cue[]>> = {
	"gpu-power-delivery": ["under-load"],
	"psu-power-instability": ["under-load"],
	"gpu-thermal-throttling": ["under-load"],
	"cpu-thermal-throttling": ["under-load"],
	"gpu-driver-failure": ["driver-change"],
	"motherboard-post-failure": ["at-startup"],
	"ram-memory-instability": ["at-startup"],
};

export function runHardwareTriage(input: string, manual: Criteria = {}) {
	const modules = matches(input, moduleTerms);
	const symptoms = matches(input, symptomTerms);
	const cues = matches(input, contextTerms);
	const moduleIds = modules.length
		? modules.map(({ id }) => id)
		: manual.module
			? [manual.module]
			: [];
	const symptomIds = symptoms.length
		? symptoms.map(({ id }) => id)
		: manual.symptom
			? [manual.symptom]
			: [];
	const noTextMatch =
		Boolean(input.trim()) &&
		!modules.length &&
		!symptoms.length &&
		!cues.length;
	const hasAnchor = Boolean(
		moduleIds.length || symptomIds.length || manual.fault,
	);

	const hypotheses = hasAnchor
		? failureModes
				.flatMap((failure) => {
					const matchedSymptoms = symptomIds.filter((id) =>
						failure.symptomIds.includes(id),
					);
					const matchedModules = moduleIds.filter((id) =>
						failure.affectedModuleIds.includes(id),
					);
					const selected = manual.fault === failure.id;
					if (
						!selected &&
						!(symptomIds.length
							? matchedSymptoms.length
							: matchedModules.length)
					)
						return [];
					const matchedCues = cues.filter(({ id }) =>
						relatedCues[failure.id]?.includes(id),
					);
					const score =
						matchedSymptoms.length * 4 +
						matchedModules.length * 2 +
						matchedCues.length +
						Number(selected) * 2;
					return [
						{
							failure,
							matchedSymptoms,
							matchedModules,
							matchedCues,
							selected,
							score,
						},
					];
				})
				.sort((a, b) => b.score - a.score)
		: [];

	const cases = hasAnchor
		? hardwareCases
				.flatMap((item) => {
					const matchedSymptoms = symptomIds.filter((id) =>
						item.symptomIds.includes(id),
					);
					const matchedModules = moduleIds.filter((id) =>
						item.moduleIds.includes(id),
					);
					const matchedCues = cues.filter(
						({ id }) =>
							caseCues[item.id]?.includes(id) &&
							(id !== "hardware-changed" || matchedModules.includes("gpu")),
					);
					const matchedFault =
						manual.fault && item.failureModeIds.includes(manual.fault);
					if (
						!matchedSymptoms.length &&
						!matchedModules.length &&
						!matchedFault
					)
						return [];
					const score =
						matchedSymptoms.length * 4 +
						matchedModules.length * 2 +
						matchedCues.length * 2 +
						Number(Boolean(matchedFault));
					return [
						{ item, matchedSymptoms, matchedModules, matchedCues, score },
					];
				})
				.sort((a, b) => b.score - a.score)
		: [];

	return {
		modules,
		symptoms,
		cues,
		moduleIds,
		symptomIds,
		noTextMatch,
		hasAnchor,
		hypotheses,
		cases,
	};
}
