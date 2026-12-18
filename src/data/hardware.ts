export type Figure = {
	id: string;
	alt: string;
	caption: string;
	height?: number;
	photo?: boolean;
};
type Project = {
	slug: string;
	repo: string;
	title: string;
	area: string;
	evidence: string;
	question: string;
	result: string;
	scope: string;
	cover: Figure;
	design: string;
	method: string;
	figures: Figure[];
	conclusion: string;
	next: string;
	conditions: string;
	table: [string, string, string][];
	related: string;
	reference: [string, string];
};
export const projects: Project[] = [
	{
		slug: "buck",
		repo: "https://github.com/Max-Sora/buck-converter-pcb",
		title: "12 V to 5 V Buck Converter",
		area: "Power electronics",
		evidence: "KiCad · ngspice",
		question: "What happens to a 5 V rail when the load jumps?",
		result:
			"The simulated rail passed the load step but fell to 4.84659 V at a low tolerance corner.",
		scope:
			"Four-layer PCB candidate and educational controller model. No prototype or bench data. Fabrication is on hold.",
		cover: {
			id: "buck",
			alt: "Oblique KiCad rendering of the fan supply with J1, the feedback divider, U1, L1 and C4/C5 identified.",
			caption:
				"Follow the power path from J1 to the right. The feedback tap sits upstream of the current shunt R3.",
			photo: true,
			height: 640,
		},
		design:
			"The fan sees a different voltage from the regulator. A 20 mΩ current shunt sits between the feedback point and connector J2. At 1 A that costs 20 mV before any drop in the traces or contacts. The layout keeps the switching node short and routes the feedback sense line away from the inductor.",
		method:
			"Two inductor and capacitor combinations passed all 18 nominal steady-state checks. A separate experiment held the effective capacitance and load fixed while doubling the inductance. The 15 µH result closely tracks the ideal calculation of 0.389 A peak to peak.",
		figures: [
			{
				id: "loop",
				alt: "Close-up of C2 and the three power pins on U1 with a dashed ground return between vias.",
				caption:
					"The 1.70 mm VIN segment connects C2 to U1. The dashed path illustrates the return through the inner ground plane.",
			},
			{
				id: "ripple",
				height: 610,
				alt: "Switch voltage, inductor current and output ripple on a common time axis for 15 and 30 µH.",
				caption:
					"Doubling the inductance nearly halved the simulated current ripple, from 0.38647 A to 0.19319 A peak to peak.",
			},
			{
				id: "transient",
				alt: "The 10 µs current ramp and the resulting voltage dip at the fan connector.",
				caption:
					"The dip follows the current ramp. J2 recovered to within 50 mV of 5 V in 42.68 µs after the ramp ended.",
			},
			{
				id: "margin",
				alt: "Three independent connector minima compared with a 4.85 V lower limit.",
				caption:
					"The 0.1 to 0.8 A load step bottomed at 4.88787 V. The separate low corner crossed the limit.",
			},
		],
		conclusion:
			"At 13.2 V input and 1 A load, a low reference, divider tolerance and estimated copper resistance plus an assumed 5 mΩ left a 3.41 mV shortfall. A separate automated test replay used 180 samples from the nine nominal A windows.",
		next: "Revisit the divider and resistance budget, then verify loop stability with a device-specific model before considering a board build.",
		conditions:
			"The nominal sweep used 10.8, 12 and 13.2 V at 0.1, 0.5 and 1 A. The 27 °C model used precharged outputs. Connector voltage was sampled at 100 MS/s with a 20 MHz low-pass filter. Steady-state limits were 4.85–5.15 V and 50 mV peak to peak.",
		table: [
			["Test", "Conditions", "Result"],
			["Nominal A", "15 µH / 28 µF", "9 of 9 pass"],
			["Nominal B", "10 µH / 20 µF", "9 of 9 pass"],
			["Load step", "12 V, A, 10 µs ramp", "4.88787 V min"],
			[
				"Low corner",
				"0.581 V ref, 0.1% divider, 8.704 mΩ path",
				"4.84659 V min",
			],
			["Ripple sweep", "12 V, 1 A, 28 µF", "300–400 µs window"],
		],
		related: "autotest",
		reference: [
			"TI TPS54202 device information",
			"https://www.ti.com/product/TPS54202",
		],
	},
	{
		slug: "rtl",
		repo: "https://github.com/Max-Sora/rtl-storage-datapath",
		title: "RTL Storage Datapath & CRC-32",
		area: "Digital design",
		evidence: "RTL simulation · FPGA routing",
		question: "Can a stalled receiver count a word twice?",
		result:
			"A 30,000-cycle RTL regression accounted for every accepted word, including words flushed by reset.",
		scope:
			"Single-clock SystemVerilog stream with a FIFO and checksum logic. The FPGA results cover internal timing only.",
		cover: {
			id: "packet",
			alt: "Eight rising edges showing two stalled cycles and a CRC-valid pulse at 75 ns.",
			caption:
				"At 35 and 65 ns the receiver held ready low. Only the three green columns advanced the checksum.",
		},
		design:
			"The receiver can hold a word on the bus for several cycles. A transfer occurs only when valid and ready are both high. A 70-bit FIFO keeps each 32-bit payload together with its byte mask, packet boundary, bypass bit and expected CRC. The packet state machine and checker share that transfer condition.",
		method:
			"The directed test sends the ASCII digits 123456789 in three words. The final word contains one valid byte and three nonzero filler bytes. Counting a stalled word or including the filler would change the CRC. The checker returned 0xCBF43926 at 75 ns.",
		figures: [
			{
				id: "datapath",
				alt: "SystemVerilog port and module diagram with sync_fifo feeding packet_fsm and crc32_check.",
				caption:
					"Trace fire from the FIFO output to both blocks. A stall leaves the packet state unchanged.",
			},
		],
		conclusion:
			"Across three depths and ten seeds, a Python deque checked order and zlib checked completed packets. The counted windows balanced exactly. Of 20,475 accepted words, 18,788 transferred, 858 were flushed and 829 remained queued. Each stream drained afterward. Directed tests also ran on generic synthesized netlists.",
		next: "The routed ECP5 model had 0.157 ns of estimated internal margin at a 50 MHz target in the deepest configuration. Constrain actual pins and external delays before board testing. The exercise covers a datapath only, with no SSD controller or NVMe firmware.",
		conditions:
			"Each seed ran 1,000 counted cycles with stalls, simultaneous transfers and resets. The drain phase was separate. The ECP5-45F routing run used speed grade 6, seed 17 and automatic pin assignment.",
		table: [
			["FIFO depth", "Accepted / delivered", "Internal margin"],
			["3", "6,511 / 6,442", "4.099 ns"],
			["16", "6,710 / 6,381", "3.336 ns"],
			["64", "7,254 / 5,965", "0.157 ns"],
		],
		related: "ddr",
		reference: [
			"Python zlib CRC reference",
			"https://docs.python.org/3/library/zlib.html",
		],
	},
	{
		slug: "autotest",
		repo: "https://github.com/Max-Sora/hardware-test-automation",
		title: "Automated Test & Report Pipeline",
		area: "Test engineering",
		evidence: "Synthetic data · Simulation replay",
		question: "Can two channels track perfectly and still disagree?",
		result:
			"A constant 12 mV offset survived perfect correlation and triggered a review in a synthetic 5 V test.",
		scope:
			"Offline Python screening with independent synthetic and simulation inputs. No instrument was connected or calibrated.",
		cover: {
			id: "pipeline",
			alt: "Two CSV inputs pass through voltage screening and produce HTML, Excel and JSON reports.",
			caption:
				"The two input sets use the same limits while keeping their source labels and test histories separate.",
		},
		design:
			"A meter and an ADC can move together even when one reads high. In the synthetic A dataset, both channels share the same fluctuations. Subtracting the mean removes the offset, so Pearson correlation reaches 1. Comparing the paired readings directly reveals a consistent 12 mV difference outside the ±5 mV review band.",
		method:
			"The pipeline checks each reading against the limits, flags uncertainty near a boundary and preserves the initial decision after a retest. In the HTML Readings table, run B-1-3 shows the ADC at 4.810 V on sample 3. Its paired meter reading was 4.960 V. Device B passed a full retest, but its initial failure stays in the summary.",
		figures: [
			{
				id: "offset",
				alt: "Fifteen ADC minus meter differences for device A at three loads, all 12 mV above zero.",
				caption:
					"Each dot is one pair. All fifteen sit above the green review band, even though the readings move together.",
			},
			{
				id: "synthetic",
				photo: true,
				alt: "Selected Readings columns show the ADC failure and the passing meter value for B-1-3.",
				caption:
					"The ADC missed the 4.850 V floor by 40 mV. The report retains the original failure.",
			},
			{
				id: "simulation",
				photo: true,
				alt: "The first three passing simulation samples in the Readings table for 10.8 V input and 0.1 A load.",
				caption:
					"Sample 1 passed at 5.00906 V. These rows come from the buck simulation and contain no meter readings.",
			},
		],
		conclusion:
			"A separate replay imported 20 samples from each of nine steady-state windows in the buck converter study. The largest absolute difference between a sampled mean and its full-window mean was 3.91 µV. Sparse sampling still missed ripple peaks.",
		next: "Keep the full waveforms for ripple checks. Before using the pipeline on hardware, characterize fixture offsets and validate the uncertainty budget against a calibrated reference.",
		conditions:
			"The synthetic set uses three loads and five repeats per channel. The replay samples the modeled connector every 4.1 µs starting at 300 µs. Reports apply the 4.850–5.150 V range and a 5 mV guard.",
		table: [
			["Report location", "Input", "Decision"],
			["Readings · B-1-3", "ADC #3, 4.810 V", "Fail"],
			["Summary · B", "Complete retest", "Pass on retest"],
			["Readings · C-1-3", "DMM #1, 4.851 V", "Review"],
			["Replay · A, 10.8 V", "#1, 0.1 A, 5.00906 V", "Pass"],
		],
		related: "buck",
		reference: [
			"PyVISA-sim documentation",
			"https://pyvisa-sim.readthedocs.io/en/latest/",
		],
	},
	{
		slug: "ddr",
		repo: "https://github.com/Max-Sora/ddr3l-byte-lane-routing",
		title: "DDR3L Byte-Lane Routing",
		area: "Signal integrity",
		evidence: "KiCad geometry · Delay estimate",
		question: "What does a layer change cost in flight time?",
		result:
			"Tuning eleven low-byte nets narrowed their estimated delay spread from 34.45 ps to 3.76 ps.",
		scope:
			"Partial six-layer layout with modeled board delays. The x16 integration design still has 99 unconnected items.",
		cover: {
			id: "lane",
			alt: "Same-scale before and after routing with DQ0 in amber and DQ1 in turquoise.",
			caption:
				"Look for the added bends in the tuned routes. DQ0 stays on top while DQ1 uses two through vias.",
		},
		design:
			"An AM3358 processor connects to one x8 memory footprint through eight data nets, a mask and a differential strobe. A single planar length rule misses part of that path. Seven signals change layers twice, while four stay on the top layer.",
		method:
			"A Python checker follows each KiCad route from ball to ball, rejects branches and opens, then adds 1.511 mm per through via. After tuning, all eleven modeled paths round to 48.10 mm. Their planar copper lengths still differ by up to 3.022 mm, so the planar-only check fails.",
		figures: [
			{
				id: "delay",
				height: 570,
				alt: "Eleven pairs of estimated flight times before and after tuning cluster into two tuned groups.",
				caption:
					"The two green columns reflect different assumed propagation speeds through vias and along traces.",
			},
		],
		conclusion:
			"Adding 4.83 mm to DQ0 in a fault copy left local design-rule checks clean. The path checker caught the excess length. A separate clock study moved the processor to meet segment limits, so its clock routes cannot be combined with this byte lane as drawn.",
		next: "Reconcile processor placement and reroute the data lane before completing the second byte and shared nets. Package timing, extracted interconnect, eye diagrams and a boot test remain open. No board was fabricated.",
		conditions:
			"The spread is the maximum minus minimum of eleven modeled flight times. Package delays are unknown. The comparison uses the same scale and excludes the independent clock placement and fault copy.",
		table: [
			["Geometry", "Before", "Tuned"],
			["Path spread with vias", "6.831 mm", "<0.001 mm"],
			["Planar spread", "9.853 mm", "3.022 mm"],
			["Flight-time spread", "34.45 ps", "3.76 ps"],
			["DQ1 via length", "2 vias", "3.022 mm total"],
		],
		related: "rtl",
		reference: [
			"TI AM3358 processor information",
			"https://www.ti.com/product/AM3358",
		],
	},
	{
		slug: "cmos",
		repo: "https://github.com/Max-Sora/sky130-cmos-current-mirror",
		title: "SKY130A CMOS Current Mirror",
		area: "Analog layout",
		evidence: "GDS readback · SPICE",
		question: "What does a shared centroid cost in routing?",
		result:
			"Both cells delivered a simulated 99.019 µA at 0.9 V, while the common-centroid layout needed a longer output rail.",
		scope:
			"Cell-level SKY130A layout and nominal simulation. Only selected interconnect capacitances were estimated.",
		cover: {
			id: "mirror",
			height: 640,
			alt: "KLayout GDS readback with AABB and ABBA device rows and their output rails drawn to the same scale.",
			caption:
				"The yellow output rail extends 3.8 µm farther left in ABBA to reach the first output device.",
		},
		design:
			"The two mirrors use four identical active NMOS units and a dummy at each end. AABB places the reference pair beside the output pair. ABBA aligns their centroids, which can cancel a linear process gradient to first order. The output access point stays fixed so the routing difference remains visible.",
		method:
			"Both cells passed the enabled KLayout geometry checks and matched their six-device netlists. An intentionally disconnected drain passed the geometry checks but failed layout versus schematic verification. That control exposed a wiring error that spacing rules alone could miss.",
		figures: [
			{
				id: "dc",
				alt: "Overlapping DC sweep curves for both layouts with 99.019 µA marked at the OUT node.",
				caption:
					"The horizontal axis is the voltage forced at OUT. The current first enters the ±5% band at 0.55 V.",
			},
		],
		conclusion:
			"The nominal DC sweep used a 100 µA reference. In a separate 60 to 100 µA step simulation with estimated wiring capacitance, the load current settled within 1% in 635.5 ps for AABB and 642.5 ps for ABBA. That 7 ps difference depends on the capacitance model.",
		next: "Extract distributed resistance and capacitance and repeat the transient comparison across corners. Actual matching and settling remain unverified on silicon. Neither layout has been fabricated.",
		conditions:
			"KLayout used SKY130A FEOL, BEOL, off-grid and floating-metal checks, with flat LVS and VSS as substrate. The typical DC sweep ran at 27 °C in 5 mV steps. The step test used a 9 kΩ pull-up and 5 fF load, timed from the end of the ramp.",
		table: [
			["Measurement", "AABB", "ABBA"],
			["Centroid separation", "7.6 µm", "0 µm"],
			["OUT at 0.9 V", "99.019 µA", "99.019 µA"],
			["1% settling, C only", "635.5 ps", "642.5 ps"],
			["Full RC extraction", "Pending", "Pending"],
		],
		related: "rf",
		reference: [
			"SkyWater open PDK documentation",
			"https://skywater-pdk.readthedocs.io/en/main/",
		],
	},
	{
		slug: "rf",
		repo: "https://github.com/Max-Sora/rf-amplifier-matching",
		title: "RF Matching & Stability",
		area: "RF design",
		evidence: "Two-port analysis · Model sweeps",
		question: "How much gain does a wider band cost?",
		result:
			"At 1.90 GHz, the wider match traded 2.37 dB of gain for a larger sampled band, with a low-frequency stability risk.",
		scope:
			"Calculated BFU520 small-signal response and a separate BC337-25 nonlinear simulation. No RF bench measurements.",
		cover: {
			id: "gain",
			height: 525,
			alt: "Two BFU520 gain curves across 400 to 2000 MHz with target frequency and low-frequency risk indicated.",
			caption:
				"At 1.90 GHz the focused network gives 13.14 dB and the wider one 10.77 dB. Both bands reach the data limit.",
		},
		design:
			"Using public BFU520 two-port data from the scikit-rf example archive, the comparison varies the reactive matching elements and series damping. The focused network uses 4 Ω of damping on each side. The wider design uses 12 Ω and meets the joint criteria over more sampled frequencies.",
		method:
			"Each frequency had to meet input and output return-loss limits, a gain floor and stability criteria. The contiguous span around the target grew from 300 to 950 MHz. The source file stops at 2 GHz, so the upper edge is unknown.",
		figures: [
			{
				id: "stability",
				alt: "Scatter plot of minimum stability factor µ across 250 tolerance trials per network.",
				caption:
					"The minimum µ fell below 1 in 19 focused trials and all 250 wide trials. Both designs need an out-of-band review.",
			},
			{
				id: "compression",
				alt: "Separate 1 MHz BC337-25 gain compression curves at two bias voltages.",
				caption:
					"The markers show 1 dB compression. The output powers belong only to the BC337-25 model.",
			},
		],
		conclusion:
			"A separate 1 MHz ngspice study used an adapted Diotec BC337-25 example model from KiCad. Across 102 operating points, changing bias from 0.80 to 1.05 V moved the interpolated output compression point from 12.40 to 14.78 dBm. This experiment gives no power rating for the BFU520.",
		next: "Add frequency-selective damping, bias circuitry and board parasitics, then repeat the stability analysis before building either network.",
		conditions:
			"BFU520 at 5 V, nominal 10 mA, 50 Ω ports. Both return losses must reach 10 dB, gain must stay within 3 dB below its target value or higher, K > 1 and |Δ| < 1. Each network had 250 uniform ±5% component trials, seed 189.",
		table: [
			["BFU520", "Focus", "Wide"],
			["Gain at 1.90 GHz", "13.14 dB", "10.77 dB"],
			["Observed band", "1700–2000 MHz", "1050–2000 MHz"],
			["Minimum nominal µ", "1.026", "0.865"],
			["Trials with µ < 1", "19 / 250", "250 / 250"],
		],
		related: "cmos",
		reference: [
			"scikit-rf BFU520 example",
			"https://scikit-rf.readthedocs.io/en/latest/examples/networktheory/LNA%20Example.html",
		],
	},
	{
		slug: "pump",
		repo: "https://github.com/Max-Sora/pump-scheduling-optimization",
		title: "Pump Scheduling Under Time-of-Use Pricing",
		area: "Energy systems",
		evidence: "Synthetic demand · Linear optimization",
		question: "Can pumping cost less at the same energy use?",
		result:
			"Shifting operation to cheaper hours cut the modeled daily charge by 32.82% while both schedules used 122.843 kWh.",
		scope:
			"One synthetic day with assumed tariffs, constant head and fixed efficiency. No field data or utility bills.",
		cover: {
			id: "schedule",
			height: 555,
			alt: "Hourly price bars aligned with baseline and optimized flows, showing five peak hours with zero optimized pumping.",
			caption:
				"The highlighted five-hour price peak lines up with a pause in pumping. Stored water covers the demand.",
		},
		design:
			"The baseline pump follows demand each hour. The alternative uses the tank to move pumping into lower-price hours. Both schedules supply 1,127 m³ and finish with the same 200 m³ inventory they started with. That prevents the optimizer from claiming savings by leaving an empty tank.",
		method:
			"A linear program minimizes the daily energy charge while enforcing hourly water balance, a minimum reserve and pump limits. At fixed head and efficiency, each cubic meter takes 0.109 kWh. The optimizer can change when electricity is purchased, but the volume determines how much is used.",
		figures: [
			{
				id: "scenarios",
				height: 490,
				alt: "Five scenarios with separate paired bars for daily electricity cost and energy consumption.",
				caption:
					"Compare the equal energy bars in each row. A flat tariff also removes the cost advantage.",
			},
		],
		conclusion:
			"In the base scenario, the modeled bill fell from $27.98 to $18.80. At the end of the high-price period, only 83 m³ remained in the tank, 3 m³ above reserve. Peak hourly average power rose by 1.199 kW, which could matter under a demand charge.",
		next: "Test demand forecast errors and use actual pump curves, meter intervals and tariff rules before evaluating a site. The model excludes cycling limits and demand charges.",
		conditions:
			"SciPy HiGHS solved 24 hourly intervals. Base assumptions were 30 m head, 75% combined efficiency, 400 m³ capacity, 80 m³ reserve and 85 m³/h maximum flow. Values below are baseline to optimized.",
		table: [
			["Scenario", "Cost (USD/day)", "Energy each (kWh/day)"],
			["Base", "27.98 → 18.80", "122.843"],
			["Flat tariff", "23.34 → 23.34", "122.843"],
			["Lower efficiency", "32.28 → 21.69", "141.742"],
			["Higher demand", "30.78 → 21.59", "135.127"],
			["Higher head", "33.57 → 22.56", "147.412"],
		],
		related: "buck",
		reference: [
			"SciPy linear programming reference",
			"https://docs.scipy.org/doc/scipy/reference/generated/scipy.optimize.linprog.html",
		],
	},
];
