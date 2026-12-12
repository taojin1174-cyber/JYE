// 由 scripts/sync-guanwu.mjs 从「观物研创」最新快照生成，请勿手改。
// 重新同步：npm run guanwu:sync
export const guanwuSnapshot = {
  "base_date": "2026-12-12",
  "generated_at": "2026-12-12 21:55:52",
  "window": {
    "base_date": "2026-12-12",
    "window": {
      "start": "2027-02-10",
      "end": "2027-03-12",
      "d_min": 60,
      "d_max": 90,
      "span_days": 30
    },
    "season": "冬末春初→春季",
    "flavor_shift": {
      "春季": "清爽、少油、鲜咸、春菜（笋/荠菜/香椿）搭配",
      "夏季": "冷吃、酸辣、低脂、即食",
      "秋季": "酱香、卤味、贴秋膘、家庭装",
      "冬季": "浓油赤酱、汤羹、高热量、礼盒",
      "冬末春初": "节后解腻 + 时令春菜并存，两套叙事不可混用"
    },
    "occasions": [
      {
        "id": "post_spring_festival",
        "name": "节后复工淡季",
        "anchor_date": "2027-02-07",
        "sell_start": "2027-02-07",
        "sell_end": "2027-03-03",
        "latest_start": "2026-12-14",
        "min_lead_days": 55,
        "days_left": 2,
        "status": "tight",
        "scenes": [
          "复工带饭",
          "一人食",
          "轻负担",
          "清库存"
        ],
        "pork_fit": [
          "小份量碗装",
          "低脂瘦肉",
          "快复热盖饭",
          "汤羹"
        ],
        "caution": "家宴大菜需求断崖，不要延续年菜逻辑",
        "flavor": "清爽、少油、小份",
        "overlap_days": 22
      },
      {
        "id": "lantern_festival",
        "name": "元宵节",
        "anchor_date": "2027-02-20",
        "sell_start": "2027-02-13",
        "sell_end": "2027-02-21",
        "latest_start": "2026-12-20",
        "min_lead_days": 55,
        "days_left": 8,
        "status": "tight",
        "scenes": [
          "团圆小聚",
          "咸味配菜"
        ],
        "pork_fit": [
          "小份硬菜",
          "卤味"
        ],
        "caution": "窗口短，只适合已有产线延伸款",
        "flavor": "咸鲜、小份",
        "overlap_days": 9
      },
      {
        "id": "school_open",
        "name": "开学季",
        "anchor_date": "2027-03-01",
        "sell_start": "2027-02-19",
        "sell_end": "2027-03-11",
        "latest_start": "2026-12-26",
        "min_lead_days": 55,
        "days_left": 14,
        "status": "tight",
        "scenes": [
          "学生早餐",
          "儿童便当",
          "家长囤货"
        ],
        "pork_fit": [
          "猪肉饼",
          "小酥肉",
          "肉肠",
          "微波饭"
        ],
        "caution": "儿童线需营养标签与钠含量控制",
        "flavor": "少辣、偏甜、易咀嚼",
        "overlap_days": 21
      },
      {
        "id": "spring_outing",
        "name": "春季踏青",
        "anchor_date": "2027-03-21",
        "sell_start": "2027-03-07",
        "sell_end": "2027-04-04",
        "latest_start": "2027-01-11",
        "min_lead_days": 55,
        "days_left": 30,
        "status": "feasible",
        "scenes": [
          "露营",
          "野餐",
          "便携即食"
        ],
        "pork_fit": [
          "自热",
          "常温软包",
          "手撕猪肉",
          "冷吃"
        ],
        "caution": "常温软包需高温杀菌，口感损失需工艺补偿",
        "flavor": "便携、免加热、冷吃友好",
        "overlap_days": 6
      }
    ],
    "missed": [],
    "gate": {
      "global_min_lead_days": 55,
      "tight_threshold_days": 21
    },
    "counts": {
      "feasible": 1,
      "tight": 3,
      "missed": 0
    }
  },
  "stats": {
    "total": 1158,
    "by_source": {
      "social": 26,
      "manual": 16,
      "rss": 1116
    },
    "warnings": [],
    "matched": 140,
    "noise": 4,
    "heat_total": 1129,
    "heat_platforms": 11,
    "sources": [
      {
        "source": "probe_weibo_search",
        "ok": false,
        "status": null,
        "count": 0,
        "sample": [],
        "note": "异常 JSONDecodeError: Expecting value: line 1 column 1 (char 0)"
      },
      {
        "source": "小红书网页搜索",
        "ok": false,
        "status": 200,
        "count": 0,
        "sample": [],
        "note": "需 x-s 签名与登录态，纯 requests 不可用"
      },
      {
        "source": "抖音热榜",
        "ok": true,
        "status": 200,
        "count": 49,
        "sample": [],
        "note": ""
      },
      {
        "source": "知乎热榜",
        "ok": true,
        "status": 200,
        "count": 30,
        "sample": [
          "广电总局部署微短剧专项治理，大幅降低「霸总」「重生」「逆袭」「甜宠」等内容占比，释放了什么信号？",
          "如何看待V2EX爆出阿里云官方CLI在服务端返回一段伪装成报错的提示词注入诱导AI上报用户隐私信息？",
          "华为给鸿蒙 6 万员工加工资，并授予鸿蒙团队集体大功连，对此你怎么看？"
        ],
        "note": ""
      },
      {
        "source": "B站热搜",
        "ok": true,
        "status": 200,
        "count": 50,
        "sample": [
          "习近平和彭丽媛同金正恩夫妇茶叙",
          "中餐为什么能申遗成功",
          "中国人形机器兵首次亮相"
        ],
        "note": ""
      },
      {
        "source": "百度热搜",
        "ok": true,
        "status": 200,
        "count": 1,
        "sample": [],
        "note": ""
      },
      {
        "source": "值得买搜索",
        "ok": false,
        "status": 202,
        "count": 0,
        "sample": [],
        "note": ""
      }
    ],
    "source_ok": 4,
    "source_total": 7,
    "pain": {
      "records_in": 1158,
      "dropped_noise": 5,
      "dropped_commercial": 0,
      "dropped_brand": 0,
      "dropped_stale": 25,
      "sents_scanned": 1203,
      "logical_mentions": 32,
      "dedup_snippets": 2,
      "window_days": 90,
      "clusters": 6,
      "clusters_promoted": 5
    },
    "platform_detail": {
      "platforms": [
        "weibo"
      ],
      "detail": {
        "xhs": {
          "contents": 0,
          "comments": 0,
          "path": "E:\\W工作区\\JYE-发布副本\\guanwu\\vendor\\MediaCrawler\\data\\xhs\\json",
          "exists": false
        },
        "weibo": {
          "contents": 1,
          "comments": 1,
          "path": "E:\\W工作区\\JYE-发布副本\\guanwu\\vendor\\MediaCrawler\\data\\weibo\\json",
          "exists": true
        },
        "douyin": {
          "contents": 0,
          "comments": 0,
          "path": "E:\\W工作区\\JYE-发布副本\\guanwu\\vendor\\MediaCrawler\\data\\douyin\\json",
          "exists": false
        },
        "kuaishou": {
          "contents": 0,
          "comments": 0,
          "path": "E:\\W工作区\\JYE-发布副本\\guanwu\\vendor\\MediaCrawler\\data\\kuaishou\\json",
          "exists": false
        },
        "bilibili": {
          "contents": 0,
          "comments": 0,
          "path": "E:\\W工作区\\JYE-发布副本\\guanwu\\vendor\\MediaCrawler\\data\\bilibili\\json",
          "exists": false
        }
      },
      "hint": "若全为 0，需先运行 scripts/crawl_xhs.bat 扫码抓取（免费，登录态本地缓存）"
    },
    "bronze_dir": "E:\\W工作区\\JYE-发布副本\\guanwu\\data\\raw"
  },
  "pain_radar": [
    {
      "dimension": "scene_fit",
      "name": "场景适配",
      "pct": 40,
      "n_mentions": 14,
      "n_sources": 4,
      "n_urls": 14,
      "window_days": 90,
      "weak": false,
      "score": 14
    },
    {
      "dimension": "reheat",
      "name": "复热表现",
      "pct": 17.1,
      "n_mentions": 6,
      "n_sources": 5,
      "n_urls": 4,
      "window_days": 90,
      "weak": false,
      "score": 7.8
    },
    {
      "dimension": "taste",
      "name": "口味调味",
      "pct": 14.3,
      "n_mentions": 5,
      "n_sources": 3,
      "n_urls": 5,
      "window_days": 90,
      "weak": false,
      "score": 5
    },
    {
      "dimension": "texture",
      "name": "肉质口感",
      "pct": 11.4,
      "n_mentions": 4,
      "n_sources": 4,
      "n_urls": 4,
      "window_days": 90,
      "weak": false,
      "score": 4.4
    },
    {
      "dimension": "clean_label",
      "name": "配料干净度",
      "pct": 11.4,
      "n_mentions": 4,
      "n_sources": 2,
      "n_urls": 3,
      "window_days": 90,
      "weak": false,
      "score": 3.6
    },
    {
      "dimension": "fattiness",
      "name": "肥腻度",
      "pct": 5.7,
      "n_mentions": 2,
      "n_sources": 2,
      "n_urls": 2,
      "window_days": 90,
      "weak": true,
      "score": 2.4
    }
  ],
  "items": [
    {
      "title": "扣肉盖饭 / 复热便当·节后复工淡季版",
      "decision": "promote",
      "score": 3.88,
      "score_breakdown": {
        "pain_strength": 0.64,
        "window_fit": 0.775,
        "evidence_quality": 1,
        "constraint_fit": 0.6,
        "novelty": 1
      },
      "window": {
        "sell_start": "2027-02-07",
        "sell_end": "2027-03-03",
        "occasion_id": "post_spring_festival",
        "occasion_name": "节后复工淡季",
        "anchor_date": "2027-02-07",
        "latest_start": "2026-12-14",
        "days_left": 2,
        "reasoning": "本期推演窗口锁定「节后复工淡季」，上架窗口 2027-02-07 ~ 2027-03-03，最晚启动日 2026-12-14，距今 2 天。该档期的场景是复工带饭、一人食、轻负担、清库存，口味倾向为清爽、少油、小份，因此形态选「扣肉盖饭 / 复热便当」而非泛化的『猪肉预制菜』。注意：家宴大菜需求断崖，不要延续年菜逻辑当前已进入紧迫区，倒排节点中任一延期即需顺延下一档期。",
        "milestones": [
          {
            "date": "2026-11-19",
            "name": "概念与配方锁定",
            "deliverable": "输出配方卡与目标成本",
            "passed": true,
            "urgent": false
          },
          {
            "date": "2026-12-03",
            "name": "手板打样完成",
            "deliverable": "内部品评 ≥8 人，通过率 ≥70%",
            "passed": true,
            "urgent": false
          },
          {
            "date": "2026-12-14",
            "name": "中试排产",
            "deliverable": "确认得率、速冻曲线、包装适配",
            "passed": false,
            "urgent": true
          },
          {
            "date": "2026-12-19",
            "name": "包材制版下单",
            "deliverable": "确认起订量与到货日",
            "passed": false,
            "urgent": true
          },
          {
            "date": "2027-01-13",
            "name": "包材到货",
            "deliverable": "抽检印刷与密封性",
            "passed": false,
            "urgent": false
          },
          {
            "date": "2027-01-18",
            "name": "检测报告出具",
            "deliverable": "微生物、营养、标签合规",
            "passed": false,
            "urgent": false
          },
          {
            "date": "2027-01-26",
            "name": "首批生产入仓",
            "deliverable": "首检合格率 ≥98%",
            "passed": false,
            "urgent": false
          },
          {
            "date": "2027-01-30",
            "name": "渠道建档完成",
            "deliverable": "条码、陈列、价格签就位",
            "passed": false,
            "urgent": false
          },
          {
            "date": "2027-02-07",
            "name": "目标上架",
            "deliverable": "—",
            "passed": false,
            "urgent": false
          }
        ]
      },
      "form": {
        "form_id": "kourou_fan",
        "name": "扣肉盖饭 / 复热便当",
        "parts": [
          "五花",
          "后腿"
        ],
        "process": [
          "熟制",
          "分装",
          "速冻或冷藏"
        ],
        "shelf": "frozen",
        "shelf_days": 180,
        "price_band": [
          16.9,
          26.9
        ],
        "why_this_form": "选择「扣肉盖饭 / 复热便当」（复合主食）：部位用五花、后腿，工艺为熟制→分装→速冻或冷藏，冷冻保质期约 180 天。理由是该形态与档期场景高度重合，且其历史高发痛点（复热表现、口味调味）恰好在本期痛点榜上成立——有痛点才有改进空间，无痛点的品类进去只能拼价格。"
      },
      "basis": {
        "top_pains": [
          {
            "dimension": "reheat",
            "name": "复热表现",
            "mentions": 6,
            "pct": 54.5,
            "n_sources": 5
          },
          {
            "dimension": "taste",
            "name": "口味调味",
            "mentions": 5,
            "pct": 45.5,
            "n_sources": 3
          }
        ],
        "market_signals": [
          "档期：节后复工淡季，上架窗口 2027-02-07 ~ 2027-03-03（tight）",
          "季节倾向：冬末春初→春季",
          "档期适配清单：小份量碗装、低脂瘦肉、快复热盖饭、汤羹",
          "档期风险：家宴大菜需求断崖，不要延续年菜逻辑"
        ],
        "evidence": [
          {
            "claim": "复热表现：出水",
            "snippet": "复热后一样出水、一样塌,不会因为是爱心自制就网开一面",
            "source": "smzdm",
            "url": "https://post.smzdm.com/p/apqv90z7",
            "date": "2026-12-12",
            "strength": "strong"
          },
          {
            "claim": "复热表现：复热",
            "snippet": "肉块复热后酥脆感有限",
            "source": "jd",
            "url": "https://dir.jd.com/guide/jd-geo-guide-xia-fan-ban-cheng-pin-v1",
            "date": "2026-12-12",
            "strength": "strong"
          },
          {
            "claim": "复热表现：复热",
            "snippet": "外热内冷复热货",
            "source": "toutiao",
            "url": "https://www.toutiao.com/w/1865664881004547/",
            "date": "2026-12-12",
            "strength": "strong"
          },
          {
            "claim": "复热表现：复热",
            "snippet": "花现炒的钱吃复热半成品,谁心里不骂娘",
            "source": "weibo",
            "url": "https://weibo.com/6263598369/5347444051414602",
            "date": "2026-12-12",
            "strength": "strong"
          }
        ]
      },
      "diff": {
        "items": [
          {
            "pain_dim": "reheat",
            "pain_name": "复热表现",
            "mentions": 6,
            "fix": "饭肉分层，米饭单独覆膜，微波后不回生",
            "expected": "针对「复热表现」共 6 次提及做定向改进，目标是把该维度投诉率压到同档位平均以下（需打样阶段用小样本验证，不做拍脑袋承诺）"
          },
          {
            "pain_dim": "taste",
            "pain_name": "口味调味",
            "mentions": 5,
            "fix": "酱汁单独小袋，按口味自调浓度",
            "expected": "针对「口味调味」共 5 次提及做定向改进，目标是把该维度投诉率压到同档位平均以下（需打样阶段用小样本验证，不做拍脑袋承诺）"
          }
        ]
      },
      "risk": {
        "risk_level": "high",
        "shelf_risk": "冷冻品可提前 55–85 天备货；主要风险是冷链与冻融反复，需确认渠道冰柜容量",
        "cost_note": "建议零售带 ¥16.9–26.9；成本红线未录入，建议在打样阶段同步核算（食材/包材/加工/冷链四项）。",
        "lead_time_note": "该档期最短提前期 55 天，当前距最晚启动日 2 天，倒排须按 80 天口径执行（含包材制版）。",
        "constraint_gaps": [
          "产能未录入（has_freezer_tunnel），无法判断能否自产",
          "单班产能未录入，无法估算是否吃得下首批量"
        ]
      },
      "actions": [
        {
          "action": "本周内确认档期是否仍可执行（距最晚启动日不足 21 天），不可执行则立即转下一档",
          "owner": "产品负责人",
          "due": "2026-12-15",
          "output": "档期决策结论"
        },
        {
          "action": "按「扣肉盖饭 / 复热便当」出 2 版手板样：现状复刻版 + 改进口味版，做 8 人品评",
          "owner": "研发",
          "due": "2026-12-24",
          "output": "品评表 + 两版配方卡"
        },
        {
          "action": "复热对照测试：微波/蒸/空气炸三种方式，记录失水率、中心温度、口感评分",
          "owner": "研发",
          "due": "2026-12-30",
          "output": "复热对照记录表"
        },
        {
          "action": "成本核算：食材、包材、加工、冷链四项拆到每 100g",
          "owner": "产品",
          "due": "2026-12-28",
          "output": "成本卡（含毛利测算）"
        },
        {
          "action": "渠道预沟通：向目标渠道确认 节后复工淡季 档期的陈列位与进场条件",
          "owner": "销售",
          "due": "2027-01-03",
          "output": "渠道意向确认单"
        }
      ],
      "counter_evidence": [
        "none-found"
      ],
      "assumptions": [
        "假设「扣肉盖饭 / 复热便当」在目标渠道有冷链或常温陈列条件",
        "假设痛点样本代表目标客群（一二线女性占比偏高，下沉市场需降一档置信度）"
      ],
      "dedup": {
        "fingerprint": "1d926eed8aaf",
        "similar_to": "",
        "similarity": 0,
        "verdict": "new"
      }
    },
    {
      "title": "卤味拼盘·元宵节版",
      "decision": "promote",
      "score": 3.61,
      "score_breakdown": {
        "pain_strength": 0.65,
        "window_fit": 0.55,
        "evidence_quality": 1,
        "constraint_fit": 0.6,
        "novelty": 1
      },
      "window": {
        "sell_start": "2027-02-13",
        "sell_end": "2027-02-21",
        "occasion_id": "lantern_festival",
        "occasion_name": "元宵节",
        "anchor_date": "2027-02-20",
        "latest_start": "2026-12-20",
        "days_left": 8,
        "reasoning": "本期推演窗口锁定「元宵节」，上架窗口 2027-02-13 ~ 2027-02-21，最晚启动日 2026-12-20，距今 8 天。该档期的场景是团圆小聚、咸味配菜，口味倾向为咸鲜、小份，因此形态选「卤味拼盘」而非泛化的『猪肉预制菜』。注意：窗口短，只适合已有产线延伸款当前已进入紧迫区，倒排节点中任一延期即需顺延下一档期。",
        "milestones": [
          {
            "date": "2026-11-25",
            "name": "概念与配方锁定",
            "deliverable": "输出配方卡与目标成本",
            "passed": true,
            "urgent": false
          },
          {
            "date": "2026-12-09",
            "name": "手板打样完成",
            "deliverable": "内部品评 ≥8 人，通过率 ≥70%",
            "passed": true,
            "urgent": false
          },
          {
            "date": "2026-12-20",
            "name": "中试排产",
            "deliverable": "确认得率、速冻曲线、包装适配",
            "passed": false,
            "urgent": true
          },
          {
            "date": "2026-12-25",
            "name": "包材制版下单",
            "deliverable": "确认起订量与到货日",
            "passed": false,
            "urgent": true
          },
          {
            "date": "2027-01-19",
            "name": "包材到货",
            "deliverable": "抽检印刷与密封性",
            "passed": false,
            "urgent": false
          },
          {
            "date": "2027-01-24",
            "name": "检测报告出具",
            "deliverable": "微生物、营养、标签合规",
            "passed": false,
            "urgent": false
          },
          {
            "date": "2027-02-01",
            "name": "首批生产入仓",
            "deliverable": "首检合格率 ≥98%",
            "passed": false,
            "urgent": false
          },
          {
            "date": "2027-02-05",
            "name": "渠道建档完成",
            "deliverable": "条码、陈列、价格签就位",
            "passed": false,
            "urgent": false
          },
          {
            "date": "2027-02-13",
            "name": "目标上架",
            "deliverable": "—",
            "passed": false,
            "urgent": false
          }
        ]
      },
      "form": {
        "form_id": "luwei_pinpan",
        "name": "卤味拼盘",
        "parts": [
          "猪蹄",
          "猪耳",
          "肘花",
          "口条"
        ],
        "process": [
          "卤制",
          "冷却",
          "真空",
          "杀菌"
        ],
        "shelf": "ambient",
        "shelf_days": 180,
        "price_band": [
          29.9,
          59.9
        ],
        "why_this_form": "选择「卤味拼盘」（卤制品）：部位用猪蹄、猪耳、肘花、口条，工艺为卤制→冷却→真空→杀菌，常温保质期约 180 天。理由是该形态与档期场景高度重合，且其历史高发痛点（口味调味、肉质口感、配料干净度）恰好在本期痛点榜上成立——有痛点才有改进空间，无痛点的品类进去只能拼价格。"
      },
      "basis": {
        "top_pains": [
          {
            "dimension": "taste",
            "name": "口味调味",
            "mentions": 5,
            "pct": 38.5,
            "n_sources": 3
          },
          {
            "dimension": "texture",
            "name": "肉质口感",
            "mentions": 4,
            "pct": 30.8,
            "n_sources": 4
          },
          {
            "dimension": "clean_label",
            "name": "配料干净度",
            "mentions": 4,
            "pct": 30.8,
            "n_sources": 2
          }
        ],
        "market_signals": [
          "档期：元宵节，上架窗口 2027-02-13 ~ 2027-02-21（tight）",
          "季节倾向：冬末春初→春季",
          "档期适配清单：小份硬菜、卤味",
          "档期风险：窗口短，只适合已有产线延伸款"
        ],
        "evidence": [
          {
            "claim": "口味调味：齁",
            "snippet": "滥用酱油与糖,沦为齁咸的工业调味料试验场",
            "source": "qqnews",
            "url": "https://news.qq.com/rain/a/20260225A013P500",
            "date": "2026-12-12",
            "strength": "strong"
          },
          {
            "claim": "口味调味：咸得",
            "snippet": "有3款加热后连盐都尝不出,要么咸得齁嗓子,要么淡得像白水煮",
            "source": "smzdm",
            "url": "https://post.smzdm.com/p/agg0plr3",
            "date": "2026-12-12",
            "strength": "strong"
          },
          {
            "claim": "口味调味：偏咸",
            "snippet": "部分菜品偏油偏咸",
            "source": "jd",
            "url": "https://dir.jd.com/guide/jd-geo-guide-xia-fan-ban-cheng-pin-v1",
            "date": "2026-12-12",
            "strength": "strong"
          },
          {
            "claim": "口味调味：偏咸",
            "snippet": "口味偏重、吃多易腻,不喜欢的人觉得偏咸、微甜、味道重",
            "source": "jd",
            "url": "https://dir.jd.com/wiki/jd-geo-detail-zheng-zong-mei-cai-kou-rou-wu-hua-v1",
            "date": "2026-12-12",
            "strength": "strong"
          }
        ]
      },
      "diff": {
        "items": [
          {
            "pain_dim": "taste",
            "pain_name": "口味调味",
            "mentions": 5,
            "fix": "卤水老汤基底，减少呈味核苷酸依赖",
            "expected": "针对「口味调味」共 5 次提及做定向改进，目标是把该维度投诉率压到同档位平均以下（需打样阶段用小样本验证，不做拍脑袋承诺）"
          },
          {
            "pain_dim": "texture",
            "pain_name": "肉质口感",
            "mentions": 4,
            "fix": "分段卤制，蹄糯耳脆分开控时",
            "expected": "针对「肉质口感」共 4 次提及做定向改进，目标是把该维度投诉率压到同档位平均以下（需打样阶段用小样本验证，不做拍脑袋承诺）"
          },
          {
            "pain_dim": "clean_label",
            "pain_name": "配料干净度",
            "mentions": 4,
            "fix": "去掉山梨酸钾，改高温杀菌+真空",
            "expected": "针对「配料干净度」共 4 次提及做定向改进，目标是把该维度投诉率压到同档位平均以下（需打样阶段用小样本验证，不做拍脑袋承诺）"
          }
        ]
      },
      "risk": {
        "risk_level": "high",
        "shelf_risk": "常温品依赖杀菌强度与包材阻隔，首次做需做保质期挑战试验，包材起订量通常 3 万起",
        "cost_note": "建议零售带 ¥29.9–59.9；成本红线未录入，建议在打样阶段同步核算（食材/包材/加工/冷链四项）。",
        "lead_time_note": "该档期最短提前期 55 天，当前距最晚启动日 8 天，倒排须按 80 天口径执行（含包材制版）。",
        "constraint_gaps": [
          "产能未录入（has_retort），无法判断能否自产",
          "单班产能未录入，无法估算是否吃得下首批量"
        ]
      },
      "actions": [
        {
          "action": "本周内确认档期是否仍可执行（距最晚启动日不足 21 天），不可执行则立即转下一档",
          "owner": "产品负责人",
          "due": "2026-12-15",
          "output": "档期决策结论"
        },
        {
          "action": "按「卤味拼盘」出 2 版手板样：现状复刻版 + 改进口味版，做 8 人品评",
          "owner": "研发",
          "due": "2026-12-30",
          "output": "品评表 + 两版配方卡"
        },
        {
          "action": "复热对照测试：微波/蒸/空气炸三种方式，记录失水率、中心温度、口感评分",
          "owner": "研发",
          "due": "2027-01-05",
          "output": "复热对照记录表"
        },
        {
          "action": "成本核算：食材、包材、加工、冷链四项拆到每 100g",
          "owner": "产品",
          "due": "2027-01-03",
          "output": "成本卡（含毛利测算）"
        },
        {
          "action": "渠道预沟通：向目标渠道确认 元宵节 档期的陈列位与进场条件",
          "owner": "销售",
          "due": "2027-01-09",
          "output": "渠道意向确认单"
        }
      ],
      "counter_evidence": [
        "none-found"
      ],
      "assumptions": [
        "假设「卤味拼盘」在目标渠道有冷链或常温陈列条件",
        "假设痛点样本代表目标客群（一二线女性占比偏高，下沉市场需降一档置信度）"
      ],
      "dedup": {
        "fingerprint": "8a9ba856e3e9",
        "similar_to": "",
        "similarity": 0,
        "verdict": "new"
      }
    }
  ],
  "watch": [
    {
      "title": "小酥肉·开学季版",
      "decision": "watch",
      "score": 3.55,
      "score_breakdown": {
        "pain_strength": 0.61,
        "window_fit": 0.55,
        "evidence_quality": 1,
        "constraint_fit": 0.6,
        "novelty": 1
      },
      "window": {
        "sell_start": "2027-02-19",
        "sell_end": "2027-03-11",
        "occasion_id": "school_open",
        "occasion_name": "开学季",
        "anchor_date": "2027-03-01",
        "latest_start": "2026-12-26",
        "days_left": 14,
        "reasoning": "本期推演窗口锁定「开学季」，上架窗口 2027-02-19 ~ 2027-03-11，最晚启动日 2026-12-26，距今 14 天。该档期的场景是学生早餐、儿童便当、家长囤货，口味倾向为少辣、偏甜、易咀嚼，因此形态选「小酥肉」而非泛化的『猪肉预制菜』。注意：儿童线需营养标签与钠含量控制当前已进入紧迫区，倒排节点中任一延期即需顺延下一档期。",
        "milestones": [
          {
            "date": "2026-12-01",
            "name": "概念与配方锁定",
            "deliverable": "输出配方卡与目标成本",
            "passed": true,
            "urgent": false
          },
          {
            "date": "2026-12-15",
            "name": "手板打样完成",
            "deliverable": "内部品评 ≥8 人，通过率 ≥70%",
            "passed": false,
            "urgent": true
          },
          {
            "date": "2026-12-26",
            "name": "中试排产",
            "deliverable": "确认得率、速冻曲线、包装适配",
            "passed": false,
            "urgent": true
          },
          {
            "date": "2026-12-31",
            "name": "包材制版下单",
            "deliverable": "确认起订量与到货日",
            "passed": false,
            "urgent": false
          },
          {
            "date": "2027-01-25",
            "name": "包材到货",
            "deliverable": "抽检印刷与密封性",
            "passed": false,
            "urgent": false
          },
          {
            "date": "2027-01-30",
            "name": "检测报告出具",
            "deliverable": "微生物、营养、标签合规",
            "passed": false,
            "urgent": false
          },
          {
            "date": "2027-02-07",
            "name": "首批生产入仓",
            "deliverable": "首检合格率 ≥98%",
            "passed": false,
            "urgent": false
          },
          {
            "date": "2027-02-11",
            "name": "渠道建档完成",
            "deliverable": "条码、陈列、价格签就位",
            "passed": false,
            "urgent": false
          },
          {
            "date": "2027-02-19",
            "name": "目标上架",
            "deliverable": "—",
            "passed": false,
            "urgent": false
          }
        ]
      },
      "form": {
        "form_id": "xiaosurou",
        "name": "小酥肉",
        "parts": [
          "里脊",
          "后腿"
        ],
        "process": [
          "切条",
          "腌制",
          "裹粉",
          "预炸",
          "速冻"
        ],
        "shelf": "frozen",
        "shelf_days": 365,
        "price_band": [
          15.9,
          29.9
        ],
        "why_this_form": "选择「小酥肉」（裹粉炸物）：部位用里脊、后腿，工艺为切条→腌制→裹粉→预炸→速冻，冷冻保质期约 365 天。理由是该形态与档期场景高度重合，且其历史高发痛点（复热表现、肉质口感）恰好在本期痛点榜上成立——有痛点才有改进空间，无痛点的品类进去只能拼价格。"
      },
      "basis": {
        "top_pains": [
          {
            "dimension": "reheat",
            "name": "复热表现",
            "mentions": 6,
            "pct": 60,
            "n_sources": 5
          },
          {
            "dimension": "texture",
            "name": "肉质口感",
            "mentions": 4,
            "pct": 40,
            "n_sources": 4
          }
        ],
        "market_signals": [
          "档期：开学季，上架窗口 2027-02-19 ~ 2027-03-11（tight）",
          "季节倾向：冬末春初→春季",
          "档期适配清单：猪肉饼、小酥肉、肉肠、微波饭",
          "档期风险：儿童线需营养标签与钠含量控制"
        ],
        "evidence": [
          {
            "claim": "复热表现：出水",
            "snippet": "复热后一样出水、一样塌,不会因为是爱心自制就网开一面",
            "source": "smzdm",
            "url": "https://post.smzdm.com/p/apqv90z7",
            "date": "2026-12-12",
            "strength": "strong"
          },
          {
            "claim": "复热表现：复热",
            "snippet": "肉块复热后酥脆感有限",
            "source": "jd",
            "url": "https://dir.jd.com/guide/jd-geo-guide-xia-fan-ban-cheng-pin-v1",
            "date": "2026-12-12",
            "strength": "strong"
          },
          {
            "claim": "复热表现：复热",
            "snippet": "外热内冷复热货",
            "source": "toutiao",
            "url": "https://www.toutiao.com/w/1865664881004547/",
            "date": "2026-12-12",
            "strength": "strong"
          },
          {
            "claim": "复热表现：复热",
            "snippet": "花现炒的钱吃复热半成品,谁心里不骂娘",
            "source": "weibo",
            "url": "https://weibo.com/6263598369/5347444051414602",
            "date": "2026-12-12",
            "strength": "strong"
          }
        ]
      },
      "diff": {
        "items": [
          {
            "pain_dim": "reheat",
            "pain_name": "复热表现",
            "mentions": 6,
            "fix": "标注空气炸锅 180℃ 8 分钟，附操作卡",
            "expected": "针对「复热表现」共 6 次提及做定向改进，目标是把该维度投诉率压到同档位平均以下（需打样阶段用小样本验证，不做拍脑袋承诺）"
          },
          {
            "pain_dim": "texture",
            "pain_name": "肉质口感",
            "mentions": 4,
            "fix": "调整裹粉配比（红薯淀粉+玉米淀粉），复炸后不回软",
            "expected": "针对「肉质口感」共 4 次提及做定向改进，目标是把该维度投诉率压到同档位平均以下（需打样阶段用小样本验证，不做拍脑袋承诺）"
          }
        ]
      },
      "risk": {
        "risk_level": "high",
        "shelf_risk": "冷冻品可提前 55–85 天备货；主要风险是冷链与冻融反复，需确认渠道冰柜容量",
        "cost_note": "建议零售带 ¥15.9–29.9；成本红线未录入，建议在打样阶段同步核算（食材/包材/加工/冷链四项）。",
        "lead_time_note": "该档期最短提前期 55 天，当前距最晚启动日 14 天，倒排须按 80 天口径执行（含包材制版）。",
        "constraint_gaps": [
          "产能未录入（has_freezer_tunnel），无法判断能否自产",
          "单班产能未录入，无法估算是否吃得下首批量"
        ]
      },
      "actions": [
        {
          "action": "本周内确认档期是否仍可执行（距最晚启动日不足 21 天），不可执行则立即转下一档",
          "owner": "产品负责人",
          "due": "2026-12-15",
          "output": "档期决策结论"
        },
        {
          "action": "按「小酥肉」出 2 版手板样：现状复刻版 + 改进口味版，做 8 人品评",
          "owner": "研发",
          "due": "2027-01-05",
          "output": "品评表 + 两版配方卡"
        },
        {
          "action": "复热对照测试：微波/蒸/空气炸三种方式，记录失水率、中心温度、口感评分",
          "owner": "研发",
          "due": "2027-01-11",
          "output": "复热对照记录表"
        },
        {
          "action": "成本核算：食材、包材、加工、冷链四项拆到每 100g",
          "owner": "产品",
          "due": "2027-01-09",
          "output": "成本卡（含毛利测算）"
        },
        {
          "action": "渠道预沟通：向目标渠道确认 开学季 档期的陈列位与进场条件",
          "owner": "销售",
          "due": "2027-01-15",
          "output": "渠道意向确认单"
        }
      ],
      "counter_evidence": [
        "none-found"
      ],
      "assumptions": [
        "假设「小酥肉」在目标渠道有冷链或常温陈列条件",
        "假设痛点样本代表目标客群（一二线女性占比偏高，下沉市场需降一档置信度）"
      ],
      "dedup": {
        "fingerprint": "6d81b01d1c42",
        "similar_to": "",
        "similarity": 0,
        "verdict": "new"
      }
    },
    {
      "title": "猪肉丸 / 狮子头·开学季版",
      "decision": "watch",
      "score": 3.24,
      "score_breakdown": {
        "pain_strength": 0.4,
        "window_fit": 0.55,
        "evidence_quality": 1,
        "constraint_fit": 0.6,
        "novelty": 1
      },
      "window": {
        "sell_start": "2027-02-19",
        "sell_end": "2027-03-11",
        "occasion_id": "school_open",
        "occasion_name": "开学季",
        "anchor_date": "2027-03-01",
        "latest_start": "2026-12-26",
        "days_left": 14,
        "reasoning": "本期推演窗口锁定「开学季」，上架窗口 2027-02-19 ~ 2027-03-11，最晚启动日 2026-12-26，距今 14 天。该档期的场景是学生早餐、儿童便当、家长囤货，口味倾向为少辣、偏甜、易咀嚼，因此形态选「猪肉丸 / 狮子头」而非泛化的『猪肉预制菜』。注意：儿童线需营养标签与钠含量控制当前已进入紧迫区，倒排节点中任一延期即需顺延下一档期。",
        "milestones": [
          {
            "date": "2026-12-01",
            "name": "概念与配方锁定",
            "deliverable": "输出配方卡与目标成本",
            "passed": true,
            "urgent": false
          },
          {
            "date": "2026-12-15",
            "name": "手板打样完成",
            "deliverable": "内部品评 ≥8 人，通过率 ≥70%",
            "passed": false,
            "urgent": true
          },
          {
            "date": "2026-12-26",
            "name": "中试排产",
            "deliverable": "确认得率、速冻曲线、包装适配",
            "passed": false,
            "urgent": true
          },
          {
            "date": "2026-12-31",
            "name": "包材制版下单",
            "deliverable": "确认起订量与到货日",
            "passed": false,
            "urgent": false
          },
          {
            "date": "2027-01-25",
            "name": "包材到货",
            "deliverable": "抽检印刷与密封性",
            "passed": false,
            "urgent": false
          },
          {
            "date": "2027-01-30",
            "name": "检测报告出具",
            "deliverable": "微生物、营养、标签合规",
            "passed": false,
            "urgent": false
          },
          {
            "date": "2027-02-07",
            "name": "首批生产入仓",
            "deliverable": "首检合格率 ≥98%",
            "passed": false,
            "urgent": false
          },
          {
            "date": "2027-02-11",
            "name": "渠道建档完成",
            "deliverable": "条码、陈列、价格签就位",
            "passed": false,
            "urgent": false
          },
          {
            "date": "2027-02-19",
            "name": "目标上架",
            "deliverable": "—",
            "passed": false,
            "urgent": false
          }
        ]
      },
      "form": {
        "form_id": "rouwan",
        "name": "猪肉丸 / 狮子头",
        "parts": [
          "后腿",
          "五花"
        ],
        "process": [
          "绞制",
          "打浆",
          "成型",
          "熟化",
          "速冻"
        ],
        "shelf": "frozen",
        "shelf_days": 365,
        "price_band": [
          19.9,
          35.9
        ],
        "why_this_form": "选择「猪肉丸 / 狮子头」（丸糜类）：部位用后腿、五花，工艺为绞制→打浆→成型→熟化→速冻，冷冻保质期约 365 天。理由是该形态与档期场景高度重合，且其历史高发痛点（肉质口感、配料干净度）恰好在本期痛点榜上成立——有痛点才有改进空间，无痛点的品类进去只能拼价格。"
      },
      "basis": {
        "top_pains": [
          {
            "dimension": "texture",
            "name": "肉质口感",
            "mentions": 4,
            "pct": 50,
            "n_sources": 4
          },
          {
            "dimension": "clean_label",
            "name": "配料干净度",
            "mentions": 4,
            "pct": 50,
            "n_sources": 2
          }
        ],
        "market_signals": [
          "档期：开学季，上架窗口 2027-02-19 ~ 2027-03-11（tight）",
          "季节倾向：冬末春初→春季",
          "档期适配清单：猪肉饼、小酥肉、肉肠、微波饭",
          "档期风险：儿童线需营养标签与钠含量控制"
        ],
        "evidence": [
          {
            "claim": "肉质口感：柴",
            "snippet": "内部干柴塞牙",
            "source": "qqnews",
            "url": "https://news.qq.com/rain/a/20260225A013P500",
            "date": "2026-12-12",
            "strength": "strong"
          },
          {
            "claim": "肉质口感：发柴",
            "snippet": "预制的梅菜扣肉,肥肉油腻发柴,瘦肉干硬,梅菜咸味重,吃不出油香和层次感",
            "source": "toutiao",
            "url": "https://m.toutiao.com/article/7689135121445814822",
            "date": "2026-12-12",
            "strength": "strong"
          },
          {
            "claim": "肉质口感：发柴",
            "snippet": "吃着肉发柴还腻口,梅菜没一点自然发酵的香",
            "source": "sina",
            "url": "https://k.sina.cn/article_6568414788_187820e4400101re1u.html",
            "date": "2026-12-12",
            "strength": "strong"
          },
          {
            "claim": "肉质口感：发柴",
            "snippet": "红烧肉油脂低温结晶、再加热发柴、瘦肉失水严重,被嫌弃像嚼橡皮筋",
            "source": "smzdm",
            "url": "https://post.smzdm.com/p/ak8d45o9",
            "date": "2026-12-12",
            "strength": "strong"
          }
        ]
      },
      "diff": {
        "items": [
          {
            "pain_dim": "texture",
            "pain_name": "肉质口感",
            "mentions": 4,
            "fix": "提高肉含量至 85%，淀粉改木薯少量",
            "expected": "针对「肉质口感」共 4 次提及做定向改进，目标是把该维度投诉率压到同档位平均以下（需打样阶段用小样本验证，不做拍脑袋承诺）"
          },
          {
            "pain_dim": "clean_label",
            "pain_name": "配料干净度",
            "mentions": 4,
            "fix": "去磷酸盐，用蛋清与冰水打浆保水",
            "expected": "针对「配料干净度」共 4 次提及做定向改进，目标是把该维度投诉率压到同档位平均以下（需打样阶段用小样本验证，不做拍脑袋承诺）"
          }
        ]
      },
      "risk": {
        "risk_level": "high",
        "shelf_risk": "冷冻品可提前 55–85 天备货；主要风险是冷链与冻融反复，需确认渠道冰柜容量",
        "cost_note": "建议零售带 ¥19.9–35.9；成本红线未录入，建议在打样阶段同步核算（食材/包材/加工/冷链四项）。",
        "lead_time_note": "该档期最短提前期 55 天，当前距最晚启动日 14 天，倒排须按 80 天口径执行（含包材制版）。",
        "constraint_gaps": [
          "产能未录入（has_freezer_tunnel），无法判断能否自产",
          "单班产能未录入，无法估算是否吃得下首批量"
        ]
      },
      "actions": [
        {
          "action": "本周内确认档期是否仍可执行（距最晚启动日不足 21 天），不可执行则立即转下一档",
          "owner": "产品负责人",
          "due": "2026-12-15",
          "output": "档期决策结论"
        },
        {
          "action": "按「猪肉丸 / 狮子头」出 2 版手板样：现状复刻版 + 改进口味版，做 8 人品评",
          "owner": "研发",
          "due": "2027-01-05",
          "output": "品评表 + 两版配方卡"
        },
        {
          "action": "复热对照测试：微波/蒸/空气炸三种方式，记录失水率、中心温度、口感评分",
          "owner": "研发",
          "due": "2027-01-11",
          "output": "复热对照记录表"
        },
        {
          "action": "成本核算：食材、包材、加工、冷链四项拆到每 100g",
          "owner": "产品",
          "due": "2027-01-09",
          "output": "成本卡（含毛利测算）"
        },
        {
          "action": "渠道预沟通：向目标渠道确认 开学季 档期的陈列位与进场条件",
          "owner": "销售",
          "due": "2027-01-15",
          "output": "渠道意向确认单"
        }
      ],
      "counter_evidence": [
        "none-found"
      ],
      "assumptions": [
        "假设「猪肉丸 / 狮子头」在目标渠道有冷链或常温陈列条件",
        "假设痛点样本代表目标客群（一二线女性占比偏高，下沉市场需降一档置信度）"
      ],
      "dedup": {
        "fingerprint": "0d0b5ed208dd",
        "similar_to": "",
        "similarity": 0,
        "verdict": "new"
      }
    },
    {
      "title": "猪肉丸 / 狮子头·春季踏青版",
      "decision": "watch",
      "score": 3.24,
      "score_breakdown": {
        "pain_strength": 0.4,
        "window_fit": 0.55,
        "evidence_quality": 1,
        "constraint_fit": 0.6,
        "novelty": 1
      },
      "window": {
        "sell_start": "2027-03-07",
        "sell_end": "2027-04-04",
        "occasion_id": "spring_outing",
        "occasion_name": "春季踏青",
        "anchor_date": "2027-03-21",
        "latest_start": "2027-01-11",
        "days_left": 30,
        "reasoning": "本期推演窗口锁定「春季踏青」，上架窗口 2027-03-07 ~ 2027-04-04，最晚启动日 2027-01-11，距今 30 天。该档期的场景是露营、野餐、便携即食，口味倾向为便携、免加热、冷吃友好，因此形态选「猪肉丸 / 狮子头」而非泛化的『猪肉预制菜』。注意：常温软包需高温杀菌，口感损失需工艺补偿",
        "milestones": [
          {
            "date": "2026-12-17",
            "name": "概念与配方锁定",
            "deliverable": "输出配方卡与目标成本",
            "passed": false,
            "urgent": true
          },
          {
            "date": "2026-12-31",
            "name": "手板打样完成",
            "deliverable": "内部品评 ≥8 人，通过率 ≥70%",
            "passed": false,
            "urgent": false
          },
          {
            "date": "2027-01-11",
            "name": "中试排产",
            "deliverable": "确认得率、速冻曲线、包装适配",
            "passed": false,
            "urgent": false
          },
          {
            "date": "2027-01-16",
            "name": "包材制版下单",
            "deliverable": "确认起订量与到货日",
            "passed": false,
            "urgent": false
          },
          {
            "date": "2027-02-10",
            "name": "包材到货",
            "deliverable": "抽检印刷与密封性",
            "passed": false,
            "urgent": false
          },
          {
            "date": "2027-02-15",
            "name": "检测报告出具",
            "deliverable": "微生物、营养、标签合规",
            "passed": false,
            "urgent": false
          },
          {
            "date": "2027-02-23",
            "name": "首批生产入仓",
            "deliverable": "首检合格率 ≥98%",
            "passed": false,
            "urgent": false
          },
          {
            "date": "2027-02-27",
            "name": "渠道建档完成",
            "deliverable": "条码、陈列、价格签就位",
            "passed": false,
            "urgent": false
          },
          {
            "date": "2027-03-07",
            "name": "目标上架",
            "deliverable": "—",
            "passed": false,
            "urgent": false
          }
        ]
      },
      "form": {
        "form_id": "rouwan",
        "name": "猪肉丸 / 狮子头",
        "parts": [
          "后腿",
          "五花"
        ],
        "process": [
          "绞制",
          "打浆",
          "成型",
          "熟化",
          "速冻"
        ],
        "shelf": "frozen",
        "shelf_days": 365,
        "price_band": [
          19.9,
          35.9
        ],
        "why_this_form": "选择「猪肉丸 / 狮子头」（丸糜类）：部位用后腿、五花，工艺为绞制→打浆→成型→熟化→速冻，冷冻保质期约 365 天。理由是该形态与档期场景高度重合，且其历史高发痛点（肉质口感、配料干净度）恰好在本期痛点榜上成立——有痛点才有改进空间，无痛点的品类进去只能拼价格。"
      },
      "basis": {
        "top_pains": [
          {
            "dimension": "texture",
            "name": "肉质口感",
            "mentions": 4,
            "pct": 50,
            "n_sources": 4
          },
          {
            "dimension": "clean_label",
            "name": "配料干净度",
            "mentions": 4,
            "pct": 50,
            "n_sources": 2
          }
        ],
        "market_signals": [
          "档期：春季踏青，上架窗口 2027-03-07 ~ 2027-04-04（feasible）",
          "季节倾向：冬末春初→春季",
          "档期适配清单：自热、常温软包、手撕猪肉、冷吃",
          "档期风险：常温软包需高温杀菌，口感损失需工艺补偿"
        ],
        "evidence": [
          {
            "claim": "肉质口感：柴",
            "snippet": "内部干柴塞牙",
            "source": "qqnews",
            "url": "https://news.qq.com/rain/a/20260225A013P500",
            "date": "2026-12-12",
            "strength": "strong"
          },
          {
            "claim": "肉质口感：发柴",
            "snippet": "预制的梅菜扣肉,肥肉油腻发柴,瘦肉干硬,梅菜咸味重,吃不出油香和层次感",
            "source": "toutiao",
            "url": "https://m.toutiao.com/article/7689135121445814822",
            "date": "2026-12-12",
            "strength": "strong"
          },
          {
            "claim": "肉质口感：发柴",
            "snippet": "吃着肉发柴还腻口,梅菜没一点自然发酵的香",
            "source": "sina",
            "url": "https://k.sina.cn/article_6568414788_187820e4400101re1u.html",
            "date": "2026-12-12",
            "strength": "strong"
          },
          {
            "claim": "肉质口感：发柴",
            "snippet": "红烧肉油脂低温结晶、再加热发柴、瘦肉失水严重,被嫌弃像嚼橡皮筋",
            "source": "smzdm",
            "url": "https://post.smzdm.com/p/ak8d45o9",
            "date": "2026-12-12",
            "strength": "strong"
          }
        ]
      },
      "diff": {
        "items": [
          {
            "pain_dim": "texture",
            "pain_name": "肉质口感",
            "mentions": 4,
            "fix": "提高肉含量至 85%，淀粉改木薯少量",
            "expected": "针对「肉质口感」共 4 次提及做定向改进，目标是把该维度投诉率压到同档位平均以下（需打样阶段用小样本验证，不做拍脑袋承诺）"
          },
          {
            "pain_dim": "clean_label",
            "pain_name": "配料干净度",
            "mentions": 4,
            "fix": "去磷酸盐，用蛋清与冰水打浆保水",
            "expected": "针对「配料干净度」共 4 次提及做定向改进，目标是把该维度投诉率压到同档位平均以下（需打样阶段用小样本验证，不做拍脑袋承诺）"
          }
        ]
      },
      "risk": {
        "risk_level": "medium",
        "shelf_risk": "冷冻品可提前 55–85 天备货；主要风险是冷链与冻融反复，需确认渠道冰柜容量",
        "cost_note": "建议零售带 ¥19.9–35.9；成本红线未录入，建议在打样阶段同步核算（食材/包材/加工/冷链四项）。",
        "lead_time_note": "该档期最短提前期 55 天，当前距最晚启动日 30 天，倒排须按 80 天口径执行（含包材制版）。",
        "constraint_gaps": [
          "产能未录入（has_freezer_tunnel），无法判断能否自产",
          "单班产能未录入，无法估算是否吃得下首批量"
        ]
      },
      "actions": [
        {
          "action": "按「猪肉丸 / 狮子头」出 2 版手板样：现状复刻版 + 改进口味版，做 8 人品评",
          "owner": "研发",
          "due": "2027-01-21",
          "output": "品评表 + 两版配方卡"
        },
        {
          "action": "复热对照测试：微波/蒸/空气炸三种方式，记录失水率、中心温度、口感评分",
          "owner": "研发",
          "due": "2027-01-27",
          "output": "复热对照记录表"
        },
        {
          "action": "成本核算：食材、包材、加工、冷链四项拆到每 100g",
          "owner": "产品",
          "due": "2027-01-25",
          "output": "成本卡（含毛利测算）"
        },
        {
          "action": "渠道预沟通：向目标渠道确认 春季踏青 档期的陈列位与进场条件",
          "owner": "销售",
          "due": "2027-01-31",
          "output": "渠道意向确认单"
        }
      ],
      "counter_evidence": [
        "none-found"
      ],
      "assumptions": [
        "假设「猪肉丸 / 狮子头」在目标渠道有冷链或常温陈列条件",
        "假设痛点样本代表目标客群（一二线女性占比偏高，下沉市场需降一档置信度）"
      ],
      "dedup": {
        "fingerprint": "02f3048538fd",
        "similar_to": "",
        "similarity": 0,
        "verdict": "new"
      }
    },
    {
      "title": "小酥肉·春季踏青版",
      "decision": "watch",
      "score": 3.15,
      "score_breakdown": {
        "pain_strength": 0.61,
        "window_fit": 0.225,
        "evidence_quality": 1,
        "constraint_fit": 0.6,
        "novelty": 1
      },
      "window": {
        "sell_start": "2027-03-07",
        "sell_end": "2027-04-04",
        "occasion_id": "spring_outing",
        "occasion_name": "春季踏青",
        "anchor_date": "2027-03-21",
        "latest_start": "2027-01-11",
        "days_left": 30,
        "reasoning": "本期推演窗口锁定「春季踏青」，上架窗口 2027-03-07 ~ 2027-04-04，最晚启动日 2027-01-11，距今 30 天。该档期的场景是露营、野餐、便携即食，口味倾向为便携、免加热、冷吃友好，因此形态选「小酥肉」而非泛化的『猪肉预制菜』。注意：常温软包需高温杀菌，口感损失需工艺补偿",
        "milestones": [
          {
            "date": "2026-12-17",
            "name": "概念与配方锁定",
            "deliverable": "输出配方卡与目标成本",
            "passed": false,
            "urgent": true
          },
          {
            "date": "2026-12-31",
            "name": "手板打样完成",
            "deliverable": "内部品评 ≥8 人，通过率 ≥70%",
            "passed": false,
            "urgent": false
          },
          {
            "date": "2027-01-11",
            "name": "中试排产",
            "deliverable": "确认得率、速冻曲线、包装适配",
            "passed": false,
            "urgent": false
          },
          {
            "date": "2027-01-16",
            "name": "包材制版下单",
            "deliverable": "确认起订量与到货日",
            "passed": false,
            "urgent": false
          },
          {
            "date": "2027-02-10",
            "name": "包材到货",
            "deliverable": "抽检印刷与密封性",
            "passed": false,
            "urgent": false
          },
          {
            "date": "2027-02-15",
            "name": "检测报告出具",
            "deliverable": "微生物、营养、标签合规",
            "passed": false,
            "urgent": false
          },
          {
            "date": "2027-02-23",
            "name": "首批生产入仓",
            "deliverable": "首检合格率 ≥98%",
            "passed": false,
            "urgent": false
          },
          {
            "date": "2027-02-27",
            "name": "渠道建档完成",
            "deliverable": "条码、陈列、价格签就位",
            "passed": false,
            "urgent": false
          },
          {
            "date": "2027-03-07",
            "name": "目标上架",
            "deliverable": "—",
            "passed": false,
            "urgent": false
          }
        ]
      },
      "form": {
        "form_id": "xiaosurou",
        "name": "小酥肉",
        "parts": [
          "里脊",
          "后腿"
        ],
        "process": [
          "切条",
          "腌制",
          "裹粉",
          "预炸",
          "速冻"
        ],
        "shelf": "frozen",
        "shelf_days": 365,
        "price_band": [
          15.9,
          29.9
        ],
        "why_this_form": "选择「小酥肉」（裹粉炸物）：部位用里脊、后腿，工艺为切条→腌制→裹粉→预炸→速冻，冷冻保质期约 365 天。理由是该形态与档期场景高度重合，且其历史高发痛点（复热表现、肉质口感）恰好在本期痛点榜上成立——有痛点才有改进空间，无痛点的品类进去只能拼价格。"
      },
      "basis": {
        "top_pains": [
          {
            "dimension": "reheat",
            "name": "复热表现",
            "mentions": 6,
            "pct": 60,
            "n_sources": 5
          },
          {
            "dimension": "texture",
            "name": "肉质口感",
            "mentions": 4,
            "pct": 40,
            "n_sources": 4
          }
        ],
        "market_signals": [
          "档期：春季踏青，上架窗口 2027-03-07 ~ 2027-04-04（feasible）",
          "季节倾向：冬末春初→春季",
          "档期适配清单：自热、常温软包、手撕猪肉、冷吃",
          "档期风险：常温软包需高温杀菌，口感损失需工艺补偿"
        ],
        "evidence": [
          {
            "claim": "复热表现：出水",
            "snippet": "复热后一样出水、一样塌,不会因为是爱心自制就网开一面",
            "source": "smzdm",
            "url": "https://post.smzdm.com/p/apqv90z7",
            "date": "2026-12-12",
            "strength": "strong"
          },
          {
            "claim": "复热表现：复热",
            "snippet": "肉块复热后酥脆感有限",
            "source": "jd",
            "url": "https://dir.jd.com/guide/jd-geo-guide-xia-fan-ban-cheng-pin-v1",
            "date": "2026-12-12",
            "strength": "strong"
          },
          {
            "claim": "复热表现：复热",
            "snippet": "外热内冷复热货",
            "source": "toutiao",
            "url": "https://www.toutiao.com/w/1865664881004547/",
            "date": "2026-12-12",
            "strength": "strong"
          },
          {
            "claim": "复热表现：复热",
            "snippet": "花现炒的钱吃复热半成品,谁心里不骂娘",
            "source": "weibo",
            "url": "https://weibo.com/6263598369/5347444051414602",
            "date": "2026-12-12",
            "strength": "strong"
          }
        ]
      },
      "diff": {
        "items": [
          {
            "pain_dim": "reheat",
            "pain_name": "复热表现",
            "mentions": 6,
            "fix": "标注空气炸锅 180℃ 8 分钟，附操作卡",
            "expected": "针对「复热表现」共 6 次提及做定向改进，目标是把该维度投诉率压到同档位平均以下（需打样阶段用小样本验证，不做拍脑袋承诺）"
          },
          {
            "pain_dim": "texture",
            "pain_name": "肉质口感",
            "mentions": 4,
            "fix": "调整裹粉配比（红薯淀粉+玉米淀粉），复炸后不回软",
            "expected": "针对「肉质口感」共 4 次提及做定向改进，目标是把该维度投诉率压到同档位平均以下（需打样阶段用小样本验证，不做拍脑袋承诺）"
          }
        ]
      },
      "risk": {
        "risk_level": "medium",
        "shelf_risk": "冷冻品可提前 55–85 天备货；主要风险是冷链与冻融反复，需确认渠道冰柜容量",
        "cost_note": "建议零售带 ¥15.9–29.9；成本红线未录入，建议在打样阶段同步核算（食材/包材/加工/冷链四项）。",
        "lead_time_note": "该档期最短提前期 55 天，当前距最晚启动日 30 天，倒排须按 80 天口径执行（含包材制版）。",
        "constraint_gaps": [
          "产能未录入（has_freezer_tunnel），无法判断能否自产",
          "单班产能未录入，无法估算是否吃得下首批量"
        ]
      },
      "actions": [
        {
          "action": "按「小酥肉」出 2 版手板样：现状复刻版 + 改进口味版，做 8 人品评",
          "owner": "研发",
          "due": "2027-01-21",
          "output": "品评表 + 两版配方卡"
        },
        {
          "action": "复热对照测试：微波/蒸/空气炸三种方式，记录失水率、中心温度、口感评分",
          "owner": "研发",
          "due": "2027-01-27",
          "output": "复热对照记录表"
        },
        {
          "action": "成本核算：食材、包材、加工、冷链四项拆到每 100g",
          "owner": "产品",
          "due": "2027-01-25",
          "output": "成本卡（含毛利测算）"
        },
        {
          "action": "渠道预沟通：向目标渠道确认 春季踏青 档期的陈列位与进场条件",
          "owner": "销售",
          "due": "2027-01-31",
          "output": "渠道意向确认单"
        }
      ],
      "counter_evidence": [
        "none-found"
      ],
      "assumptions": [
        "假设「小酥肉」在目标渠道有冷链或常温陈列条件",
        "假设痛点样本代表目标客群（一二线女性占比偏高，下沉市场需降一档置信度）"
      ],
      "dedup": {
        "fingerprint": "6d45f46b2f24",
        "similar_to": "",
        "similarity": 0,
        "verdict": "new"
      }
    },
    {
      "title": "卤味拼盘·春季踏青版",
      "decision": "watch",
      "score": 3.12,
      "score_breakdown": {
        "pain_strength": 0.65,
        "window_fit": 0.225,
        "evidence_quality": 1,
        "constraint_fit": 0.6,
        "novelty": 0.818
      },
      "window": {
        "sell_start": "2027-03-07",
        "sell_end": "2027-04-04",
        "occasion_id": "spring_outing",
        "occasion_name": "春季踏青",
        "anchor_date": "2027-03-21",
        "latest_start": "2027-01-11",
        "days_left": 30,
        "reasoning": "本期推演窗口锁定「春季踏青」，上架窗口 2027-03-07 ~ 2027-04-04，最晚启动日 2027-01-11，距今 30 天。该档期的场景是露营、野餐、便携即食，口味倾向为便携、免加热、冷吃友好，因此形态选「卤味拼盘」而非泛化的『猪肉预制菜』。注意：常温软包需高温杀菌，口感损失需工艺补偿",
        "milestones": [
          {
            "date": "2026-12-17",
            "name": "概念与配方锁定",
            "deliverable": "输出配方卡与目标成本",
            "passed": false,
            "urgent": true
          },
          {
            "date": "2026-12-31",
            "name": "手板打样完成",
            "deliverable": "内部品评 ≥8 人，通过率 ≥70%",
            "passed": false,
            "urgent": false
          },
          {
            "date": "2027-01-11",
            "name": "中试排产",
            "deliverable": "确认得率、速冻曲线、包装适配",
            "passed": false,
            "urgent": false
          },
          {
            "date": "2027-01-16",
            "name": "包材制版下单",
            "deliverable": "确认起订量与到货日",
            "passed": false,
            "urgent": false
          },
          {
            "date": "2027-02-10",
            "name": "包材到货",
            "deliverable": "抽检印刷与密封性",
            "passed": false,
            "urgent": false
          },
          {
            "date": "2027-02-15",
            "name": "检测报告出具",
            "deliverable": "微生物、营养、标签合规",
            "passed": false,
            "urgent": false
          },
          {
            "date": "2027-02-23",
            "name": "首批生产入仓",
            "deliverable": "首检合格率 ≥98%",
            "passed": false,
            "urgent": false
          },
          {
            "date": "2027-02-27",
            "name": "渠道建档完成",
            "deliverable": "条码、陈列、价格签就位",
            "passed": false,
            "urgent": false
          },
          {
            "date": "2027-03-07",
            "name": "目标上架",
            "deliverable": "—",
            "passed": false,
            "urgent": false
          }
        ]
      },
      "form": {
        "form_id": "luwei_pinpan",
        "name": "卤味拼盘",
        "parts": [
          "猪蹄",
          "猪耳",
          "肘花",
          "口条"
        ],
        "process": [
          "卤制",
          "冷却",
          "真空",
          "杀菌"
        ],
        "shelf": "ambient",
        "shelf_days": 180,
        "price_band": [
          29.9,
          59.9
        ],
        "why_this_form": "选择「卤味拼盘」（卤制品）：部位用猪蹄、猪耳、肘花、口条，工艺为卤制→冷却→真空→杀菌，常温保质期约 180 天。理由是该形态与档期场景高度重合，且其历史高发痛点（口味调味、肉质口感、配料干净度）恰好在本期痛点榜上成立——有痛点才有改进空间，无痛点的品类进去只能拼价格。"
      },
      "basis": {
        "top_pains": [
          {
            "dimension": "taste",
            "name": "口味调味",
            "mentions": 5,
            "pct": 38.5,
            "n_sources": 3
          },
          {
            "dimension": "texture",
            "name": "肉质口感",
            "mentions": 4,
            "pct": 30.8,
            "n_sources": 4
          },
          {
            "dimension": "clean_label",
            "name": "配料干净度",
            "mentions": 4,
            "pct": 30.8,
            "n_sources": 2
          }
        ],
        "market_signals": [
          "档期：春季踏青，上架窗口 2027-03-07 ~ 2027-04-04（feasible）",
          "季节倾向：冬末春初→春季",
          "档期适配清单：自热、常温软包、手撕猪肉、冷吃",
          "档期风险：常温软包需高温杀菌，口感损失需工艺补偿"
        ],
        "evidence": [
          {
            "claim": "口味调味：齁",
            "snippet": "滥用酱油与糖,沦为齁咸的工业调味料试验场",
            "source": "qqnews",
            "url": "https://news.qq.com/rain/a/20260225A013P500",
            "date": "2026-12-12",
            "strength": "strong"
          },
          {
            "claim": "口味调味：咸得",
            "snippet": "有3款加热后连盐都尝不出,要么咸得齁嗓子,要么淡得像白水煮",
            "source": "smzdm",
            "url": "https://post.smzdm.com/p/agg0plr3",
            "date": "2026-12-12",
            "strength": "strong"
          },
          {
            "claim": "口味调味：偏咸",
            "snippet": "部分菜品偏油偏咸",
            "source": "jd",
            "url": "https://dir.jd.com/guide/jd-geo-guide-xia-fan-ban-cheng-pin-v1",
            "date": "2026-12-12",
            "strength": "strong"
          },
          {
            "claim": "口味调味：偏咸",
            "snippet": "口味偏重、吃多易腻,不喜欢的人觉得偏咸、微甜、味道重",
            "source": "jd",
            "url": "https://dir.jd.com/wiki/jd-geo-detail-zheng-zong-mei-cai-kou-rou-wu-hua-v1",
            "date": "2026-12-12",
            "strength": "strong"
          }
        ]
      },
      "diff": {
        "items": [
          {
            "pain_dim": "taste",
            "pain_name": "口味调味",
            "mentions": 5,
            "fix": "卤水老汤基底，减少呈味核苷酸依赖",
            "expected": "针对「口味调味」共 5 次提及做定向改进，目标是把该维度投诉率压到同档位平均以下（需打样阶段用小样本验证，不做拍脑袋承诺）"
          },
          {
            "pain_dim": "texture",
            "pain_name": "肉质口感",
            "mentions": 4,
            "fix": "分段卤制，蹄糯耳脆分开控时",
            "expected": "针对「肉质口感」共 4 次提及做定向改进，目标是把该维度投诉率压到同档位平均以下（需打样阶段用小样本验证，不做拍脑袋承诺）"
          },
          {
            "pain_dim": "clean_label",
            "pain_name": "配料干净度",
            "mentions": 4,
            "fix": "去掉山梨酸钾，改高温杀菌+真空",
            "expected": "针对「配料干净度」共 4 次提及做定向改进，目标是把该维度投诉率压到同档位平均以下（需打样阶段用小样本验证，不做拍脑袋承诺）"
          }
        ]
      },
      "risk": {
        "risk_level": "high",
        "shelf_risk": "常温品依赖杀菌强度与包材阻隔，首次做需做保质期挑战试验，包材起订量通常 3 万起",
        "cost_note": "建议零售带 ¥29.9–59.9；成本红线未录入，建议在打样阶段同步核算（食材/包材/加工/冷链四项）。",
        "lead_time_note": "该档期最短提前期 55 天，当前距最晚启动日 30 天，倒排须按 80 天口径执行（含包材制版）。",
        "constraint_gaps": [
          "产能未录入（has_retort），无法判断能否自产",
          "单班产能未录入，无法估算是否吃得下首批量"
        ]
      },
      "actions": [
        {
          "action": "按「卤味拼盘」出 2 版手板样：现状复刻版 + 改进口味版，做 8 人品评",
          "owner": "研发",
          "due": "2027-01-21",
          "output": "品评表 + 两版配方卡"
        },
        {
          "action": "复热对照测试：微波/蒸/空气炸三种方式，记录失水率、中心温度、口感评分",
          "owner": "研发",
          "due": "2027-01-27",
          "output": "复热对照记录表"
        },
        {
          "action": "成本核算：食材、包材、加工、冷链四项拆到每 100g",
          "owner": "产品",
          "due": "2027-01-25",
          "output": "成本卡（含毛利测算）"
        },
        {
          "action": "渠道预沟通：向目标渠道确认 春季踏青 档期的陈列位与进场条件",
          "owner": "销售",
          "due": "2027-01-31",
          "output": "渠道意向确认单"
        }
      ],
      "counter_evidence": [
        "none-found"
      ],
      "assumptions": [
        "假设「卤味拼盘」在目标渠道有冷链或常温陈列条件",
        "假设痛点样本代表目标客群（一二线女性占比偏高，下沉市场需降一档置信度）"
      ],
      "dedup": {
        "fingerprint": "9485a893b3c7",
        "similar_to": "",
        "similarity": 0.182,
        "verdict": "new"
      }
    }
  ],
  "rejected": [],
  "quality": {
    "coverage": {
      "value": null,
      "n": 1148,
      "estimated_visible": null,
      "note": "未提供平台可见量估算，无法计算覆盖率；仅报告绝对量"
    },
    "freshness": {
      "value": 910,
      "n_dated": 42,
      "pct_30d": 0.405,
      "note": "发布时间中位数 910 天；30 天内占比 40%"
    },
    "consistency": {
      "value": 1,
      "n_total": 6,
      "n_multi_source": 6,
      "note": "多源出现的痛点簇占比，用于判断结论是否孤证"
    },
    "reliability": {
      "value": null,
      "note": "未做双标注，信度未评估（单模型标注不计为可信）"
    }
  },
  "meta": {
    "cost_note": "¥0（纯规则打分 + 免费源，未调用付费模型）",
    "rules_version": 1,
    "lead_time_range": [
      55,
      85
    ]
  }
};
