const categories = [
  [
    "pantry",
    "السمن والزيوت والخل",
    "olive"
  ],
  [
    "spread",
    "الإسبريدات والطحينة",
    "peanut"
  ],
  [
    "honey",
    "العسل ومنتجات الخلية",
    "honey-citrus-offer"
  ],
  [
    "nuts",
    "التمور والمكسرات",
    "category-nuts-assortment"
  ],
  [
    "seeds",
    "البذور والألياف",
    "sku-50"
  ],
  [
    "flour",
    "الدقيق والشوفان",
    "sku-65"
  ],
  [
    "herbs",
    "المنتجات الطبيعية والأعشاب",
    "sku-68"
  ],
  [
    "sweeteners",
    "المحليات والكاكاو",
    "sku-76"
  ],
  [
    "spices",
    "التوابل والأملاح",
    "sku-92"
  ],
  [
    "natural-oils",
    "الزيوت الطبيعية",
    "sku-94"
  ],
  [
    "bundles",
    "الباكدجات",
    "breakfast"
  ]
];

const products = [
  {
    "id": "sku-1",
    "name": "سمنة بلدي",
    "category": "pantry",
    "image": "pack-1",
    "options": [
      [
        "٥٠٠ جم",
        480,
        500,
        1,
        null
      ]
    ],
    "allergen": "يحتوي على مكونات ألبان."
  },
  {
    "id": "olive",
    "name": "زيت زيتون عرايشي زجاج",
    "category": "pantry",
    "image": "olive",
    "options": [
      [
        "٢٥٠ مل",
        199,
        null,
        2,
        null
      ],
      [
        "٥٠٠ مل",
        349,
        null,
        3,
        "pack-3"
      ],
      [
        "١ لتر",
        639,
        null,
        4,
        "pack-4"
      ]
    ]
  },
  {
    "id": "sku-5",
    "name": "زيت زيتون عرايشي بلاستيك",
    "category": "pantry",
    "image": null,
    "options": [
      [
        "٢٥٠ مل",
        189,
        null,
        5,
        null
      ],
      [
        "٥٠٠ مل",
        319,
        null,
        6,
        null
      ],
      [
        "١ لتر",
        610,
        null,
        7,
        null
      ]
    ]
  },
  {
    "id": "sku-8",
    "name": "دقة زعتر",
    "category": "pantry",
    "image": "pack-8",
    "options": [
      [
        "٣٦٠ جم",
        160,
        360,
        8,
        null
      ]
    ]
  },
  {
    "id": "sku-9",
    "name": "خل تفاح زجاج",
    "category": "pantry",
    "image": "sku-9",
    "options": [
      [
        "٢٥٠ مل",
        135,
        null,
        9,
        "catalog-pack-9"
      ],
      [
        "٥٠٠ مل",
        210,
        null,
        10,
        "catalog-pack-10"
      ]
    ]
  },
  {
    "id": "sku-11",
    "name": "خل تفاح بلاستيك",
    "category": "pantry",
    "image": null,
    "options": [
      [
        "٣٠٠ مل",
        145,
        null,
        12,
        null
      ],
      [
        "٥٠٠ مل",
        199,
        null,
        11,
        "catalog-pack-11"
      ]
    ]
  },
  {
    "id": "sku-13",
    "name": "خل ثوم زجاج",
    "category": "pantry",
    "image": null,
    "options": [
      [
        "٢٥٠ مل",
        125,
        null,
        14,
        null
      ],
      [
        "٥٠٠ مل",
        199,
        null,
        13,
        "catalog-pack-13"
      ]
    ]
  },
  {
    "id": "sku-15",
    "name": "خل عنب زجاج",
    "category": "pantry",
    "image": "sku-15",
    "options": [
      [
        "٢٥٠ مل",
        135,
        null,
        16,
        "catalog-pack-16"
      ],
      [
        "٥٠٠ مل",
        210,
        null,
        15,
        "catalog-pack-15"
      ]
    ]
  },
  {
    "id": "sku-17",
    "name": "سبريد شوكولاتة دارك سادة",
    "category": "spread",
    "image": null,
    "options": [
      [
        "٣٥٠ جم",
        250,
        350,
        17,
        null
      ]
    ]
  },
  {
    "id": "sku-18",
    "name": "سبريد كابتشينو",
    "category": "spread",
    "image": "pack-18",
    "options": [
      [
        "٢٠٠ جم",
        150,
        200,
        18,
        null
      ]
    ]
  },
  {
    "id": "sku-19",
    "name": "سبريد قهوة دارك",
    "category": "spread",
    "image": null,
    "options": [
      [
        "٢٠٠ جم",
        150,
        200,
        19,
        null
      ]
    ]
  },
  {
    "id": "sku-20",
    "name": "بديل النوتيلا الصحي",
    "category": "spread",
    "image": null,
    "options": [
      [
        "٣٥٠ جم",
        250,
        350,
        20,
        null
      ]
    ]
  },
  {
    "id": "peanut",
    "name": "زبدة فول سوداني كريمي",
    "category": "spread",
    "image": "pack-21",
    "options": [
      [
        "٢٠٠ جم",
        130,
        200,
        21,
        null
      ]
    ],
    "allergen": "يحتوي على فول سوداني."
  },
  {
    "id": "sku-22",
    "name": "زبدة فول سوداني بالشوكولاتة",
    "category": "spread",
    "image": "pack-22",
    "options": [
      [
        "٢٠٠ جم",
        140,
        200,
        22,
        null
      ]
    ],
    "allergen": "يحتوي على فول سوداني."
  },
  {
    "id": "sku-23",
    "name": "طحينة سمسم خام",
    "category": "spread",
    "image": "sku-23",
    "options": [
      [
        "٣٥٠ جم",
        130,
        350,
        23,
        "pack-23"
      ],
      [
        "٧٥٠ جم",
        250,
        750,
        24,
        "tahini-750"
      ]
    ],
    "allergen": "يحتوي على سمسم."
  },
  {
    "id": "sku-25",
    "name": "شمع العسل / لقمة الخلية",
    "category": "honey",
    "image": null,
    "options": [
      [
        "٥٠٠ جم",
        169,
        500,
        25,
        null
      ]
    ]
  },
  {
    "id": "sku-26",
    "name": "عسل السدر",
    "category": "honey",
    "image": null,
    "options": [
      [
        "٢٥٠ جم",
        380,
        250,
        27,
        null
      ],
      [
        "٥٠٠ جم",
        699,
        500,
        26,
        null
      ]
    ]
  },
  {
    "id": "sku-28",
    "name": "عسل البردقوش",
    "category": "honey",
    "image": null,
    "options": [
      [
        "٣٠٠ جم",
        110,
        300,
        29,
        null
      ],
      [
        "٦٠٠ جم",
        190,
        600,
        28,
        "pack-28"
      ]
    ]
  },
  {
    "id": "clover",
    "name": "عسل زهرة البرسيم",
    "category": "honey",
    "image": null,
    "options": [
      [
        "٦٠٠ جم",
        160,
        600,
        31,
        "pack-31"
      ],
      [
        "١ كجم",
        299,
        1000,
        30,
        "pack-30"
      ]
    ]
  },
  {
    "id": "citrus",
    "name": "عسل الموالح",
    "category": "honey",
    "image": null,
    "options": [
      [
        "٦٠٠ جم",
        180,
        600,
        33,
        "honey-citrus-offer"
      ],
      [
        "١ كجم",
        319,
        1000,
        32,
        "pack-32"
      ]
    ]
  },
  {
    "id": "sku-34",
    "name": "عسل الأعشاب الجبلي",
    "category": "honey",
    "image": null,
    "options": [
      [
        "٦٠٠ جم",
        199,
        600,
        35,
        "pack-35"
      ],
      [
        "١ كجم",
        349,
        1000,
        34,
        "pack-34"
      ]
    ]
  },
  {
    "id": "sku-36",
    "name": "عسل حبة البركة",
    "category": "honey",
    "image": null,
    "options": [
      [
        "٦٠٠ جم",
        180,
        600,
        37,
        "pack-37"
      ],
      [
        "١ كجم",
        319,
        1000,
        36,
        "pack-36"
      ]
    ]
  },
  {
    "id": "dates",
    "name": "تمر القصيم الرطب الملكي",
    "category": "nuts",
    "image": null,
    "options": [
      [
        "٥٠٠ جم",
        135,
        500,
        39,
        null
      ],
      [
        "١ كجم",
        250,
        1000,
        38,
        null
      ]
    ]
  },
  {
    "id": "sku-40",
    "name": "عين جمل جامبو",
    "category": "nuts",
    "image": "sku-40",
    "options": [
      [
        "١٠٠ جم",
        139,
        100,
        41,
        null
      ],
      [
        "٢٥٠ جم",
        279,
        250,
        40,
        null
      ]
    ],
    "allergen": "يحتوي على عين جمل."
  },
  {
    "id": "almonds",
    "name": "لوز محمص",
    "category": "nuts",
    "image": "almonds",
    "options": [
      [
        "١٠٠ جم",
        139,
        100,
        43,
        null
      ],
      [
        "٢٥٠ جم",
        279,
        250,
        42,
        null
      ]
    ],
    "allergen": "يحتوي على لوز."
  },
  {
    "id": "sku-44",
    "name": "كاجو محمص مملح",
    "category": "nuts",
    "image": "sku-44",
    "options": [
      [
        "١٠٠ جم",
        155,
        100,
        45,
        null
      ],
      [
        "٢٥٠ جم",
        309,
        250,
        44,
        null
      ]
    ],
    "allergen": "يحتوي على كاجو."
  },
  {
    "id": "sku-46",
    "name": "فستق محمص مملح",
    "category": "nuts",
    "image": "sku-46",
    "options": [
      [
        "١٠٠ جم",
        175,
        100,
        47,
        null
      ],
      [
        "٢٥٠ جم",
        359,
        250,
        46,
        null
      ]
    ],
    "allergen": "يحتوي على فستق."
  },
  {
    "id": "nuts",
    "name": "مكسرات مشكلة",
    "category": "nuts",
    "image": "nuts",
    "options": [
      [
        "١٠٠ جم",
        159,
        100,
        49,
        null
      ],
      [
        "٢٥٠ جم",
        319,
        250,
        48,
        null
      ]
    ],
    "allergen": "يحتوي على مكسرات."
  },
  {
    "id": "sku-50",
    "name": "ميكس البذور",
    "category": "seeds",
    "image": "sku-50",
    "options": [
      [
        "١٨٠ جم",
        140,
        180,
        51,
        "pack-51"
      ],
      [
        "٣٨٠ جم",
        260,
        380,
        50,
        "pack-50"
      ]
    ]
  },
  {
    "id": "sku-52",
    "name": "بذور اليقطين",
    "category": "seeds",
    "image": "sku-52",
    "options": [
      [
        "١٧٠ جم",
        160,
        170,
        53,
        "sku-53"
      ],
      [
        "٣٥٠ جم",
        290,
        350,
        52,
        "sku-52"
      ]
    ]
  },
  {
    "id": "sku-54",
    "name": "بذور دوار الشمس",
    "category": "seeds",
    "image": "sku-54",
    "options": [
      [
        "١٥٠ جم",
        110,
        150,
        55,
        "sku-55"
      ],
      [
        "٣٠٠ جم",
        190,
        300,
        54,
        "sku-54"
      ]
    ]
  },
  {
    "id": "sku-56",
    "name": "بذور الشيا",
    "category": "seeds",
    "image": "sku-56",
    "options": [
      [
        "١٨٠ جم",
        120,
        180,
        56,
        null
      ]
    ]
  },
  {
    "id": "sku-57",
    "name": "بذور الكتان",
    "category": "seeds",
    "image": "sku-57",
    "options": [
      [
        "١٨٠ جم",
        60,
        180,
        58,
        "sku-58"
      ],
      [
        "٣٥٠ جم",
        99,
        350,
        57,
        "sku-57"
      ]
    ]
  },
  {
    "id": "sku-59",
    "name": "صمغ عربي",
    "category": "seeds",
    "image": "sku-59",
    "options": [
      [
        "٢٠٠ جم",
        199,
        200,
        59,
        null
      ]
    ]
  },
  {
    "id": "sku-60",
    "name": "قشور السيليوم",
    "category": "seeds",
    "image": "pack-60",
    "options": [
      [
        "١٠٠ جم",
        240,
        100,
        60,
        null
      ]
    ]
  },
  {
    "id": "sku-61",
    "name": "دقيق اللوز",
    "category": "flour",
    "image": "pack-61",
    "options": [
      [
        "٥٠٠ جم",
        230,
        500,
        61,
        null
      ]
    ],
    "allergen": "يحتوي على لوز."
  },
  {
    "id": "sku-62",
    "name": "دقيق شعير (تلبينة)",
    "category": "flour",
    "image": "sku-62",
    "options": [
      [
        "١٢٥ جم",
        70,
        125,
        63,
        null
      ],
      [
        "٢٥٠ جم",
        130,
        250,
        62,
        null
      ]
    ],
    "allergen": "يحتوي على شعير."
  },
  {
    "id": "sku-64",
    "name": "دقيق جوز الهند",
    "category": "flour",
    "image": "pack-64",
    "options": [
      [
        "٥٠٠ جم",
        120,
        500,
        64,
        null
      ]
    ]
  },
  {
    "id": "sku-65",
    "name": "شوفان كامل الحبة",
    "category": "flour",
    "image": "pack-65",
    "options": [
      [
        "٥٠٠ جم",
        100,
        500,
        65,
        null
      ]
    ]
  },
  {
    "id": "sku-66",
    "name": "دقيق الشوفان",
    "category": "flour",
    "image": "pack-66",
    "options": [
      [
        "٥٠٠ جم",
        110,
        500,
        66,
        null
      ]
    ]
  },
  {
    "id": "sku-68",
    "name": "شاي الأنوثة",
    "category": "herbs",
    "image": "sku-68",
    "options": [
      [
        "٣٠٠ مل",
        130,
        null,
        68,
        null
      ]
    ]
  },
  {
    "id": "sku-69",
    "name": "مورينجا",
    "category": "herbs",
    "image": null,
    "options": [
      [
        "١٢٥ جم",
        90,
        125,
        69,
        null
      ]
    ]
  },
  {
    "id": "sku-70",
    "name": "أشواجندا",
    "category": "herbs",
    "image": "pack-70",
    "options": [
      [
        "١١٠ جم",
        180,
        110,
        70,
        null
      ]
    ]
  },
  {
    "id": "sku-71",
    "name": "قسط هندي",
    "category": "herbs",
    "image": "sku-71",
    "options": [
      [
        "١٠٠ جم",
        140,
        100,
        71,
        null
      ]
    ]
  },
  {
    "id": "sku-72",
    "name": "سدر مطحون",
    "category": "herbs",
    "image": "sku-72",
    "options": [
      [
        "١٢٥ جم",
        80,
        125,
        73,
        null
      ],
      [
        "٢٥٠ جم",
        140,
        250,
        72,
        null
      ]
    ]
  },
  {
    "id": "sku-74",
    "name": "زعتر عرايشي",
    "category": "herbs",
    "image": "sku-74",
    "options": [
      [
        "٣٦٠ جم",
        70,
        360,
        74,
        null
      ]
    ]
  },
  {
    "id": "sku-75",
    "name": "جينكو بيلوبا",
    "category": "herbs",
    "image": "sku-75",
    "options": [
      [
        "١٠٠ جم",
        160,
        100,
        75,
        null
      ]
    ]
  },
  {
    "id": "sku-76",
    "name": "سكر استيفيا",
    "category": "sweeteners",
    "image": "sku-76",
    "options": [
      [
        "٢٥٠ جم",
        210,
        250,
        76,
        null
      ]
    ]
  },
  {
    "id": "sku-77",
    "name": "بودرة تمر",
    "category": "sweeteners",
    "image": null,
    "options": [
      [
        "١٨٠ جم",
        100,
        180,
        77,
        null
      ]
    ]
  },
  {
    "id": "sku-78",
    "name": "كاكاو طبيعي فاتح",
    "category": "sweeteners",
    "image": null,
    "options": [
      [
        "١٠٠ جم",
        140,
        100,
        78,
        null
      ]
    ]
  },
  {
    "id": "sku-79",
    "name": "كاكاو طبيعي غامق",
    "category": "sweeteners",
    "image": "pack-79-dark-cocoa",
    "options": [
      [
        "١٠٠ جم",
        140,
        100,
        79,
        null
      ]
    ]
  },
  {
    "id": "sku-80",
    "name": "قرفة",
    "category": "spices",
    "image": "sku-80",
    "options": [
      [
        "٧٥ جم",
        60,
        75,
        80,
        null
      ]
    ],
    "imageNote": "صورة العبوة من عرض التوابل."
  },
  {
    "id": "sku-81",
    "name": "كاري",
    "category": "spices",
    "image": "sku-81",
    "options": [
      [
        "٨٥ جم",
        60,
        85,
        81,
        null
      ]
    ],
    "imageNote": "صورة العبوة من عرض التوابل."
  },
  {
    "id": "sku-82",
    "name": "كمون",
    "category": "spices",
    "image": "sku-82",
    "options": [
      [
        "٧٥ جم",
        80,
        75,
        82,
        null
      ]
    ],
    "imageNote": "صورة العبوة من عرض التوابل."
  },
  {
    "id": "sku-83",
    "name": "كركم عالي الجودة",
    "category": "spices",
    "image": "sku-83",
    "options": [
      [
        "١٠٠ جم",
        65,
        100,
        83,
        null
      ]
    ],
    "imageNote": "صورة العبوة من عرض التوابل."
  },
  {
    "id": "sku-84",
    "name": "شطة أسواني",
    "category": "spices",
    "image": "sku-84",
    "options": [
      [
        "٦٠ جم",
        60,
        60,
        84,
        null
      ]
    ],
    "imageNote": "صورة العبوة من عرض التوابل."
  },
  {
    "id": "sku-85",
    "name": "فلفل أسود",
    "category": "spices",
    "image": "sku-85",
    "options": [
      [
        "٨٠ جم",
        99,
        80,
        85,
        null
      ]
    ],
    "imageNote": "صورة العبوة من عرض التوابل."
  },
  {
    "id": "sku-86",
    "name": "كزبرة",
    "category": "spices",
    "image": "sku-86",
    "options": [
      [
        "٦٥ جم",
        50,
        65,
        86,
        null
      ]
    ],
    "imageNote": "صورة العبوة من عرض التوابل."
  },
  {
    "id": "sku-87",
    "name": "زنجبيل",
    "category": "spices",
    "image": null,
    "options": [
      [
        "٦٠ جم",
        60,
        60,
        87,
        null
      ]
    ]
  },
  {
    "id": "sku-88",
    "name": "حبهان بودر عالي الجودة",
    "category": "spices",
    "image": "pack-88",
    "options": [
      [
        "٣٠ جم",
        130,
        30,
        88,
        null
      ]
    ]
  },
  {
    "id": "sku-89",
    "name": "ملح بحري طبيعي خشن",
    "category": "spices",
    "image": null,
    "options": [
      [
        "٥٠٠ جم",
        45,
        500,
        89,
        null
      ]
    ]
  },
  {
    "id": "sku-90",
    "name": "ملح بحري طبيعي ناعم",
    "category": "spices",
    "image": null,
    "options": [
      [
        "٥٠٠ جم",
        50,
        500,
        90,
        null
      ]
    ]
  },
  {
    "id": "sku-91",
    "name": "ملح هيمالايا طبيعي خشن",
    "category": "spices",
    "image": null,
    "options": [
      [
        "٥٠٠ جم",
        70,
        500,
        91,
        null
      ]
    ]
  },
  {
    "id": "sku-92",
    "name": "ملح هيمالايا طبيعي ناعم",
    "category": "spices",
    "image": "sku-92",
    "options": [
      [
        "٥٠٠ جم",
        80,
        500,
        92,
        null
      ]
    ]
  },
  {
    "id": "sku-93",
    "name": "زيت جوز الهند ١٢٥ مل",
    "category": "natural-oils",
    "image": "sku-93",
    "options": [
      [
        "١٢٥ مل",
        190,
        null,
        93,
        null
      ]
    ]
  },
  {
    "id": "sku-94",
    "name": "زيت السعد",
    "category": "natural-oils",
    "image": "sku-94",
    "options": [
      [
        "٥٠ مل",
        180,
        null,
        94,
        null
      ]
    ]
  },
  {
    "id": "sku-95",
    "name": "زيت جوز الهند معصور على البارد ٢٥٠ مل",
    "category": "natural-oils",
    "image": null,
    "options": [
      [
        "٢٥٠ مل",
        349,
        null,
        95,
        null
      ]
    ]
  },
  {
    "id": "breakfast",
    "category": "bundles",
    "image": "breakfast",
    "name": "باكدج فطار الهنا",
    "description": "شوفان ٥٠٠ جم، زبدة فول سوداني كريمي ٢٠٠ جم، عسل الموالح ٦٠٠ جم، وقرفة ٧٥ جم. إجمالي الأصناف منفردة ٤٧٠ جنيه.",
    "allergen": "يحتوي على فول سوداني.",
    "options": [
      [
        "٤ منتجات",
        429,
        1375,
        null,
        null
      ]
    ]
  }
];

// Source SKUs are in the same order as the contents printed on the offer cards.
const honeyOffers = [
  {
    id: "honey-offer-duo",
    name: "الاتنين اللي ما بنستغناش عنهم",
    description: "عسل برسيم ١ كجم + عسل موالح ١ كجم.",
    components: [30, 32],
    options: [["عبوتين · ٢ كجم", 569, 2000, null, null]]
  },
  {
    id: "honey-offer-five",
    name: "الخير كله في بيتك",
    description: "برسيم، موالح، حبة البركة، أعشاب جبلي وبردقوش · ٦٠٠ جم من كل نوع.",
    components: [31, 33, 37, 35, 28],
    options: [["٥ عبوات · ٣ كجم", 799, 3000, null, null]]
  },
  {
    id: "honey-offer-kings",
    name: "ملوك العسل",
    description: "عسل سدر ٥٠٠ جم + عسل أعشاب جبلي ٦٠٠ جم + عسل بردقوش ٦٠٠ جم.",
    components: [26, 35, 28],
    options: [["٣ عبوات · ١٫٧ كجم", 999, 1700, null, null]]
  }
];

for (const offer of honeyOffers) {
  offer.category = "bundles";
  offer.image = offer.id;
  products.push(offer);
}
