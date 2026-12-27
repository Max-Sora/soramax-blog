export function saveLocal(name: string, body: string): void {
	const url = URL.createObjectURL(
		new Blob([body], {
			type: name.endsWith(".json")
				? "application/json"
				: "text/plain;charset=utf-8",
		}),
	);
	const a = document.createElement("a");
	a.href = url;
	a.download = name;
	a.click();
	setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export async function readLocal(
	file: File,
	limit = 512 * 1024,
): Promise<string> {
	if (file.size > limit)
		throw Error("File too large. Split the input into smaller sections.");
	return new TextDecoder("utf-8", { fatal: true }).decode(
		await file.arrayBuffer(),
	);
}
