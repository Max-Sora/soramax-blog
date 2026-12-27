export default {
  "schema": "rentscope.move-request.v1",
  "currency": "USD",
  "input": {
    "schema": "rentscope.moving-groups.v1",
    "data_status": "synthetic",
    "jobs": [
      {
        "id": "requestA",
        "evidence": "synthetic",
        "window": {
          "start": "2028-03-01T08:00:00Z",
          "end": "2028-03-01T12:00:00Z"
        },
        "items": [
          {
            "id": "boxA",
            "volume": 3,
            "weight": 30,
            "minutes": 10,
            "evidence": "synthetic"
          },
          {
            "id": "boxB",
            "volume": 2,
            "weight": 20,
            "minutes": 10,
            "evidence": "synthetic"
          }
        ]
      },
      {
        "id": "requestB",
        "evidence": "synthetic",
        "window": {
          "start": "2028-03-01T09:00:00Z",
          "end": "2028-03-01T11:00:00Z"
        },
        "items": [
          {
            "id": "boxC",
            "volume": 2,
            "weight": 40,
            "minutes": 10,
            "evidence": "synthetic"
          }
        ]
      },
      {
        "id": "requestC",
        "evidence": "synthetic",
        "window": {
          "start": "2028-03-01T13:00:00Z",
          "end": "2028-03-01T16:00:00Z"
        },
        "items": [
          {
            "id": "boxD",
            "volume": 5,
            "weight": 50,
            "minutes": 10,
            "evidence": "synthetic"
          }
        ]
      }
    ],
    "vehicles": [
      {
        "id": "truckA",
        "evidence": "synthetic",
        "volume": 7,
        "weight": 200,
        "setup_minutes": 20,
        "fixed_cents": 10001,
        "minute_cents": 10,
        "window": {
          "start": "2028-03-01T08:00:00Z",
          "end": "2028-03-01T17:00:00Z"
        }
      },
      {
        "id": "truckB",
        "evidence": "synthetic",
        "volume": 6,
        "weight": 200,
        "setup_minutes": 20,
        "fixed_cents": 7001,
        "minute_cents": 10,
        "window": {
          "start": "2028-03-01T08:00:00Z",
          "end": "2028-03-01T17:00:00Z"
        }
      }
    ]
  },
  "calendar": {
    "leases": [],
    "moves": [
      {
        "date": "2028-03-01",
        "cents": 18000
      }
    ]
  }
};
