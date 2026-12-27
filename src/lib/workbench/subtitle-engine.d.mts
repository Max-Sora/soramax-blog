interface Cue {
	start: number;
	end: number;
	content: string;
}
export interface Pair {
	left: Cue[];
	right: Cue[];
	start: number;
	end: number;
	confidence: number;
	confirmed: boolean;
}
declare const kit: {
	parse(text: string): Cue[];
	calibrate(cues: Cue[], anchors: number[]): Cue[];
	align(a: Cue[], b: Cue[]): Pair[];
	check(rows: Pair[]): { index: number; warnings: string[] }[];
	export(
		rows: Pair[],
		format: "srt" | "vtt",
		opts: { optimize: boolean },
	): string;
};
export default kit;
