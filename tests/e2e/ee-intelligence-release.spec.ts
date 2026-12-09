import { expect, test } from "@playwright/test";

const root = "/tools/ee-intelligence/";

test("homepage chassis hotspots update the inspector and keep the selected module in URLs", async ({
	page,
}) => {
	await page.goto(root);
	const preview = page.locator("#interactive-atlas");
	const inspector = page.getByTestId("preview-inspector");
	await expect(inspector.getByRole("heading", { name: /GPU/ })).toBeVisible();
	await expect(
		preview.getByRole("button", { name: "Select GPU" }),
	).toHaveAttribute("aria-pressed", "true");
	await preview
		.getByRole("button", { name: "Select CPU", exact: true })
		.click();
	await expect(inspector.getByRole("heading", { name: /CPU/ })).toBeVisible();

	const fans = preview.getByRole("button", { name: "Select Case Fans" });
	await fans.locator("rect").first().click();
	await expect(
		inspector.getByRole("heading", { name: /Case Fans/ }),
	).toBeVisible();
	const drive = preview.getByRole("button", { name: "Select NVMe SSD" });
	await drive.focus();
	await page.keyboard.press("Enter");
	await expect(drive).toHaveAttribute("aria-pressed", "true");
	await expect(
		inspector.getByRole("heading", { name: /NVMe SSD/ }),
	).toBeVisible();
	await expect(
		inspector.getByRole("link", { name: /Disk Slowness/ }),
	).toHaveAttribute("href", /module=storage&symptom=disk-slowness/);
	await inspector.getByRole("link", { name: /Open full Atlas/ }).click();
	await expect(page).toHaveURL(/hardware-atlas\/\?module=storage/);
	await expect(
		page.locator(".inspector").getByRole("heading", { name: /NVMe SSD/ }),
	).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Select NVMe SSD" }),
	).toHaveAttribute("aria-pressed", "true");
});

test("symptom links open the matching case and preserve diagnosis context", async ({
	page,
}) => {
	await page.goto(root);
	const preview = page.locator("#interactive-atlas");
	await preview.getByRole("button", { name: "SSD", exact: true }).click();
	await preview.getByRole("link", { name: /Disk Slowness/ }).click();
	await expect(page).toHaveURL(
		/case-explorer\/\?module=storage&symptom=disk-slowness/,
	);
	await expect(
		page
			.locator(".case-detail")
			.getByRole("heading", { name: /degrading SSD/ }),
	).toBeVisible();
	await page
		.getByRole("link", { name: /Run Diagnosis with this context/ })
		.click();
	await expect(page).toHaveURL(
		/diagnosis\/\?module=storage&symptom=disk-slowness/,
	);
});

test("diagnosis ranks different cases from different text and explains unsupported input", async ({
	page,
}) => {
	await page.goto(`${root}diagnosis/`);
	const input = page.getByRole("textbox", {
		name: "Describe the hardware problem",
	});
	const run = page.getByRole("button", { name: "Run local triage" });
	const result = page.getByTestId("triage-results");
	const cases = page.getByRole("region", { name: "Related cases" });
	await input.fill("After swapping GPU, my PC black screens under load.");
	await run.click();
	await expect(
		result.getByText("Hardware changed", { exact: true }),
	).toBeVisible();
	await expect(result.getByText("Under load", { exact: true })).toBeVisible();
	await expect(
		result.locator(".findings").getByText("Black Screen", { exact: true }),
	).toBeVisible();
	await expect(cases.locator(".mini-case").first()).toContainText("GPU swap");
	await input.fill("My NVMe SSD is slow.");
	await run.click();
	await expect(
		result.locator(".findings").getByText("Disk Slowness", { exact: true }),
	).toBeVisible();
	await expect(cases.locator(".mini-case").first()).toContainText(
		"degrading SSD",
	);
	await input.fill("Everything feels wrong.");
	await run.click();
	await expect(result.getByText(/Insufficient information/)).toBeVisible();
	await expect(cases).toHaveCount(0);
});

test("primary navigation exposes EE Intelligence on desktop and through Menu on phones", async ({
	page,
}) => {
	await page.goto("/");
	const menu = page.getByRole("button", { name: "Menu", exact: true });
	if (await menu.isVisible()) await menu.click();
	const navbar = page.locator("#navbar");
	for (const [name, href] of [
		["Home", "/"],
		["Posts", "/posts/"],
		["Projects", "/projects/"],
		["Career Navigator", "/tools/career-navigator/"],
		["EE Intelligence", root],
		["Shop", "/shop/"],
		["About", "/about/"],
	]) {
		const link = navbar
			.getByRole("link", { name, exact: true })
			.filter({ visible: true });
		await expect(link).toHaveAttribute("href", href);
	}
	await navbar
		.getByRole("link", { name: "EE Intelligence", exact: true })
		.filter({ visible: true })
		.click();
	await expect(page).toHaveURL(new RegExp(`${root}$`));
});

for (const theme of ["light", "dark"] as const) {
	test(`${theme} theme maintains readable EE text and fits a 360px phone`, async ({
		page,
	}) => {
		await page.addInitScript(
			(value) => localStorage.setItem("theme", value),
			theme,
		);
		await page.setViewportSize({ width: 360, height: 800 });
		await page.goto(root);
		const pairs = [
			[".ee-hero h1", ".ee-hero"],
			[".hero-description", ".ee-hero"],
			[".tagline", ".ee-hero"],
			[".hero-primary", ".hero-primary"],
			["#interactive-atlas header .label", "#interactive-atlas"],
			[".description", ".inspector"],
			[".data-bar p", ".ee-shell"],
			[".mode-tab span", ".mode-tab"],
		];
		const ratios = await page.evaluate((checks) => {
			function luminance(css: string) {
				const rgb =
					css
						.match(/[\d.]+/g)
						?.slice(0, 3)
						.map(Number) ?? [];
				const [r, g, b] = rgb
					.map((value) => (css.startsWith("color(srgb") ? value : value / 255))
					.map((channel) =>
						channel <= 0.04045
							? channel / 12.92
							: ((channel + 0.055) / 1.055) ** 2.4,
					);
				return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
			}
			return checks.map(([foreground, background]) => {
				const text = luminance(
					getComputedStyle(document.querySelector(foreground!)!).color,
				);
				const surface = luminance(
					getComputedStyle(document.querySelector(background!)!)
						.backgroundColor,
				);
				return [
					foreground,
					(Math.max(text, surface) + 0.05) / (Math.min(text, surface) + 0.05),
				] as const;
			});
		}, pairs);
		for (const [selector, ratio] of ratios)
			expect(ratio, selector).toBeGreaterThanOrEqual(4.5);
		await expect(page.locator("#interactive-atlas svg")).toBeVisible();
		expect(
			await page.evaluate(() => document.documentElement.scrollWidth),
		).toBeLessThanOrEqual(361);
	});
}
