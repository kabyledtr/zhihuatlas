// Socle des 出海须知 : les obligations de base d'un pays, vraies pour presque tout produit vendu en ligne depuis la
// Chine (taxes et douane des petits colis, sécurité générale des produits, retours, données personnelles, emballages,
// publicité). Écrites à la main à partir de sources officielles, vérifiées le 6 décembre 2026.
//
// Pourquoi : la recherche des règles (marketRules.ts) n'a que trois recherches web et les dépense sur le produit ;
// banc du 6 décembre : 7 règles pour un sérum en France, toutes sur les cosmétiques, aucune sur la TVA, les retours ou
// les données ; 0 règle pour une crème en Allemagne. Le socle ne coûte rien (aucun appel à l'IA), ne retarde rien et
// n'entre dans aucune consigne envoyée au modèle : il s'ajoute seulement à ce qui est affiché (合规清单, cours).
//
// Une règle du socle est écartée si le moteur a déjà trouvé la même (mots repères `marks` : le nom ou le numéro du texte,
// jamais un mot courant comme « 法语 » ou « 销售税 », qui ne prouve pas que le moteur a vu la règle). `when` : la règle ne vaut
// que pour certains produits (« 如适用 »). À relire au moins tous les trois mois : les règles sur les petits colis
// changent vite (UE 2026 et 2028, Royaume-Uni 2028, États-Unis).

export interface BaseRule {
  topic: string;
  textZh: string;
  actionZh: string;
  sources: { title: string; url: string }[];
  /** seulement pour certains produits */
  when?: string;
  /** mots qui montrent que le moteur a déjà trouvé cette règle */
  marks: RegExp;
}

/** date de la dernière vérification des sources */
export const BASE_CHECKED = "2026-12-06";

const EU_GPSR: BaseRule = {
  topic: "上市前义务",
  textZh: "欧盟《通用产品安全法规》（2023/988）自2024年12月13日起适用：网上卖给欧盟消费者的产品须有欧盟境内负责人，商品页须写明制造商、欧盟负责人联系方式、产品标识和警示。",
  actionZh: "指定欧盟负责人（进口商或欧代），补齐商品页信息，保存产品风险评估。",
  sources: [{ title: "Regulation (EU) 2023/988 (GPSR)", url: "https://eur-lex.europa.eu/eli/reg/2023/988/oj" }],
  marks: /2023\/988|GPSR|通用产品安全|欧盟负责人|欧代/i,
};
const EU_PARCELS: BaseRule = {
  topic: "关税与清关",
  textZh: "自2026年7月1日起，价值150欧元以下的电商小包不再免关税：每件商品征收3欧元固定关税（暂行至2028年7月1日，之后按正常税率）。进口报关还需欧盟 EORI 编号。",
  actionZh: "把每件3欧元计入售价；申请 EORI 编号，向物流商确认申报方式。",
  sources: [
    { title: "European Commission – €3 customs duty on low-value parcels (29 June 2026)", url: "https://commission.europa.eu/news-and-media/news/ensuring-fairness-and-safety-eur3-customs-duty-low-value-parcels-2026-06-29_en" },
    { title: "DG TAXUD – guidance and legal text on the temporary flat fee", url: "https://taxation-customs.ec.europa.eu/news/guidance-and-legal-text-temporary-flat-fee-low-value-imports-which-will-apply-until-1-july-2028-2026-06-08_en" },
  ],
  marks: /3\s?欧元|€\s?3|低值|小包|150\s?欧元|de minimis/i,
};
const euVat = (rate: string): BaseRule => ({
  topic: "税务与经营",
  textZh: `增值税标准税率 ${rate}。价值150欧元以下的跨境直邮可用 IOSS 一站式申报，在销售时收取增值税；从欧盟仓库发货要按目的国登记纳税（OSS）。`,
  actionZh: "开通 IOSS（或由平台代收），售价按含税价标示。",
  sources: [{ title: "Council Directive (EU) 2017/2455 (e-commerce VAT package)", url: "https://eur-lex.europa.eu/eli/dir/2017/2455/oj" }],
  marks: /IOSS|\bOSS\b|增值税|\bVAT\b|TVA|MwSt/i,
});
const EU_RETURNS: BaseRule = {
  topic: "退换货与平台",
  textZh: "欧盟网购消费者有14天无理由撤销权，商品享有至少2年法定合规保证。",
  actionZh: "在商品页和订单确认里写明14天退货方式和2年保修。",
  sources: [
    { title: "Directive 2011/83/EU (consumer rights)", url: "https://eur-lex.europa.eu/eli/dir/2011/83/oj" },
    { title: "Directive (EU) 2019/771 (sale of goods)", url: "https://eur-lex.europa.eu/eli/dir/2019/771/oj" },
  ],
  marks: /撤销权|2011\/83|2019\/771|法定保修|法定保证/,
};
const EU_GDPR: BaseRule = {
  topic: "数据隐私",
  textZh: "处理欧盟顾客的个人数据适用 GDPR：要有隐私政策和 Cookie 同意，数据传回中国需有合法的跨境传输机制。",
  actionZh: "网站加隐私政策和 Cookie 同意，与服务商签数据处理协议。",
  sources: [{ title: "Regulation (EU) 2016/679 (GDPR)", url: "https://eur-lex.europa.eu/eli/reg/2016/679/oj" }],
  marks: /GDPR|2016\/679|隐私政策|个人数据/i,
};
const EU_CLAIMS: BaseRule = {
  topic: "广告与宣传用语",
  textZh: "欧盟禁止误导性宣传；自2026年9月27日起，没有证明的笼统环保说法（如「环保」「绿色」「气候中和」）一律禁止。",
  actionZh: "环保说法写清具体材料和认证，删掉无法证明的笼统说法。",
  sources: [
    { title: "Directive 2005/29/EC (unfair commercial practices)", url: "https://eur-lex.europa.eu/eli/dir/2005/29/oj" },
    { title: "Directive (EU) 2024/825 (empowering consumers for the green transition)", url: "https://eur-lex.europa.eu/eli/dir/2024/825/oj" },
  ],
  marks: /2005\/29|2024\/825|不公平商业|环保说法|绿色声明|漂绿/,
};
const EU_PACKAGING: BaseRule = {
  topic: "化学品与环保",
  textZh: "欧盟《包装和包装废弃物法规》（2025/40）自2026年8月12日起适用：进口商也可能算「生产者」，需备好包装符合性声明和技术文件，并按国别做生产者延伸责任（EPR）登记。",
  actionZh: "向供应商要包装符合性文件，确认谁做 EPR 登记。",
  sources: [{ title: "Regulation (EU) 2025/40 (PPWR)", url: "https://eur-lex.europa.eu/eli/reg/2025/40/oj" }],
  marks: /2025\/40|PPWR|包装法规/i,
};
const EU_CE: BaseRule = {
  topic: "产品标准与认证",
  textZh: "电子电器、玩具、机械、个人防护用品等属于欧盟协调法规的产品，须加贴 CE 标志并有符合性声明和技术文件。",
  actionZh: "确认产品是否在 CE 范围内，准备符合性声明和检测报告。",
  sources: [{ title: "European Commission – CE marking", url: "https://single-market-economy.ec.europa.eu/single-market/ce-marking_en" }],
  when: "电子电器、玩具等 CE 范围内的产品",
  marks: /\bCE\b/,
};

export const BASE_RULES: Record<string, BaseRule[]> = {
  FR: [
    EU_GPSR,
    EU_PARCELS,
    euVat("20%"),
    {
      topic: "标签与说明",
      textZh: "法国要求面向消费者的标签、说明书、保修条款和广告使用法语（《杜蓬法》）。",
      actionZh: "标签、说明书和商品页准备法语版本。",
      sources: [{ title: "Loi n° 94-665 du 4 août 1994 (loi Toubon)", url: "https://www.legifrance.gouv.fr/loda/id/JORFTEXT000000349929" }],
      marks: /Toubon|杜蓬|94-665/,
    },
    {
      ...EU_PACKAGING,
      textZh: `${EU_PACKAGING.textZh}法国另有《反浪费循环经济法》（AGEC）：包装要有 Triman 回收标志和分类说明，EPR 登记后取得唯一识别号。`,
      marks: /2025\/40|PPWR|AGEC|Triman|EPR|生产者延伸/i,
      sources: [...EU_PACKAGING.sources, { title: "Loi n° 2020-105 du 10 février 2020 (AGEC)", url: "https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000041553759" }],
    },
    EU_RETURNS,
    EU_GDPR,
    EU_CLAIMS,
    EU_CE,
  ],
  DE: [
    EU_GPSR,
    EU_PARCELS,
    euVat("19%"),
    {
      ...EU_PACKAGING,
      textZh: `${EU_PACKAGING.textZh}德国《包装法》（VerpackG）：卖带包装的商品前须在 LUCID 注册并加入回收系统，否则平台会下架。`,
      marks: /2025\/40|PPWR|VerpackG|LUCID|包装法|EPR|生产者延伸/i,
      sources: [...EU_PACKAGING.sources, { title: "Stiftung Zentrale Stelle Verpackungsregister – LUCID", url: "https://lucid.verpackungsregister.org/" }],
    },
    {
      topic: "标签与说明",
      textZh: "德国网店必须有法律信息页（Impressum：公司名称、地址、联系人、登记号），安全信息和说明书要用德语。",
      actionZh: "网店加 Impressum，说明书和警示语准备德语版。",
      sources: [{ title: "§ 5 Digitale-Dienste-Gesetz (Impressum)", url: "https://www.gesetze-im-internet.de/ddg/__5.html" }],
      marks: /Impressum/,
    },
    {
      topic: "化学品与环保",
      textZh: "电子电器卖到德国前，须在 stiftung ear 做 WEEE 注册（《电子电器设备法》ElektroG），把注册号写在商品页；境外卖家要指定德国授权代表。",
      actionZh: "电子电器先做 WEEE 注册，指定授权代表。",
      sources: [{ title: "stiftung elektro-altgeräte register (stiftung ear)", url: "https://www.stiftung-ear.de/" }],
      when: "电子电器产品",
      marks: /WEEE|ElektroG|stiftung ear/i,
    },
    EU_RETURNS,
    EU_GDPR,
    EU_CLAIMS,
    EU_CE,
  ],
  UK: [
    {
      topic: "税务与经营",
      textZh: "英国增值税标准税率 20%。价值135英镑以下直邮给消费者的货物，由卖家或平台在销售时收取并申报增值税，卖家须注册英国增值税。",
      actionZh: "注册英国增值税，或确认平台代收；售价按含税价标示。",
      sources: [{ title: "GOV.UK – VAT and overseas goods sold directly to customers in the UK", url: "https://www.gov.uk/guidance/vat-and-overseas-goods-sold-directly-to-customers-in-the-uk" }],
      marks: /增值税|\bVAT\b/i,
    },
    {
      topic: "关税与清关",
      textZh: "135英镑以下的进口货物目前免关税，英国政府已确认最迟2028年10月取消这项减免，改由卖家或平台缴纳关税。进口报关需 GB 开头的 EORI 编号。",
      actionZh: "申请 GB EORI；定价预留关税空间，关注 HMRC 新规。",
      sources: [{ title: "HMRC – Reforming the customs treatment of low value imports into the UK", url: "https://www.gov.uk/government/publications/reforming-customs-rules-for-low-value-imports/reforming-the-customs-treatment-of-low-value-imports-into-the-uk" }],
      marks: /135\s?英镑.*关税|关税减免|低值|EORI/,
    },
    {
      topic: "产品标准与认证",
      textZh: "在英国销售的消费品必须安全；电子电器、玩具等产品须加贴 UKCA 标志（多数品类仍接受 CE）。",
      actionZh: "确认产品类别要求，准备符合性声明和英国境内的联系信息。",
      sources: [{ title: "GOV.UK – Using the UKCA marking", url: "https://www.gov.uk/guidance/using-the-ukca-marking" }],
      when: "电子电器、玩具等 UKCA/CE 范围内的产品",
      marks: /UKCA|\bCE\b/,
    },
    {
      topic: "产品标准与认证",
      textZh: "联网产品（智能家电、可联网设备等）自2024年4月29日起须符合 PSTI 安全要求：不得用通用默认密码，要公布漏洞报告方式和安全更新期限。",
      actionZh: "联网产品准备 PSTI 符合性声明。",
      sources: [{ title: "The Product Security and Telecommunications Infrastructure (Security Requirements for Relevant Connectable Products) Regulations 2023", url: "https://www.legislation.gov.uk/uksi/2023/1007/contents" }],
      when: "可联网的产品",
      marks: /PSTI|联网产品/,
    },
    {
      topic: "退换货与平台",
      textZh: "网购消费者收货后有14天无理由退货权，退货后14天内退款；商品有质量问题时消费者还有其他法定救济。",
      actionZh: "商品页写明14天退货方式和退款时间。",
      sources: [{ title: "The Consumer Contracts Regulations 2013", url: "https://www.legislation.gov.uk/uksi/2013/3134/contents" }],
      marks: /Consumer Contracts|14\s?天.*退/,
    },
    {
      topic: "数据隐私",
      textZh: "处理英国顾客个人数据适用 UK GDPR 和《2018年数据保护法》：要有隐私政策和 Cookie 同意。",
      actionZh: "网站加隐私政策和 Cookie 同意。",
      sources: [{ title: "Data Protection Act 2018", url: "https://www.legislation.gov.uk/ukpga/2018/12/contents" }],
      marks: /GDPR|数据保护法|隐私政策/i,
    },
    {
      topic: "广告与宣传用语",
      textZh: "《2024年数字市场、竞争和消费者法》自2025年4月6日起禁止虚假评论和隐藏费用，竞争与市场管理局可直接罚款，最高为全球营业额的10%。",
      actionZh: "不买评论、不删差评，价格一次写清所有费用。",
      sources: [{ title: "Digital Markets, Competition and Consumers Act 2024", url: "https://www.legislation.gov.uk/ukpga/2024/13/contents" }],
      marks: /DMCC|数字市场|虚假评论/,
    },
  ],
  US: [
    {
      topic: "关税与清关",
      textZh: "800美元以下小包免关税（de minimis）已暂停：中国内地和香港的包裹自2025年5月2日起，其他国家自2025年8月29日起；2026年6月美国海关规则改为无限期暂停。小包也要报关并缴纳关税。",
      actionZh: "按正常关税定价；直邮小包请物流商代为正式报关。",
      sources: [{ title: "Federal Register – Indefinite suspension of the de minimis exemption (24 June 2026)", url: "https://www.federalregister.gov/documents/2026/06/24/2026-12670/indefinite-suspension-of-the-de-minimis-exemption-for-merchandise-arriving-through-all-modes-other" }],
      marks: /de minimis|小额豁免/i,
    },
    {
      topic: "关税与清关",
      textZh: "中国产品除普通关税外还有额外关税（301条款等），税率常变；每件商品还须标明原产国（如 Made in China）。",
      actionZh: "用美国关税税则（HTS）查清税率；包装和商品上标明原产国。",
      sources: [
        { title: "USITC – Harmonized Tariff Schedule", url: "https://hts.usitc.gov/" },
        { title: "19 CFR Part 134 – Country of origin marking", url: "https://www.ecfr.gov/current/title-19/chapter-I/part-134" },
      ],
      marks: /301|HTS|原产国/,
    },
    {
      topic: "上市前义务",
      textZh: "受美国消费品安全委员会监管的产品须有符合性证书（儿童产品还需第三方检测）；自2026年7月8日起，进口时须电子申报证书信息。",
      actionZh: "确认产品是否受监管，准备证书，请报关行电子申报。",
      sources: [{ title: "CPSC – eFiling of certificates of compliance", url: "https://www.cpsc.gov/eFiling" }],
      when: "受 CPSC 监管的消费品（儿童用品、电器等）",
      marks: /CPSC|eFiling|CPC|GCC|符合性证书/i,
    },
    {
      topic: "广告与宣传用语",
      textZh: "联邦贸易委员会：「Made in USA」只能用于几乎全在美国生产的产品；禁止虚假评论和买评论；功效、环保等说法要有证据。",
      actionZh: "如实标原产地，不买评论，功效说法准备证据。",
      sources: [
        { title: "16 CFR Part 323 – Made in USA Labeling Rule (FTC)", url: "https://www.ecfr.gov/current/title-16/part-323" },
        { title: "16 CFR Part 465 – Use of Consumer Reviews and Testimonials (FTC)", url: "https://www.ecfr.gov/current/title-16/part-465" },
      ],
      marks: /FTC|Made in USA|联邦贸易委员会/i,
    },
    {
      topic: "税务与经营",
      textZh: "美国没有全国增值税，由各州征收销售税：自2018年最高法院 Wayfair 案起，卖家在某州的销售额或订单数超过该州门槛（经济关联），即使在当地没有公司或仓库，也须在该州登记并代收销售税（平台通常代收）。",
      actionZh: "确认平台是否代收；独立站按州统计销售额。",
      sources: [{ title: "South Dakota v. Wayfair, Inc., 585 U.S. 162 (2018)", url: "https://www.law.cornell.edu/supremecourt/text/17-494" }],
      marks: /nexus|Wayfair|经济关联/i,
    },
    {
      topic: "标签与说明",
      textZh: "卖到加州的产品若含加州「65号提案」清单上的化学物质，须附警示语。",
      actionZh: "向供应商确认材料，含清单物质就加警示。",
      sources: [{ title: "California OEHHA – Proposition 65 warnings", url: "https://www.p65warnings.ca.gov/" }],
      when: "含清单内化学物质的产品",
      marks: /Prop(osition)?\s?65|65号提案/i,
    },
  ],
  IN: [
    {
      topic: "上市前义务",
      textZh: "进口商须向印度对外贸易总局申领进出口商编码（IEC），没有 IEC 不能报关进口。",
      actionZh: "由印度进口商或本地公司申领 IEC。",
      sources: [{ title: "DGFT – Importer Exporter Code", url: "https://www.dgft.gov.in/" }],
      marks: /\bIEC\b|进出口商编码/,
    },
    {
      topic: "关税与清关",
      textZh: "进口要缴基本关税、社会福利附加税和综合商品服务税（IGST），税率按商品编码而定。",
      actionZh: "按 HS 编码查清税率，计入到岸成本。",
      sources: [{ title: "CBIC – Customs tariff", url: "https://www.cbic.gov.in/" }],
      marks: /IGST|基本关税|BCD/,
    },
    {
      topic: "税务与经营",
      textZh: "在印度销售须办理商品及服务税（GST）登记，通过电商平台销售的卖家必须登记。",
      actionZh: "由本地公司或代理办理 GST 登记。",
      sources: [{ title: "Goods and Services Tax Network", url: "https://www.gst.gov.in/" }],
      marks: /\bGST\b/,
    },
    {
      topic: "产品标准与认证",
      textZh: "印度已对769种产品发布强制认证令（QCO），包括很多电器、玩具、纺织品，目录内产品须取得 BIS 认证才能进口销售。",
      actionZh: "在 BIS 目录里核对产品，需要就提前申请认证。",
      sources: [{ title: "BIS – Products under compulsory certification", url: "https://www.bis.gov.in/product-certification/products-under-compulsory-certification/" }],
      when: "BIS 目录内的产品",
      marks: /\bBIS\b|QCO|强制认证令/,
    },
    {
      topic: "标签与说明",
      textZh: "预包装商品须按《计量法（包装商品）规则》标注进口商名称地址、原产国、最高零售价（MRP）、净含量、生产日期和客服联系方式。",
      actionZh: "按规则准备印度标签，进口前贴好。",
      sources: [{ title: "Legal Metrology (Packaged Commodities) Rules, 2011", url: "https://www.thc.nic.in/Central%20Governmental%20Rules/Legal%20Metrology%20(Packaged%20Commodities)%20Rules,2011.pdf" }],
      marks: /Legal Metrology|计量法|MRP|最高零售价/i,
    },
    {
      topic: "退换货与平台",
      textZh: "《消费者保护（电子商务）规则2020》：商品页要显示原产国、卖家信息和退货退款政策，并设申诉负责人处理投诉。",
      actionZh: "商品页补齐原产国和退货政策，指定申诉负责人。",
      sources: [{ title: "WIPO Lex – Consumer Protection (E-Commerce) Rules, 2020", url: "https://www.wipo.int/wipolex/en/legislation/details/23198" }],
      marks: /电子商务\)?规则|E-?Commerce\)? Rules|申诉负责人/i,
    },
    {
      topic: "数据隐私",
      textZh: "《数字个人数据保护法》（2023）及2025年11月发布的细则分阶段生效，主要义务自2027年5月13日起适用：收集个人数据要告知用途并取得同意。",
      actionZh: "提前准备隐私告知和同意流程。",
      sources: [{ title: "PIB – Digital Personal Data Protection Rules, 2025", url: "https://static.pib.gov.in/WriteReadData/specificdocs/documents/2025/nov/doc20251117695301.pdf" }],
      marks: /DPDP|数字个人数据/,
    },
  ],
  KR: [
    {
      topic: "产品标准与认证",
      textZh: "电器、儿童用品和部分生活用品须取得韩国 KC 安全认证并加贴 KC 标志，才能在韩国销售。",
      actionZh: "确认产品是否属于 KC 目录，提前送检。",
      sources: [{ title: "trade.gov – South Korea KC certification system", url: "https://www.trade.gov/market-intelligence/south-korea-certification-kc-system" }],
      when: "电器、儿童用品等 KC 目录内的产品",
      marks: /\bKC\b/,
    },
    {
      topic: "标签与说明",
      textZh: "进口商品须有韩文标签（内容与外文标签一致），并标明原产国。",
      actionZh: "准备韩文标签，标注原产国。",
      sources: [{ title: "trade.gov – South Korea labeling/marking requirements", url: "https://www.trade.gov/country-commercial-guides/south-korea-labelingmarking-requirements" }],
      marks: /韩文|韩语标签/,
    },
    {
      topic: "退换货与平台",
      textZh: "韩国《电子商务消费者保护法》：网购消费者一般可在收货后7天内撤回购买；2026年修订后，达到一定规模的境外卖家和平台须指定韩国国内代理人。",
      actionZh: "写明7天退货规则；确认是否需要指定国内代理人。",
      sources: [
        { title: "전자상거래 등에서의 소비자보호에 관한 법률", url: "https://www.law.go.kr/법령/전자상거래등에서의소비자보호에관한법률" },
        { title: "BKL Legal Update – domestic representatives for overseas online sellers", url: "https://www.bkl.co.kr/en/law/insight/newsletter/6868" },
      ],
      marks: /电子商务消费者保护|7\s?天.*撤回|国内代理人/,
    },
    {
      topic: "数据隐私",
      textZh: "收集韩国用户个人信息适用《个人信息保护法》：要公开隐私政策并取得同意，向境外传输需另行告知。",
      actionZh: "准备韩文隐私政策和同意流程。",
      sources: [{ title: "개인정보 보호법", url: "https://www.law.go.kr/법령/개인정보보호법" }],
      marks: /个人信息保护法|PIPA/i,
    },
    {
      topic: "广告与宣传用语",
      textZh: "韩国《标示广告公正化法》禁止虚假、夸大和误导性的标示与广告。",
      actionZh: "广告说法准备证据，删掉无法证明的说法。",
      sources: [{ title: "표시·광고의 공정화에 관한 법률", url: "https://www.law.go.kr/법령/표시ㆍ광고의공정화에관한법률" }],
      marks: /标示广告|表示广告/,
    },
  ],
  HK: [
    {
      topic: "关税与清关",
      textZh: "香港是自由港，不征关税和增值税；只有酒精浓度30%以上的酒、烟草、碳氢油和甲醇须缴税并领牌照。",
      actionZh: "一般商品无需缴税；属于应课税品时先申请牌照。",
      sources: [{ title: "香港海关 – 应课税品", url: "https://customs.gov.hk/en/trade_facilitation/dutiable/index.html" }],
      marks: /自由港|应课税/,
    },
    {
      topic: "关税与清关",
      textZh: "货物进口后须在14天内向海关递交进口报关单（电子方式），并缴付报关费。",
      actionZh: "请物流商或进口商按时报关。",
      sources: [{ title: "香港海关 – 货物清关", url: "https://www.customs.gov.hk/en/cargo_clearance/index.html" }],
      marks: /报关单|进口报关/,
    },
    {
      topic: "产品标准与认证",
      textZh: "《消费品安全条例》（第456章）要求消费品合理安全，安全警告和说明须用中英文。",
      actionZh: "警示语和说明书准备中英文版本。",
      sources: [{ title: "Consumer Goods Safety Ordinance (Cap. 456)", url: "https://www.elegislation.gov.hk/hk/cap456" }],
      marks: /456|消费品安全条例/,
    },
    {
      topic: "广告与宣传用语",
      textZh: "《商品说明条例》（第362章）禁止虚假商品说明、误导性遗漏、饵诱式广告等不良营商手法，属刑事罪行。",
      actionZh: "商品说明和价格如实写，促销条件写清楚。",
      sources: [{ title: "Trade Descriptions Ordinance (Cap. 362)", url: "https://www.elegislation.gov.hk/hk/cap362" }],
      marks: /362|商品说明条例/,
    },
    {
      topic: "数据隐私",
      textZh: "收集香港顾客个人资料适用《个人资料（私隐）条例》（第486章）：要告知收集目的，用于直接促销须取得同意。",
      actionZh: "网站加收集个人资料声明，促销前先取得同意。",
      sources: [{ title: "Personal Data (Privacy) Ordinance (Cap. 486)", url: "https://www.elegislation.gov.hk/hk/cap486" }],
      marks: /486|个人资料/,
    },
  ],
  MO: [
    {
      topic: "关税与清关",
      textZh: "澳门是自由港，一般商品不征进口关税；烟草、酒精饮品等须缴消费税。",
      actionZh: "一般商品无需缴税；烟酒类先查消费税和准照。",
      sources: [{ title: "trade.gov – Import tariffs Hong Kong & Macau", url: "https://www.trade.gov/country-commercial-guides/import-tariffs-hong-kong-macau" }],
      marks: /自由港|消费税/,
    },
    {
      topic: "上市前义务",
      textZh: "酒精饮品、药品、动植物等受管制货物，进口前须向相关部门（如经济及科技发展局）申请进口准照。",
      actionZh: "核对产品是否受管制，需要就先申请准照。",
      sources: [
        { title: "WTO – Macao, China quantitative restrictions profile", url: "https://qr.wto.org/en/profile/macao-china" },
        { title: "澳门特区政府 – 进口准照", url: "https://www.gov.mo/en/services/ps-1570/faqs" },
      ],
      when: "酒、药品、动植物等受管制货物",
      marks: /准照|进口许可/,
    },
    {
      topic: "标签与说明",
      textZh: "《消费者权益保护法》（第9/2021号法律，2022年1月1日起生效）：进口商品的资料须使用中文和葡文，或中文和英文。",
      actionZh: "标签和说明书准备中葡或中英文版本。",
      sources: [{ title: "Lei n.º 9/2021 – 消费者权益保护法", url: "https://images.io.gov.mo/bo/i/2021/28/LEI-9-2021.pdf" }],
      marks: /9\/2021|消费者权益保护法/,
    },
  ],
};

/** le socle d'un marché, sans les règles que le moteur a déjà trouvées */
export function baseRulesFor(market: string, found: { textZh: string; actionZh?: string; topic?: string }[] = []): BaseRule[] {
  const seen = found.map((r) => `${r.topic ?? ""} ${r.textZh} ${r.actionZh ?? ""}`).join("\n");
  return (BASE_RULES[market] ?? []).filter((r) => !r.marks.test(seen));
}
