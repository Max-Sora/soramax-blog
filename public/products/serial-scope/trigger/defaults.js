globalThis.triggerDefaults={
  "periodUs": 100,
  "frames": 401,
  "startDelayUs": 12000,
  "counterModUs": 8192,
  "clockBoundUs": 2,
  "capacity": 64,
  "preFrames": 50,
  "postFrames": 200,
  "triggerRail": "SYS_5V",
  "direction": "rise",
  "dropFrames": [169, 251, 252],
  "cost": 1,
  "fifo": 4,
  "blockSize": 4,
  "mode": "irq",
  "poll": 4,
  "rails": {
    "SYS_5V": {"nominalMv": 5000, "thresholdMv": 4500, "hysteresisMv": 200, "rampUs": 2500},
    "CORE_1V": {"nominalMv": 1000, "thresholdMv": 900, "hysteresisMv": 50, "rampUs": 2500},
    "IO_3V3": {"nominalMv": 3300, "thresholdMv": 2970, "hysteresisMv": 120, "rampUs": 2500}
  },
  "dip": {"rail": "CORE_1V", "startUs": 25100, "durationUs": 400, "mv": 810}
}
