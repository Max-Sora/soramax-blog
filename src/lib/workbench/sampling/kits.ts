export const kits = [
	{
		id: "scope-lab",
		title: "Dual-channel scope",
		desc: "Normalize two voltage channels, inspect a waveform and reproduce a scope measurement offline.",
		name: "scope-kit.zip",
		size: 575791,
		files: 20,
		sha256: "5445daa77663588d3e55e7c541e1304548e47e73e77b54b20e935f4dd4b1c912",
	},
	{
		id: "adc-spectrum",
		title: "ADC spectrum lab",
		desc: "Explore quantization, harmonics and aliasing, then recompute a synthetic ADC record.",
		name: "adc-lab-kit.zip",
		size: 62081,
		files: 17,
		sha256: "5a4127840c7a5e05ac869bbce4f4d827dbd7d4edcdf3f42c49a415625ae40e2c",
	},
	{
		id: "uart-replay",
		title: "UART capture replay",
		desc: "Find the first UART frame loss and compare DMA events with calibrated receive times.",
		name: "capture-kit.zip",
		size: 111899,
		files: 37,
		sha256: "c4bb85e7fb00b5400dae49de8480dda6b4448e9b4534d4d6f67c613d9f09bf87",
	},
] as const;
