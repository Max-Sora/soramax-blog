globalThis.DiagnosticExample={
  "measurement": {
    "version": 1,
    "kind": "simulation",
    "boardId": "SYNTH-BOARD-01",
    "boardEvidence": {
      "version": 1,
      "kind": "simulation",
      "boardId": "SYNTH-BOARD-01",
      "boardIdentity": "declared synthetic binding, not independently verified",
      "durationMs": 24,
      "links": [
        {
          "pointId": "TP01",
          "board": [
            0.20000000000000004,
            0.3
          ],
          "observed": [
            0.3002075126088375,
            0.36690788648282435
          ],
          "rail": "CORE_1V",
          "signal": "VOUT",
          "timeMs": 12,
          "evidence": {
            "number": 1,
            "rail": "core",
            "mode": "resistance",
            "unit": "Ω",
            "value": 0.2,
            "interval": [
              0.178,
              0.222
            ],
            "baseline": 0.1,
            "conclusion": "undetermined"
          },
          "association": "synthetic declared link; not a synchronized physical measurement"
        },
        {
          "pointId": "TP02",
          "board": [
            0.65,
            0.35
          ],
          "observed": [
            0.5900493908462299,
            0.4404247612775765
          ],
          "rail": "IO_3V3",
          "signal": "VOUT",
          "timeMs": 19,
          "evidence": {
            "number": 2,
            "rail": "memory",
            "mode": "resistance",
            "unit": "Ω",
            "value": 0.2,
            "interval": [
              0.178,
              0.222
            ],
            "baseline": 0.1,
            "conclusion": "undetermined"
          },
          "association": "synthetic declared link; not a synchronized physical measurement"
        }
      ],
      "sequence": {
        "version": 1,
        "kind": "simulation",
        "duration": 24,
        "rails": [
          {
            "id": "SYS_5V",
            "windows": {
              "vout": [
                1,
                4
              ],
              "pgood": [
                1,
                3
              ]
            },
            "waves": {
              "EN": [
                [
                  0,
                  0
                ],
                [
                  2,
                  1
                ]
              ],
              "VOUT": [
                [
                  0,
                  0
                ],
                [
                  5,
                  1
                ]
              ],
              "PGOOD": [
                [
                  0,
                  0
                ],
                [
                  7,
                  1
                ]
              ]
            }
          },
          {
            "id": "CORE_1V",
            "windows": {
              "vout": [
                1,
                4
              ],
              "pgood": [
                1,
                3
              ]
            },
            "waves": {
              "EN": [
                [
                  0,
                  0
                ],
                [
                  9,
                  1
                ]
              ],
              "VOUT": [
                [
                  0,
                  0
                ],
                [
                  12,
                  1
                ]
              ],
              "PGOOD": [
                [
                  0,
                  0
                ],
                [
                  14,
                  1
                ]
              ]
            }
          },
          {
            "id": "IO_3V3",
            "windows": {
              "vout": [
                1,
                4
              ],
              "pgood": [
                1,
                3
              ]
            },
            "waves": {
              "EN": [
                [
                  0,
                  0
                ],
                [
                  16,
                  1
                ]
              ],
              "VOUT": [
                [
                  0,
                  0
                ],
                [
                  19,
                  1
                ]
              ],
              "PGOOD": [
                [
                  0,
                  0
                ],
                [
                  21,
                  1
                ]
              ]
            }
          }
        ],
        "dependencies": [
          {
            "from": "SYS_5V",
            "to": "CORE_1V",
            "window": [
              1,
              4
            ]
          },
          {
            "from": "CORE_1V",
            "to": "IO_3V3",
            "window": [
              1,
              4
            ]
          }
        ]
      },
      "analysis": {
        "status": "within_model",
        "first": [],
        "anomalies": [],
        "pending": [],
        "impact": [],
        "hypotheses": []
      },
      "unlinked": {
        "coordinates": 1,
        "evidence": 1
      },
      "limitations": [
        "Static resistance evidence is not a timed voltage sample",
        "Explicit rail aliases are synthetic declarations",
        "Derived registration coordinates and sequence findings are recomputed"
      ]
    },
    "samples": [
      {
        "boardId": "SYNTH-BOARD-01",
        "pointId": "TP01",
        "coordinatesConfirmed": true,
        "timeUnit": "ms",
        "window": [
          10,
          14
        ],
        "time": 12,
        "conditions": {
          "mode": "voltage_dc",
          "rangeId": "SYNTH-2V",
          "temperatureC": 25,
          "loadState": "synthetic-idle",
          "reference": "SYNTH-GND",
          "procedure": "SYNTH-DC-01"
        },
        "input": {
          "reading": "1.000 V",
          "mode": "voltage_dc",
          "range": {
            "unit": "V",
            "limit": "2",
            "resolution": "0.001",
            "percent": "1",
            "counts": 2
          }
        },
        "meter": {
          "raw": "1.000 V",
          "status": "ok",
          "quantity": "voltage",
          "value": "1.000",
          "unit": "V",
          "review_reasons": []
        },
        "assessment": {
          "status": "ok",
          "mode": "voltage_dc",
          "unit": "V",
          "value": "1.000",
          "resolution": "0.001",
          "limit": "2",
          "percent": "1",
          "counts": 2,
          "error": "0.012",
          "lower": "0.988",
          "upper": "1.012"
        }
      },
      {
        "boardId": "SYNTH-BOARD-01",
        "pointId": "TP01",
        "coordinatesConfirmed": true,
        "timeUnit": "ms",
        "window": [
          10,
          14
        ],
        "time": 13,
        "conditions": {
          "mode": "voltage_dc",
          "rangeId": "SYNTH-2V",
          "temperatureC": 25,
          "loadState": "synthetic-idle",
          "reference": "SYNTH-GND",
          "procedure": "SYNTH-DC-01"
        },
        "input": {
          "reading": "1012 mV",
          "mode": "voltage_dc",
          "range": {
            "unit": "V",
            "limit": "2",
            "resolution": "0.001",
            "percent": "1",
            "counts": 2
          }
        },
        "meter": {
          "raw": "1012 mV",
          "status": "ok",
          "quantity": "voltage",
          "value": "1.012",
          "unit": "V",
          "review_reasons": []
        },
        "assessment": {
          "status": "ok",
          "mode": "voltage_dc",
          "unit": "V",
          "value": "1.012",
          "resolution": "0.001",
          "limit": "2",
          "percent": "1",
          "counts": 2,
          "error": "0.01212",
          "lower": "0.99988",
          "upper": "1.02412"
        }
      }
    ],
    "upstreamComparison": {
      "synthetic": true,
      "before": {
        "status": "ok",
        "mode": "voltage_dc",
        "unit": "V",
        "value": "1.000",
        "resolution": "0.001",
        "limit": "2",
        "percent": "1",
        "counts": 2,
        "error": "0.012",
        "lower": "0.988",
        "upper": "1.012"
      },
      "after": {
        "status": "ok",
        "mode": "voltage_dc",
        "unit": "V",
        "value": "1.012",
        "resolution": "0.001",
        "limit": "2",
        "percent": "1",
        "counts": 2,
        "error": "0.01212",
        "lower": "0.99988",
        "upper": "1.02412"
      },
      "comparison": "overlap"
    }
  },
  "version": 1,
  "boardBundle": {
    "version": 1,
    "kind": "simulation",
    "boardId": "SYNTH-BOARD-01",
    "registration": {
      "boardId": "SYNTH-BOARD-01",
      "data": {
        "version": 1,
        "target": "Board Intelligence",
        "kind": "simulation",
        "coordinateSystem": {
          "image": "normalized x right, y down",
          "board": "normalized u right, v down; A=(0,0), B=(1,0), C=(1,1), D=(0,1)"
        },
        "registration": {
          "anchors": [
            [
              0.15,
              0.12
            ],
            [
              0.86,
              0.2
            ],
            [
              0.77,
              0.86
            ],
            [
              0.22,
              0.77
            ]
          ],
          "forward": [
            0.6638830503907304,
            0.13206952303961192,
            0.15,
            0.0692751279978443,
            0.8672433306386419,
            0.12,
            -0.053624360010778596,
            0.2821341956345998,
            1
          ],
          "inverse": [
            1.506538419836904,
            -0.1622425990593588,
            -0.20651165108841252,
            -0.13686326977636912,
            1.2146615192652754,
            -0.12522989184537767,
            0.11940096712568078,
            -0.35139770624725286,
            1.0242575796808182
          ],
          "checkpoint": {
            "predicted": [
              0.4917871825876663,
              0.5279395405078599
            ],
            "observed": [
              0.4917871825876663,
              0.5279395405078599
            ],
            "residual": 0,
            "unit": "Euclidean distance in normalized image x/y",
            "passed": true
          },
          "quality": "check-passed"
        },
        "points": [
          {
            "id": "TP01",
            "observed": [
              0.3002075126088375,
              0.36690788648282435
            ],
            "board": [
              0.20000000000000004,
              0.3
            ],
            "inside": true
          },
          {
            "id": "TP02",
            "observed": [
              0.5900493908462299,
              0.4404247612775765
            ],
            "board": [
              0.65,
              0.35
            ],
            "inside": true
          },
          {
            "id": "TP03",
            "observed": [
              0.5195703018145346,
              0.68397670283578
            ],
            "board": [
              0.5500000000000002,
              0.7500000000000001
            ],
            "inside": true
          }
        ],
        "limitations": [
          "Synthetic teaching model; no physical units or device instructions",
          "Fifth point is independent of fit; threshold 0.01 is illustrative",
          "Outside-board points are flagged, never clamped"
        ],
        "scenario": {
          "version": 1,
          "kind": "simulation",
          "anchors": [
            [
              0.15,
              0.12
            ],
            [
              0.86,
              0.2
            ],
            [
              0.77,
              0.86
            ],
            [
              0.22,
              0.77
            ]
          ],
          "checkpoint": {
            "board": [
              0.5,
              0.5
            ],
            "observed": [
              0.4917871825876663,
              0.5279395405078599
            ]
          },
          "points": [
            {
              "id": "TP01",
              "observed": [
                0.3002075126088375,
                0.36690788648282435
              ]
            },
            {
              "id": "TP02",
              "observed": [
                0.5900493908462299,
                0.4404247612775765
              ]
            },
            {
              "id": "TP03",
              "observed": [
                0.5195703018145346,
                0.68397670283578
              ]
            }
          ]
        }
      }
    },
    "sequence": {
      "data": {
        "version": 1,
        "kind": "simulation",
        "duration": 24,
        "rails": [
          {
            "id": "SYS_5V",
            "windows": {
              "vout": [
                1,
                4
              ],
              "pgood": [
                1,
                3
              ]
            },
            "waves": {
              "EN": [
                [
                  0,
                  0
                ],
                [
                  2,
                  1
                ]
              ],
              "VOUT": [
                [
                  0,
                  0
                ],
                [
                  5,
                  1
                ]
              ],
              "PGOOD": [
                [
                  0,
                  0
                ],
                [
                  7,
                  1
                ]
              ]
            }
          },
          {
            "id": "CORE_1V",
            "windows": {
              "vout": [
                1,
                4
              ],
              "pgood": [
                1,
                3
              ]
            },
            "waves": {
              "EN": [
                [
                  0,
                  0
                ],
                [
                  9,
                  1
                ]
              ],
              "VOUT": [
                [
                  0,
                  0
                ],
                [
                  12,
                  1
                ]
              ],
              "PGOOD": [
                [
                  0,
                  0
                ],
                [
                  14,
                  1
                ]
              ]
            }
          },
          {
            "id": "IO_3V3",
            "windows": {
              "vout": [
                1,
                4
              ],
              "pgood": [
                1,
                3
              ]
            },
            "waves": {
              "EN": [
                [
                  0,
                  0
                ],
                [
                  16,
                  1
                ]
              ],
              "VOUT": [
                [
                  0,
                  0
                ],
                [
                  19,
                  1
                ]
              ],
              "PGOOD": [
                [
                  0,
                  0
                ],
                [
                  21,
                  1
                ]
              ]
            }
          }
        ],
        "dependencies": [
          {
            "from": "SYS_5V",
            "to": "CORE_1V",
            "window": [
              1,
              4
            ]
          },
          {
            "from": "CORE_1V",
            "to": "IO_3V3",
            "window": [
              1,
              4
            ]
          }
        ]
      },
      "timeUnit": "ms",
      "boardId": "SYNTH-BOARD-01"
    },
    "evidence": {
      "boardId": "SYNTH-BOARD-01",
      "data": {
        "synthetic": true,
        "model": "RX 5600 XT",
        "board_id_present": true,
        "symptom": "no_display",
        "points": [
          {
            "point_number": 1,
            "rail": "core",
            "mode": "resistance",
            "normalized_status": "ok",
            "measurement": {
              "status": "ok",
              "mode": "resistance",
              "unit": "Ω",
              "value": "0.20",
              "resolution": "0.01",
              "limit": "20",
              "percent": "1",
              "counts": 2,
              "error": "0.022",
              "lower": "0.178",
              "upper": "0.222"
            },
            "probe_short": {
              "status": "ok",
              "mode": "resistance",
              "unit": "Ω",
              "value": "0.10",
              "resolution": "0.01",
              "limit": "20",
              "percent": "1",
              "counts": 2,
              "error": "0.021",
              "lower": "0.079",
              "upper": "0.121"
            },
            "baseline_interval_comparison": "distinguishable",
            "evidence_gaps": [
              "core_rail_identification",
              "board_revision_reference",
              "matched_comparison_evidence"
            ],
            "conclusion": "undetermined"
          },
          {
            "point_number": 2,
            "rail": "memory",
            "mode": "resistance",
            "normalized_status": "ok",
            "measurement": {
              "status": "ok",
              "mode": "resistance",
              "unit": "Ω",
              "value": "0.20",
              "resolution": "0.01",
              "limit": "20",
              "percent": "1",
              "counts": 2,
              "error": "0.022",
              "lower": "0.178",
              "upper": "0.222"
            },
            "probe_short": {
              "status": "ok",
              "mode": "resistance",
              "unit": "Ω",
              "value": "0.10",
              "resolution": "0.01",
              "limit": "20",
              "percent": "1",
              "counts": 2,
              "error": "0.021",
              "lower": "0.079",
              "upper": "0.121"
            },
            "baseline_interval_comparison": "distinguishable",
            "evidence_gaps": [
              "memory_rail_identification",
              "memory_configuration",
              "matched_comparison_evidence"
            ],
            "conclusion": "undetermined"
          },
          {
            "point_number": 3,
            "rail": "unknown",
            "mode": "unknown",
            "normalized_status": "open_or_overrange",
            "measurement": {
              "status": "review",
              "reason": "unknown_mode"
            },
            "probe_short": {
              "status": "review",
              "reason": "missing_probe_short"
            },
            "baseline_interval_comparison": "review",
            "evidence_gaps": [
              "rail_identification",
              "board_revision_reference",
              "matched_comparison_evidence",
              "resistance_mode_unconfirmed",
              "probe_baseline_unresolved",
              "reading_unresolved"
            ],
            "conclusion": "undetermined"
          }
        ],
        "counterexamples": [
          {
            "scenario": "same_low_reading_different_rails",
            "finding": "Equal readings alone do not establish either a short or a healthy rail."
          },
          {
            "scenario": "probe_baseline_overlaps_reading",
            "finding": "Overlapping intervals do not establish a short; baseline and measurement remain uncertain."
          },
          {
            "scenario": "ol_reading",
            "finding": "OL can mean open or overrange and is not zero ohms."
          }
        ],
        "scope": "Synthetic data review only; no physical measurements or repair verdict."
      }
    },
    "links": [
      {
        "evidenceRail": "core",
        "coordinatesConfirmed": true,
        "rail": "CORE_1V",
        "timeMs": 12,
        "pointId": "TP01",
        "evidenceNumber": 1,
        "signal": "VOUT"
      },
      {
        "evidenceRail": "memory",
        "coordinatesConfirmed": true,
        "rail": "IO_3V3",
        "timeMs": 19,
        "pointId": "TP02",
        "evidenceNumber": 2,
        "signal": "VOUT"
      }
    ]
  },
  "kind": "simulation"
};
