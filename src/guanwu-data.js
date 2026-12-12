// 由 scripts/sync-guanwu.mjs 从「观物研创」最新快照生成，请勿手改。
// 重新同步：npm run guanwu:sync
export const guanwuSnapshot = {
  "base_date": "2026-12-02",
  "generated_at": "2026-12-12 07:52:53",
  "window": {
    "base_date": "2026-12-02",
    "window": {
      "start": "2027-01-31",
      "end": "2027-03-02",
      "d_min": 60,
      "d_max": 90,
      "span_days": 30
    },
    "season": "冬季→春季",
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
        "days_left": 12,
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
        "overlap_days": 24
      },
      {
        "id": "lantern_festival",
        "name": "元宵节",
        "anchor_date": "2027-02-20",
        "sell_start": "2027-02-13",
        "sell_end": "2027-02-21",
        "latest_start": "2026-12-20",
        "min_lead_days": 55,
        "days_left": 18,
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
        "days_left": 24,
        "status": "feasible",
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
        "overlap_days": 12
      }
    ],
    "missed": [
      {
        "id": "spring_festival_pre",
        "name": "春节前年货档",
        "anchor_date": "2027-02-05",
        "sell_start": "2027-01-20",
        "sell_end": "2027-02-05",
        "latest_start": "2026-11-06",
        "min_lead_days": 75,
        "days_left": -26,
        "status": "missed",
        "scenes": [
          "年货礼盒",
          "家宴硬菜",
          "走亲访友"
        ],
        "pork_fit": [
          "梅菜扣肉",
          "红烧肘子",
          "卤味拼盘",
          "腊味"
        ],
        "caution": "礼盒装包材需 75 天，12 月才启动已来不及",
        "flavor": "浓油赤酱、高热量、大份量",
        "shortfall_days": 26,
        "reason": "最晚启动日 2026-11-06 已过 26 天"
      }
    ],
    "gate": {
      "global_min_lead_days": 55,
      "tight_threshold_days": 21
    },
    "counts": {
      "feasible": 1,
      "tight": 2,
      "missed": 1
    }
  },
  "stats": {
    "total": 0,
    "by_source": {},
    "warnings": [
      "--no-collect：本轮未采集"
    ],
    "matched": 2,
    "noise": 2,
    "heat_total": 255,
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
      "records_in": 0,
      "dropped_noise": 0,
      "dropped_commercial": 0,
      "dropped_brand": 0,
      "dropped_stale": 0,
      "sents_scanned": 0,
      "logical_mentions": 0,
      "dedup_snippets": 0,
      "window_days": 90,
      "clusters": 0,
      "clusters_promoted": 0
    },
    "platform_detail": {},
    "bronze_dir": ""
  },
  "pain_radar": [],
  "items": [],
  "watch": [],
  "rejected": [
    {
      "form": "扣肉盖饭 / 复热便当",
      "occasion": "节后复工淡季",
      "reason": "该形态的易发痛点在本期未成立（无足够提及），不建议立项"
    },
    {
      "form": "卤味拼盘",
      "occasion": "元宵节",
      "reason": "该形态的易发痛点在本期未成立（无足够提及），不建议立项"
    },
    {
      "form": "小酥肉",
      "occasion": "开学季",
      "reason": "该形态的易发痛点在本期未成立（无足够提及），不建议立项"
    },
    {
      "form": "猪肉丸 / 狮子头",
      "occasion": "开学季",
      "reason": "该形态的易发痛点在本期未成立（无足够提及），不建议立项"
    }
  ],
  "quality": {
    "coverage": {
      "value": null,
      "n": 0,
      "estimated_visible": null,
      "note": "未提供平台可见量估算，无法计算覆盖率；仅报告绝对量"
    },
    "freshness": {
      "value": null,
      "note": "无可解析发布时间，新鲜度未知",
      "n_dated": 0
    },
    "consistency": {
      "value": null,
      "note": "无痛点簇"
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
