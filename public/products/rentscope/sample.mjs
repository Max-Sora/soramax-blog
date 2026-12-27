export default {
  "listings": [
    {
      "id": "synthetic-a",
      "source": "迁移测试样例（合成）",
      "sourceUrl": "",
      "providerId": "synthetic-a",
      "title": "合成甲整租",
      "address": "未提供",
      "city": "Irvine",
      "state": "CA",
      "zip": "92617",
      "coordinates": {
        "lat": 33.6405,
        "lng": -117.8413
      },
      "rent": 2000,
      "priceUnit": "month",
      "bedrooms": 1,
      "bathrooms": 1,
      "propertyType": "Room",
      "leaseTerm": "9 months",
      "utilities": null,
      "parking": 0,
      "deposit": 1000,
      "availability": "测试记录，不可联系",
      "lastVerified": "2026-12-25",
      "dataStatus": "user_submitted",
      "licenseStatus": "Synthetic example; not a real listing",
      "tags": [
        "USER_ADDED"
      ],
      "sourceNote": "可运行的原格式样例。所有价格都是测试输入，非真实房源或市场数据。",
      "meta": {
        "sourceKind": "manual",
        "verification": "user",
        "submittedAt": "2026-12-25T12:00:00.000Z",
        "observedAt": "2026-12-25T12:00:00.000Z",
        "locationPrecision": "search_area",
        "notes": "测试示例，不是现实房源。"
      }
    },
    {
      "id": "synthetic-b",
      "source": "迁移测试样例（合成）",
      "sourceUrl": "",
      "providerId": "synthetic-b",
      "title": "合成乙床位",
      "address": "未提供",
      "city": "Irvine",
      "state": "CA",
      "zip": "92617",
      "coordinates": {
        "lat": 33.6405,
        "lng": -117.8413
      },
      "rent": 1100,
      "priceUnit": "bed",
      "bedrooms": 1,
      "bathrooms": 1,
      "propertyType": "Room",
      "leaseTerm": "9 months",
      "utilities": 80,
      "parking": null,
      "deposit": null,
      "availability": "测试记录，不可联系",
      "lastVerified": "2026-12-25",
      "dataStatus": "user_submitted",
      "licenseStatus": "Synthetic example; not a real listing",
      "tags": [
        "USER_ADDED"
      ],
      "sourceNote": "可运行的原格式样例。所有价格都是测试输入，非真实房源或市场数据。",
      "meta": {
        "sourceKind": "manual",
        "verification": "user",
        "submittedAt": "2026-12-25T12:00:00.000Z",
        "observedAt": "2026-12-25T12:00:00.000Z",
        "locationPrecision": "search_area",
        "notes": "测试示例，不是现实房源。"
      }
    }
  ],
  "config": {
    "currency": "USD",
    "acknowledged": true,
    "items": [
      {
        "listingId": "synthetic-a",
        "months": 9,
        "people": 2
      },
      {
        "listingId": "synthetic-b",
        "months": 7,
        "people": 1
      }
    ],
    "settings": {
      "utilities": [
        0,
        200
      ],
      "parking": [
        0,
        150
      ],
      "deposit": [
        0,
        2000
      ],
      "transport": [
        0,
        150
      ],
      "oneTimeFees": [
        0,
        250
      ],
      "refund": 1
    },
    "plan": {
      "leases": [
        {
          "listingId": "synthetic-a",
          "start": "2028-01-20",
          "end": "2028-03-10",
          "people": 2,
          "shareIndex": 0,
          "refundBps": 8000,
          "refundDelayDays": 30,
          "billing": "actual-days",
          "unknown": {
            "utilitiesCents": 10000
          },
          "extrasMonthlyCents": 0,
          "oneTimeCents": 5000,
          "coupons": [
            {
              "month": "2028-02",
              "type": "percent",
              "value": 1000
            }
          ]
        },
        {
          "listingId": "synthetic-b",
          "start": "2028-03-01",
          "end": "2028-05-15",
          "people": 1,
          "shareIndex": 0,
          "refundBps": 10000,
          "refundDelayDays": 20,
          "billing": "actual-days",
          "unknown": {
            "parkingCents": 5000,
            "depositCents": 50000
          },
          "extrasMonthlyCents": 0,
          "oneTimeCents": 0,
          "coupons": [
            {
              "month": "2028-03",
              "type": "fixed",
              "value": 15000
            },
            {
              "month": "2028-04",
              "type": "free-month",
              "value": 0
            }
          ]
        }
      ],
      "moves": [
        {
          "date": "2028-03-01",
          "cents": 18000
        }
      ]
    }
  }
};
